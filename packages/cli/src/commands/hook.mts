import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { buildSearchDocs, checkLattice, exactMatches, LexicalIndex, rankSections, SOURCE_EXTENSIONS } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_OK, register, run, type Ctx, type Io } from '../cli.mjs';
import { changedLineCounts } from '../git.mjs';
import { writeTgCache } from '../config.mjs';
import { Project } from '../project.mjs';
import { guardReason } from '../read-guard.mjs';
import { existingDocsDir, findRoot, hasProject } from '../root.mjs';
import { detectIntegrations } from '../integrations.mjs';
import { computeContext, contextMarkdown } from '../context.mjs';
import { st } from '../cli/styling.mjs';
import { sessionEnd, sessionStart } from '../session-hooks.mjs';

/** The project of a hook call: the folder of `--dir`, else the nearest project from `start` or the working folder, or null. */
// @tg: implements:: [[openspec:tg-agent-integration#Agent hooks]]
function hookRoot(ctx: Ctx, start?: string): string | null {
  if (!ctx.dir) return findRoot(start || ctx.cwd);
  if (!hasProject(ctx.dir)) throw new Error(`${ctx.dir} has no lat.md/, tg.md/ or .tg/; correct --dir or run tg init there`);
  return ctx.dir;
}

/** The session capture events, the same for Claude Code and Codex; each does nothing unless sessions are enabled. */
const sessionEvents = (agent: 'claude' | 'codex') => ({
  SessionEnd: {
    name: 'SessionEnd',
    summary: 'Index the ending session into the local cache, detached, when sessions are enabled',
    exitCodes: { [EXIT_OK]: 'always, so a hook never blocks the agent', [EXIT_ERROR]: 'usage error in the hook command line' },
    run: async (ctx: Ctx) => {
      try {
        sessionEnd(ctx, hookRoot(ctx), agent);
      } catch {
        // A session end is never slowed or reported by a failing hook.
      }
      return EXIT_OK;
    },
  },
  SessionStart: {
    name: 'SessionStart',
    summary: 'Catch up on sessions that ended without SessionEnd, detached, when the cache is over a day old',
    exitCodes: { [EXIT_OK]: 'always, so a hook never blocks the agent', [EXIT_ERROR]: 'usage error in the hook command line' },
    run: async (ctx: Ctx) => {
      try {
        sessionStart(ctx, hookRoot(ctx), agent);
      } catch {
        // Silent.
      }
      return EXIT_OK;
    },
  },
});

const reminder = (docs: string, lat: boolean): string[] => [
  "Before starting work, run `tg search` with one or more queries describing the user's intent.",
  'ALWAYS do this, even when the task seems straightforward — search results may reveal critical design details, protocols, or constraints.',
  'Use `tg section` to read the full content of relevant matches.',
  'Do not read files, write code, or run commands until you have searched.',
  '',
  `Remember: \`${docs}/\` must stay in sync with the codebase. If you change code, update the relevant sections in \`${docs}/\` and run \`tg check\`${lat ? ' and \`lat check\`' : ''} before finishing.`,
];

/** Minimum code change (lines) before a missing docs update is flagged, and the ratio below which it is. */
const DIFF_THRESHOLD = 5;
const LATMD_RATIO = 0.05;
const LATMD_UPPER = 50;

function capture(io: Io): { io: Io; text: () => string } {
  let out = '';
  return { io: { ...io, out: (t) => (out += t), err: () => undefined }, text: () => out };
}

// @tg: implements:: [[openspec:tg-agent-integration#Prompt hook stays offline]]
// @tg: implements:: [[openspec:tg-agent-integration#Agent hooks]]
async function promptSubmit(ctx: Ctx, root: string | null): Promise<string> {
  const parts = reminder((root && existingDocsDir(root)) || 'lat.md', !!root && detectIntegrations(root).includes('lat'));
  let prompt = '';
  try {
    const input = JSON.parse(ctx.stdin?.() ?? '{}') as { prompt?: string; user_prompt?: string };
    prompt = input.prompt ?? input.user_prompt ?? '';
  } catch {
    // Unparseable input still gets the reminder.
  }
  if (root && prompt) {
    if (/\[\[[^\]]+\]\]/.test(prompt)) {
      const c = capture({ ...ctx, cwd: root });
      const code = await run(['expand', '--', prompt], c.io);
      parts.push('', code === 0 ? `Expanded user prompt with resolved [[refs]]:\n${c.text()}` : 'NOTE: The user prompt contains [[refs]] but they could not be resolved. Ask the user to correct them.');
    }
    try {
      const project = new Project(root);
      const docs = buildSearchDocs(project.index(), (p) => project.text(p));
      const hits = rankSections({ exact: exactMatches(docs, prompt), lists: { lexical: new LexicalIndex(docs).search(prompt, 50) }, limit: 3 });
      if (hits.length) {
        parts.push('', `Search results for the user prompt (${hits.length} matches):`, '', ...hits.map((h) => `* [[${h.id}]] (${h.doc.file}:${h.doc.startLine}-${h.doc.endLine}) — ${h.doc.summary.split('\n')[0]}`));
      }
    } catch {
      // The agent can still search by hand.
    }
  }
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: parts.join('\n') } });
}

/** Tools whose edits get the edited file's context. */
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);
const EDIT_BUDGET = 600;
const HOOK_CACHE = 'hook-context.json';
const DAY_MS = 24 * 60 * 60 * 1000;
/** A hook that runs longer than this gives up silently rather than slow the agent down. */
const HOOK_GIVE_UP_MS = 2000;

type HookCache = Record<string, Record<string, { hash: string; at: number }>>;

function readCache(root: string): HookCache {
  try {
    const c = JSON.parse(readFileSync(join(root, '.tg/cache', HOOK_CACHE), 'utf8')) as unknown;
    return c && typeof c === 'object' && !Array.isArray(c) ? (c as HookCache) : {};
  } catch {
    return {};
  }
}

function writeCache(root: string, cache: HookCache): void {
  try {
    writeTgCache(root, HOOK_CACHE, JSON.stringify(cache));
  } catch {
    // Without a cache the context is only sent again.
  }
}

/**
 * Before an agent edits a file, give it the intent that binds that file, once per file and session unless the
 * context changed since. It never decides permission and never writes to stderr.
 */
// @tg: implements:: [[openspec:tg-context#Edit hook]]
export function preToolUse(ctx: Ctx, root: string | null, now: number = Date.now()): string {
  if (!root) return '';
  let input: { session_id?: unknown; tool_name?: unknown; tool_input?: { file_path?: unknown } };
  try {
    input = JSON.parse(ctx.stdin?.() ?? '{}') as typeof input;
  } catch {
    return '';
  }
  if (typeof input.tool_name !== 'string' || !EDIT_TOOLS.has(input.tool_name)) return '';
  const filePath = input.tool_input?.file_path;
  if (typeof filePath !== 'string' || !filePath) return '';
  const rel = relative(root, isAbsolute(filePath) ? filePath : join(ctx.cwd, filePath));
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return '';
  const target = rel.split(sep).join('/');
  const started = Date.now();
  let text: string;
  try {
    const project = new Project(root);
    // At most one episode, and only in room the intent left: episodes rank last.
    const c = computeContext(project, { targets: [target], budget: EDIT_BUDGET, episodes: 1 });
    if (!c.items.some((i) => i.kind !== 'episode')) return '';
    text = contextMarkdown(c, [target]);
  } catch {
    return '';
  }
  if (Date.now() - started > HOOK_GIVE_UP_MS) return '';
  const session = typeof input.session_id === 'string' && input.session_id ? input.session_id : 'unknown';
  const hash = createHash('sha256').update(text).digest('hex');
  const cache = readCache(root);
  for (const [s, files] of Object.entries(cache)) {
    for (const [f, e] of Object.entries(files ?? {})) if (!e || now - e.at > DAY_MS) delete files[f];
    if (!Object.keys(files ?? {}).length) delete cache[s];
  }
  if (cache[session]?.[target]?.hash === hash) {
    writeCache(root, cache);
    return '';
  }
  cache[session] = { ...(cache[session] ?? {}), [target]: { hash, at: now } };
  writeCache(root, cache);
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: text } });
}

function diffLines(root: string, docs: string): { code: number; latmd: number } {
  let files: ReturnType<typeof changedLineCounts>;
  try {
    files = changedLineCounts(root);
  } catch {
    return { code: 0, latmd: 0 };
  }
  let code = 0;
  let latmd = 0;
  for (const { path, lines } of files) {
    if (path.startsWith(`${docs}/`)) latmd += lines;
    else if (SOURCE_EXTENSIONS.has(path.slice(path.lastIndexOf('.')))) code += lines;
  }
  return { code, latmd };
}

function stopReason(root: string): { reason: string | null; errors: number } {
  const project = new Project(root);
  const findings = checkLattice({
    index: project.index(),
    annotations: project.annotations().annotations,
    latEntries: project.latEntries(),
    latDirName: project.latDirName,
    readLatFile: (rel) => project.text(`${project.latDirName}/${rel}`),
    checkSourceLink: (f, s) => project.checkSourceLink(f, s),
    specs: project.specIndex(),
  });
  const docs = project.latDirName;
  const { code, latmd } = diffLines(root, docs);
  const needsSync = code >= DIFF_THRESHOLD && latmd < LATMD_UPPER && latmd < code * LATMD_RATIO;
  if (!findings.length && !needsSync) return { reason: null, errors: 0 };
  const sync = latmd === 0 ? `The codebase has changes (${code} lines) but \`${docs}/\` was not updated.` : `The codebase has changes (${code} lines) but \`${docs}/\` may not be fully in sync (${latmd} lines changed).`;
  // Projects set up with the lat integration are told to run `lat check` as well.
  const lat = detectIntegrations(root).includes('lat');
  let reason: string;
  if (findings.length && needsSync) reason = `\`tg check\` found errors. ${sync} Before finishing:\n\n1. Update \`${docs}/\` to reflect your code changes — run \`tg search\` to find relevant sections.\n2. Run \`tg check\` until it passes.${lat ? '\n3. Run \`lat check\` until it passes.' : ''}`;
  else if (findings.length) reason = `\`tg check\` found ${findings.length} error(s). Run \`tg check\`, fix the errors, and repeat until it passes.${lat ? ' Then run \`lat check\` until it passes.' : ''}`;
  else reason = `${sync} Verify \`${docs}/\` is in sync — run \`tg search\` to find relevant sections. Run \`tg check\`${lat ? ' and \`lat check\`' : ''} at the end.`;
  return { reason, errors: findings.length };
}

/** What counts as stale docs for the stop hooks. */
const STALE_DOCS = 'Docs count as stale when five or more lines of code changed since the last commit with little or no change in the docs folder. This needs git, and a new file counts once it is added.';

// @tg: implements:: [[openspec:tg-agent-integration#Agent hooks]] {reviewed: "fp:0e06576c619c"}
export const hook = command({
  name: 'hook',
  summary: 'Handle agent hook events (called by agent hooks, not directly)',
  description: st`Each event reads the agent's JSON input from standard input. ${st.cmd('tg init')} registers the prompt, edit and stop hooks of Claude Code, and ${st.cmd('tg sessions enable')} the session hooks of Claude Code and Codex. Add the stop hook of Cursor to its hook configuration yourself.`,
  seeAlso: [{ type: 'command', target: ['init'] }, { type: 'command', target: ['sessions', 'enable'] }, { type: 'command', target: ['role', 'agent'] }],
  group: 'Agent integration',
  subCommands: {
    // Words that name no hook event end up here.
    '': {
      name: '',
      summary: st`Report an unknown hook event and exit ${st.value('0')}, so a hook never blocks the agent`,
      exitCodes: {
        [EXIT_OK]: 'always, so a hook never blocks the agent',
        [EXIT_ERROR]: 'usage error in the hook command line',
      },
      run(ctx, args) {
        const [agent, event] = args;
        const supported = Object.entries(hook.subCommands!).flatMap(([a, c]) => Object.keys(c.subCommands ?? {}).map((e) => `${a} ${e}`));
        ctx.err(`unknown hook "${agent ?? ''} ${event ?? ''}"; supported: ${supported.join(', ')}\n`);
        return EXIT_OK;
      },
    },
    claude: command({
      name: 'claude',
      summary: 'Handle a Claude Code hook event',
      subCommands: {
        UserPromptSubmit: {
          name: 'UserPromptSubmit',
          summary: st`Remind the agent to search first, expand ${st.link('[[refs]]')} in the prompt and add the three sections that match it best`,
          exitCodes: {
            [EXIT_OK]: 'always, so a hook never blocks the agent',
            [EXIT_ERROR]: 'usage error in the hook command line',
          },
          run: hookEvent(async (ctx, root) => ctx.out(await promptSubmit(ctx, root))),
        },
        PreToolUse: {
          name: 'PreToolUse',
          summary: st`Before an edit, add the intent that binds the edited file as context; with ${st.flag('--role')}, block reading docs past the role's tools`,
          flags: {
            role: { kind: 'string', placeholder: 'name', description: st`guard the agent of this role: block ${st.value('Read')}, ${st.value('Grep')} and ${st.value('Glob')} on docs, specs, notes and the folders it excludes` },
          },
          exitCodes: {
            [EXIT_OK]: st`always without ${st.flag('--role')}, so the hook never blocks an edit; with it, the call is allowed`,
            [EXIT_ERROR]: st`usage error, or with ${st.flag('--role')} the call is blocked, also when the input cannot be read`,
          },
          run: async (ctx: Ctx, _args: string[], flags: Map<string, string | true>) => {
            const role = flags.get('role');
            if (role !== undefined) return guard(ctx, String(role));
            // Silent on every path: no stderr, exit 0, no permission decision.
            try {
              const out = preToolUse(ctx, hookRoot(ctx));
              if (out) ctx.out(out);
            } catch {
              // An edit is never blocked or slowed by a failing hook.
            }
            return EXIT_OK;
          },
        },
        Stop: {
          name: 'Stop',
          summary: st`Ask the agent to fix ${st.cmd('tg check')} errors and stale docs before it stops`,
          description: STALE_DOCS,
          exitCodes: {
            [EXIT_OK]: 'always; a request to keep working is printed, not signaled by the exit code',
            [EXIT_ERROR]: 'usage error in the hook command line',
          },
          run: hookEvent((ctx, root) => {
            if (!root) return;
            let active = false;
            try {
              active = Boolean((JSON.parse(ctx.stdin?.() ?? '{}') as { stop_hook_active?: boolean }).stop_hook_active);
            } catch {
              // First attempt.
            }
            const { reason, errors } = stopReason(root);
            if (active) {
              if (errors) ctx.err(`tg check is still failing (${errors} error(s)). Run \`tg check\` to see details.\n`);
            } else if (reason) ctx.out(JSON.stringify({ decision: 'block', reason }));
          }),
        },
        ...sessionEvents('claude'),
      },
    }),
    codex: command({
      name: 'codex',
      summary: 'Handle a Codex hook event',
      subCommands: sessionEvents('codex'),
    }),
    cursor: command({
      name: 'cursor',
      summary: 'Handle a Cursor hook event',
      subCommands: {
        stop: {
          name: 'stop',
          summary: st`Send a follow-up about ${st.cmd('tg check')} errors and stale docs`,
          description: STALE_DOCS,
          exitCodes: {
            [EXIT_OK]: 'always; a follow-up is printed, not signaled by the exit code',
            [EXIT_ERROR]: 'usage error in the hook command line',
          },
          run: hookEvent((ctx, root) => {
            if (!root) return;
            const { reason } = stopReason(root);
            if (reason) ctx.out(JSON.stringify({ followup_message: reason }));
          }),
        },
      },
    }),
  },
  noProject: true,
  ignoresExtraArgs: true,
});

/** The read guard of a role: exit 2 is how a Claude Code hook blocks a call, and the message goes to the agent. */
function guard(ctx: Ctx, role: string): number {
  let reason: string | null;
  try {
    const root = hookRoot(ctx, ctx.env.CLAUDE_PROJECT_DIR);
    if (!root) throw new Error('no project found');
    reason = guardReason(root, ctx.cwd, role, ctx.stdin?.() ?? '');
  } catch (e) {
    reason = `The call is blocked, since the read guard could not judge it: ${(e as Error).message}`;
  }
  if (reason === null) return EXIT_OK;
  ctx.err(`${reason}\n`);
  return EXIT_ERROR;
}

/** A hook event handler, given the project root if there is one; a hook must never block the agent, so it always exits 0. */
function hookEvent(handle: (ctx: Ctx, root: string | null) => Promise<void> | void): (ctx: Ctx) => Promise<number> {
  return async (ctx) => {
    try {
      await handle(ctx, hookRoot(ctx));
    } catch (e) {
      ctx.err(`tg hook: ${(e as Error).message}\n`);
    }
    return EXIT_OK;
  };
}

register(hook);
