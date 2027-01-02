import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { AGENT_IDS, deserializeConfig, serializeConfig, TG_CONFIG_PATH, withConfig, type AgentId } from '@typedgraph/core';
import { AGENT_GROUP, command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, toJson, type Ctx, jsonFlag } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { resolveSchemaFolder, TG_GITIGNORE } from '../config.mjs';
import { unifiedDiff } from '../diff.mjs';
import { indexSessions, mayRead, NOT_ENABLED, pruneSessions, sessionsSettings, type SessionsSettings } from '../sessions-cache.mjs';
import { listMarkdown, listSessions, searchMarkdown, searchSessions, SessionInputError, sessionsStatus, showAnchor, showMarkdown, statusMarkdown } from '../sessions-view.mjs';
import sessionSchema from '../../templates/ontology/session-types.md';
import { withSessionHooks, type Change } from './init.mjs';

const read = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};
const readJson = (path: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(read(path) ?? '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const dirFlag = {
  'sessions-dir': {
    kind: 'string',
    repeatable: true,
    placeholder: 'agent=dir',
    description: st`read ${st.placeholder('<agent>')} transcripts from ${st.placeholder('<dir>')} (${st.value('claude')} or ${st.value('codex')}), and only the agents named this way; works without ${st.value('sessions.enabled')} (default: ${st.value('sessions.claudeDir')} and ${st.value('sessions.codexDir')}, else ${st.loc('~/.claude/projects')} and ${st.loc('~/.codex/sessions')})`,
  },
} as const;

/** `--sessions-dir claude=/x` values as folders per agent, or an error. */
function explicitDirs(ctx: Ctx, values: readonly string[] | undefined): Partial<Record<AgentId, string>> | null {
  const out: Partial<Record<AgentId, string>> = {};
  for (const v of values ?? []) {
    const eq = v.indexOf('=');
    const agent = v.slice(0, eq) as AgentId;
    if (eq < 1 || !AGENT_IDS.includes(agent) || !v.slice(eq + 1)) {
      ctx.err(`--sessions-dir expects <agent>=<dir> with agent ${AGENT_IDS.join(' or ')}; got "${v}"\n`);
      return null;
    }
    out[agent] = resolve(ctx.cwd, v.slice(eq + 1));
  }
  return out;
}

/** The settings for a command, or null after reporting that sessions are not enabled. */
function settingsOr(ctx: Ctx, explicit: Partial<Record<AgentId, string>> = {}): SessionsSettings | null {
  const s = sessionsSettings(ctx.root, ctx.env, explicit);
  if (mayRead(s)) return s;
  ctx.err(`${NOT_ENABLED}\n`);
  return null;
}

const NOT_ENABLED_EXIT = { [EXIT_ERROR]: 'usage error, or sessions are not enabled for the project' };

// ---- enable -------------------------------------------------------------------------------------------------------

/** What `tg sessions enable` changes: the config, `.tg/.gitignore`, the agents' hooks and, with `--ontology`, the schema note. */
// @tg: implements:: [[openspec:tg-sessions#Sessions opt-in]]
export function planEnable(root: string, opts: { agents?: AgentId[]; ontology?: boolean; off?: boolean }): { changes: Change[]; notes: string[] } {
  const changes: Change[] = [];
  const notes: string[] = [];
  const add = (rel: string, after: string) => {
    const before = read(join(root, rel));
    if (before !== after) changes.push({ path: rel, before, after });
  };
  const { raw } = deserializeConfig(read(join(root, TG_CONFIG_PATH)));
  if (raw === null) {
    notes.push(`${TG_CONFIG_PATH} is not a JSON object; it was not changed.`);
    return { changes, notes };
  }
  const on = !opts.off;
  const current = (raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}) as { agents?: AgentId[] };
  const agents = opts.agents ?? current.agents ?? [...AGENT_IDS];
  add(TG_CONFIG_PATH, serializeConfig(withConfig(raw, { sessions: on ? { enabled: true, ...(opts.agents ? { agents } : {}) } : { enabled: false } })));
  if (on) {
    const ignore = read(join(root, '.tg/.gitignore'));
    if (ignore === null) add('.tg/.gitignore', TG_GITIGNORE);
    else if (!ignore.split('\n').some((l) => l.trim() === 'sessions/' || l.trim() === 'sessions' || l.trim() === '*')) add('.tg/.gitignore', `${ignore.replace(/\n?$/, '\n')}sessions/\n`);
  }
  const claudeSetUp = existsSync(join(root, '.claude')) || existsSync(join(root, 'CLAUDE.md'));
  if (claudeSetUp && (agents.includes('claude') || !on)) {
    add('.claude/settings.json', `${JSON.stringify(withSessionHooks(readJson(join(root, '.claude/settings.json')), 'claude', on && agents.includes('claude')), null, 2)}\n`);
  }
  const codexSetUp = existsSync(join(root, '.codex'));
  if (codexSetUp && (agents.includes('codex') || !on)) {
    const path = join(root, '.codex/hooks.json');
    if (on || existsSync(path)) add('.codex/hooks.json', `${JSON.stringify(withSessionHooks(readJson(path), 'codex', on && agents.includes('codex')), null, 2)}\n`);
    if (on && agents.includes('codex')) notes.push('Codex runs project hooks only in a trusted project; trust this folder in Codex for the hooks to run.');
  }
  if (on && opts.ontology) add(`${resolveSchemaFolder(root, undefined).folder}session-types.md`, sessionSchema);
  if (!on) notes.push('The cache in .tg/sessions/ is kept; delete it, or run tg sessions prune, to remove it.');
  else notes.push('Transcripts are read into .tg/sessions/, which git ignores; nothing is sent anywhere. Run tg sessions index to read the existing ones.');
  return { changes, notes };
}

const enable = command({
  name: 'enable',
  summary: 'Turn on reading this project\'s agent transcripts into the local cache, and register the capture hooks',
  description: st`Sets ${st.value('sessions.enabled')} in ${st.loc('.tg/config.json')}, so it applies to everyone on the project; each machine reads only its own transcripts. The hooks index a session when it ends. They are added for an agent the project is set up for: one with ${st.loc('.claude/')} or ${st.loc('CLAUDE.md')}, or with ${st.loc('.codex/')}. Run ${st.cmd('tg sessions index')} once to read the transcripts that exist.`,
  flags: {
    json: jsonFlag('pretty'),
    agent: { kind: 'choice', separator: ',', choices: AGENT_IDS, description: st`comma-separated agents whose transcripts are read (default: ${st.value('sessions.agents')}, else ${st.default('claude,codex')})` },
    ontology: { kind: 'bool', description: st`also save the session ontology as ${st.loc('Types/session-types.md')}` },
    'dry-run': { kind: 'bool', description: 'print the diff of each file and write nothing' },
    off: { kind: 'bool', description: st`set ${st.value('sessions.enabled')} to false and remove the hooks; the cache is kept (${st.cmd('tg sessions prune --older-than 0')} empties it); ${st.flag('--agent')} and ${st.flag('--ontology')} are then ignored` },
  },
  exitCodes: { [EXIT_OK]: 'enabled, disabled or already so', [EXIT_ERROR]: 'usage error, or .tg/config.json is not a JSON object' },
  run(ctx, _args, flags) {
    const agents = flags.get('agent') as AgentId[] | undefined;
    const { changes, notes } = planEnable(ctx.root, { agents: agents?.length ? agents : undefined, ontology: flags.get('ontology'), off: flags.get('off') });
    const dry = flags.get('dry-run');
    if (ctx.json) ctx.out(`${toJson({ write: !dry, enabled: !flags.get('off'), changes: changes.map((c) => ({ path: c.path, created: c.before === null })), notes }, ctx.jsonFormat)}\n`);
    else if (!changes.length) ctx.out(`Sessions are already ${flags.get('off') ? 'off' : 'on'}; nothing to change.\n`);
    else if (dry) {
      for (const c of changes) ctx.out(`${unifiedDiff(c.path, c.before, c.after, ctx.fmt)}\n\n`);
      ctx.out(`Dry run: ${changes.length} file${changes.length === 1 ? '' : 's'} would change.\n`);
    } else for (const c of changes) ctx.out(`  ${c.before === null ? '+ created' : '~ updated'} ${c.path}\n`);
    if (!ctx.json) for (const n of notes) ctx.out(`Note: ${n}\n`);
    if (!dry) {
      for (const c of changes) {
        mkdirSync(dirname(join(ctx.root, c.path)), { recursive: true });
        writeFileSync(join(ctx.root, c.path), c.after);
      }
    }
    return EXIT_OK;
  },
});

// ---- index --------------------------------------------------------------------------------------------------------

const index = command({
  name: 'index',
  summary: 'Read new and changed transcripts of this project into the redacted local cache',
  flags: {
    json: jsonFlag('pretty'),
    ...dirFlag,
    agent: { kind: 'choice', separator: ',', choices: AGENT_IDS, description: 'only these comma-separated agents' },
    since: { kind: 'string', placeholder: 'date', description: 'only transcripts modified on or after this date' },
    session: { kind: 'string', placeholder: 'id', description: 'only the session with this id or id prefix' },
    source: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only this transcript file (the hooks pass it)' },
    'give-up': { kind: 'int', placeholder: 'seconds', description: 'stop silently after this many seconds (the hooks pass 30)' },
  },
  exitCodes: { [EXIT_OK]: 'indexed, or another index was running', ...NOT_ENABLED_EXIT },
  run(ctx, _args, flags) {
    const giveUp = flags.get('give-up');
    if (giveUp) setTimeout(() => process.exit(EXIT_OK), giveUp * 1000).unref();
    const explicit = explicitDirs(ctx, flags.get('sessions-dir') as string[] | undefined);
    if (!explicit) return EXIT_ERROR;
    const s = settingsOr(ctx, explicit);
    if (!s) return EXIT_ERROR;
    const sinceText = flags.get('since');
    const since = sinceText ? new Date(sinceText) : undefined;
    if (since && Number.isNaN(since.getTime())) {
      ctx.err(`--since: "${sinceText}" is not a date\n`);
      return EXIT_ERROR;
    }
    const agents = flags.get('agent') as AgentId[] | undefined;
    const r = indexSessions(s, { agents: agents?.length ? agents : undefined, since, session: flags.get('session'), sourcePath: flags.get('source') ? resolve(ctx.cwd, flags.get('source')!) : undefined });
    if (ctx.json) ctx.out(`${toJson(r, ctx.jsonFormat)}\n`);
    else if (r.busy) ctx.out('Another tg sessions index is running; nothing done.\n');
    else {
      ctx.out(`Indexed ${r.added.length} new and ${r.updated.length} changed session${r.added.length + r.updated.length === 1 ? '' : 's'}; ${r.unchanged.length} unchanged.\n`);
      if (r.excluded.length) ctx.out(`Kept out by tg:no-index: ${r.excluded.length}\n`);
      for (const k of r.skipped) ctx.out(`Skipped ${basename(k.source)}: ${k.reason}\n`);
    }
    return EXIT_OK;
  },
});

// ---- list, show, search, status, prune ----------------------------------------------------------------------------

const list = command({
  name: 'list',
  summary: 'List cached sessions, newest first',
  flags: {
    json: jsonFlag('pretty'),
    agent: { kind: 'choice', choices: AGENT_IDS, description: 'only this agent' },
    since: { kind: 'string', placeholder: 'date', description: 'only sessions started on or after this date' },
    file: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only sessions that edited this file, given from the project root' },
  },
  exitCodes: { [EXIT_OK]: 'listed', ...NOT_ENABLED_EXIT },
  run(ctx, _args, flags) {
    if (!settingsOr(ctx)) return EXIT_ERROR;
    const entries = listSessions(ctx.root, { agent: flags.get('agent') as AgentId | undefined, since: flags.get('since'), file: flags.get('file') });
    ctx.out(ctx.json ? `${toJson({ sessions: entries }, ctx.jsonFormat)}\n` : listMarkdown(entries));
    return EXIT_OK;
  },
});

const show = command({
  name: 'show',
  summary: 'Show the turns a session anchor names, quoted as data',
  args: [{ name: 'anchor', kind: 'string', required: true, description: 'session:<agent>/<id>, as list and search print it, for the whole session; add #e<n> for an episode, #t<n> for a turn or #t<n>-t<m> for a range of turns. The first 8 characters of the id are enough' }],
  flags: { json: jsonFlag('pretty'), context: { kind: 'int', placeholder: 'n', description: st`turns around a single turn (default: ${st.default('2')})` } },
  exitCodes: { [EXIT_OK]: 'shown', [EXIT_ERROR]: 'usage error, sessions not enabled, or an anchor that is unknown, ambiguous or out of range' },
  run(ctx, args, flags) {
    if (!settingsOr(ctx)) return EXIT_ERROR;
    const anchor = args[0];
    if (!anchor) {
      ctx.err('tg sessions show needs an anchor, such as session:claude/5f1c2a9e#t42\n');
      return EXIT_ERROR;
    }
    try {
      const r = showAnchor(ctx.root, anchor, flags.get('context') ?? 2);
      ctx.out(ctx.json ? `${toJson(r, ctx.jsonFormat)}\n` : showMarkdown(r, ctx.root));
      return EXIT_OK;
    } catch (e) {
      if (!(e instanceof SessionInputError)) throw e;
      ctx.err(`${e.message}${e.candidates.length ? `:\n${e.candidates.map((c) => `  ${c}`).join('\n')}` : ''}\n`);
      return EXIT_ERROR;
    }
  },
});

const search = command({
  name: 'search',
  summary: 'Search the text of cached turns by word, best match first',
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, description: 'words that must all occur in one turn, in any order and case; a word of 4 or more letters also matches longer words that start with it' }],
  flags: { json: jsonFlag('pretty'), limit: { kind: 'int', placeholder: 'n', description: st`results to show (default: ${st.default('10')})` } },
  exitCodes: { [EXIT_OK]: 'searched', ...NOT_ENABLED_EXIT },
  run(ctx, args, flags) {
    if (!settingsOr(ctx)) return EXIT_ERROR;
    const r = searchSessions(ctx.root, args.join(' '), flags.get('limit') ?? 10);
    ctx.out(ctx.json ? `${toJson(r, ctx.jsonFormat)}\n` : searchMarkdown(r));
    return EXIT_OK;
  },
});

const status = command({
  name: 'status',
  summary: 'Show what the session cache holds, what it skipped and redacted, and what is not indexed yet',
  flags: { ...dirFlag, json: jsonFlag('pretty') },
  exitCodes: { [EXIT_OK]: 'shown', [EXIT_FINDINGS]: 'Claude Code will delete a transcript that is not indexed within 7 days', ...NOT_ENABLED_EXIT },
  run(ctx, _args, flags) {
    const explicit = explicitDirs(ctx, flags.get('sessions-dir') as string[] | undefined);
    if (!explicit) return EXIT_ERROR;
    const s = settingsOr(ctx, explicit);
    if (!s) return EXIT_ERROR;
    const r = sessionsStatus(s, ctx.env);
    ctx.out(ctx.json ? `${toJson(r, ctx.jsonFormat)}\n` : statusMarkdown(r));
    return r.warnings.length ? EXIT_FINDINGS : EXIT_OK;
  },
});

const prune = command({
  name: 'prune',
  summary: 'Delete cached sessions that ended more than some days ago',
  description: st`Also works after ${st.cmd('tg sessions enable --off')}; ${st.flag('--older-than')} ${st.value('0')} deletes them all.`,
  flags: {
    json: jsonFlag('pretty'),
    'older-than': { kind: 'int', placeholder: 'days', description: 'delete sessions that ended more than this many days ago (required)' },
    'dry-run': { kind: 'bool', description: 'list them and delete nothing' },
  },
  exitCodes: { [EXIT_OK]: 'pruned', [EXIT_ERROR]: 'usage error' },
  run(ctx, _args, flags) {
    if (!settingsOr(ctx)) return EXIT_ERROR;
    const days = flags.get('older-than');
    if (days === undefined || days < 0) {
      ctx.err('tg sessions prune needs --older-than <days>\n');
      return EXIT_ERROR;
    }
    const dry = flags.get('dry-run');
    const gone = pruneSessions(ctx.root, new Date(Date.now() - days * 86_400_000), dry);
    if (ctx.json) ctx.out(`${toJson({ write: !dry, removed: gone }, ctx.jsonFormat)}\n`);
    else {
      for (const g of gone) ctx.out(`  ${dry ? 'would remove' : '- removed'} session:${g}\n`);
      ctx.out(`${dry ? 'Dry run: ' : ''}${gone.length} session${gone.length === 1 ? '' : 's'} ${dry ? 'would be' : ''} removed.\n`.replace('  ', ' '));
    }
    return EXIT_OK;
  },
});

// @tg: implements:: [[openspec:tg-sessions#Sessions commands]] {reviewed: "fp:034882c0fcc9"}
export const sessions = command({
  name: 'sessions',
  group: AGENT_GROUP,
  summary: 'Read past agent sessions (Claude Code, Codex) into a local, redacted cache, and search them as evidence',
  description: st`Off until ${st.cmd('tg sessions enable')}; then ${st.cmd('tg sessions index')} fills the cache in ${st.loc('.tg/sessions/')}, which stays on this machine and out of git. Known kinds of secrets are replaced, and reads of ${st.loc('.env')} and key files left out. Write ${st.value('tg:no-index')} in a prompt to keep its session out, or ${st.value('tg:private')} to keep only the tool names and files of what that prompt starts. A session is a list of turns; an episode is the turns from one prompt to the next.`,
  seeAlso: [{ type: 'command', target: ['harvest'] }, { type: 'command', target: ['cypher'] }, { type: 'topic', target: ['config-file'] }],
  subCommands: { enable, index, list, show, search, status, prune },
});

register(sessions);
