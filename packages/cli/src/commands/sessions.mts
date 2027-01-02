import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { AGENT_IDS, deserializeConfig, serializeConfig, TG_CONFIG_PATH, withConfig, type AgentId } from '@typedgraph/core';
import { AGENT_GROUP, command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, toJson, type Ctx, jsonFlag } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { resolveSchemaFolder } from '../config.mjs';
import { unifiedDiff } from '../diff.mjs';
import { indexSessions, mayRead, NOT_ENABLED, pruneSessions, sessionsSettings, withCacheIgnored, type SessionsSettings } from '../sessions-cache.mjs';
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
    description: st`read ${st.placeholder('<agent>')} transcripts from ${st.placeholder('<dir>')} (${st.value('claude')} or ${st.value('codex')}); allowed without ${st.value('sessions.enabled')}`,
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

/** The date of `--since`, undefined without the option, or null after reporting that it is not one. */
function sinceDate(ctx: Ctx, text: string | undefined): Date | undefined | null {
  if (text === undefined) return undefined;
  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) return date;
  ctx.err(`--since: "${text}" is not a date; write it as YYYY-MM-DD\n`);
  return null;
}

const NOT_ENABLED_EXIT = { [EXIT_ERROR]: 'usage error, or sessions are not enabled for the project' };

// ---- enable -------------------------------------------------------------------------------------------------------

/** What `tg sessions enable` changes: the config, `.tg/.gitignore`, the agents' hooks and, with `--ontology`, the schema note. */
// @tg: implements:: [[openspec:tg-sessions#Sessions opt-in]]
export function planEnable(root: string, opts: { agents?: AgentId[]; ontology?: boolean; off?: boolean }): { changes: Change[]; notes: string[]; error?: string } {
  const changes: Change[] = [];
  const notes: string[] = [];
  const add = (rel: string, after: string) => {
    const before = read(join(root, rel));
    if (before !== after) changes.push({ path: rel, before, after });
  };
  const { raw } = deserializeConfig(read(join(root, TG_CONFIG_PATH)));
  if (raw === null) return { changes, notes, error: `${TG_CONFIG_PATH} is not a JSON object, so nothing was changed; correct it, then run the command again` };
  const on = !opts.off;
  const current = (raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}) as { agents?: AgentId[] };
  const agents = opts.agents ?? current.agents ?? [...AGENT_IDS];
  add(TG_CONFIG_PATH, serializeConfig(withConfig(raw, { sessions: on ? { enabled: true, ...(opts.agents ? { agents } : {}) } : { enabled: false } })));
  if (on) add('.tg/.gitignore', withCacheIgnored(read(join(root, '.tg/.gitignore'))));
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
  if (!on) notes.push('The cache in .tg/sessions/ is kept; delete it, or run tg sessions prune --older-than 0, to remove the sessions in it.');
  else notes.push('Transcripts are read into .tg/sessions/, which git ignores; nothing is sent anywhere. Run tg sessions index to read the existing ones.');
  return { changes, notes };
}

const enable = command({
  name: 'enable',
  summary: 'Turn on reading this project\'s agent transcripts into the local cache, and register the capture hooks',
  flags: {
    json: jsonFlag('pretty'),
    agent: { kind: 'choice', separator: ',', choices: AGENT_IDS, description: st`comma-separated agents whose transcripts are read (default: ${st.default('claude,codex')})` },
    ontology: { kind: 'bool', description: st`also save the session ontology as ${st.loc('Types/session-types.md')}` },
    'dry-run': { kind: 'bool', description: 'print the diff of each file and write nothing' },
    off: { kind: 'bool', description: st`set ${st.value('sessions.enabled')} to false and remove the hooks; the cache is kept` },
  },
  exitCodes: { [EXIT_OK]: 'enabled, disabled or already so', [EXIT_ERROR]: 'usage error, or .tg/config.json is not a JSON object' },
  run(ctx, _args, flags) {
    const agents = flags.get('agent') as AgentId[] | undefined;
    const { changes, notes, error } = planEnable(ctx.root, { agents: agents?.length ? agents : undefined, ontology: flags.get('ontology'), off: flags.get('off') });
    if (error) {
      ctx.err(`${error}\n`);
      return EXIT_ERROR;
    }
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
    const deadline = giveUp ? Date.now() + giveUp * 1000 : undefined;
    const explicit = explicitDirs(ctx, flags.get('sessions-dir') as string[] | undefined);
    if (!explicit) return EXIT_ERROR;
    const s = settingsOr(ctx, explicit);
    if (!s) return EXIT_ERROR;
    const since = sinceDate(ctx, flags.get('since'));
    if (since === null) return EXIT_ERROR;
    const sourcePath = flags.get('source') ? resolve(ctx.cwd, flags.get('source')!) : undefined;
    if (sourcePath && !statSync(sourcePath, { throwIfNoEntry: false })?.isFile()) {
      ctx.err(`--source: there is no file ${sourcePath}; give the path of a transcript\n`);
      return EXIT_ERROR;
    }
    const agents = flags.get('agent') as AgentId[] | undefined;
    const r = indexSessions(s, { agents: agents?.length ? agents : undefined, since, session: flags.get('session'), sourcePath, deadline });
    if (r.gaveUp) return EXIT_OK;
    if (ctx.json) ctx.out(`${toJson(r, ctx.jsonFormat)}\n`);
    else if (r.busy) ctx.out('Another tg sessions index is running; nothing done.\n');
    else {
      ctx.out(`Indexed ${r.added.length} new and ${r.updated.length} changed session${r.added.length + r.updated.length === 1 ? '' : 's'}; ${r.unchanged.length} unchanged.\n`);
      if (r.excluded.length) ctx.out(`Kept out by tg:no-index: ${r.excluded.length}\n`);
      if (r.pruned.length) ctx.out(`Left out because pruned: ${r.pruned.length} (--session <id> indexes one again)\n`);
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
    file: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only sessions with an episode that edited this file' },
  },
  exitCodes: { [EXIT_OK]: 'listed', ...NOT_ENABLED_EXIT },
  run(ctx, _args, flags) {
    if (!settingsOr(ctx)) return EXIT_ERROR;
    const since = sinceDate(ctx, flags.get('since'));
    if (since === null) return EXIT_ERROR;
    const entries = listSessions(ctx.root, { agent: flags.get('agent') as AgentId | undefined, since, file: flags.get('file') });
    ctx.out(ctx.json ? `${toJson({ sessions: entries }, ctx.jsonFormat)}\n` : listMarkdown(entries));
    return EXIT_OK;
  },
});

const show = command({
  name: 'show',
  summary: 'Show the turns a session anchor names, quoted as data',
  args: [{ name: 'anchor', kind: 'string', description: 'session:<agent>/<id>[#e<n>|#t<n>|#t<n>-t<m>]' }],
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
  summary: 'Search cached turn text, deterministically',
  args: [{ name: 'query', kind: 'string', variadic: true, description: 'words that must all occur in a turn' }],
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
  exitCodes: { [EXIT_OK]: 'shown', [EXIT_FINDINGS]: 'a transcript that is not indexed will soon be deleted by its agent', ...NOT_ENABLED_EXIT },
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
  flags: {
    json: jsonFlag('pretty'),
    'older-than': { kind: 'int', placeholder: 'days', description: 'delete sessions that ended more than this many days ago' },
    'dry-run': { kind: 'bool', description: 'list them and delete nothing' },
  },
  exitCodes: { [EXIT_OK]: 'pruned', [EXIT_ERROR]: 'usage error' },
  // Also while sessions are off: it reads no transcript, and whoever turned them off may want the cache gone.
  run(ctx, _args, flags) {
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

// @tg: implements:: [[openspec:tg-sessions#Sessions commands]]
export const sessions = command({
  name: 'sessions',
  group: AGENT_GROUP,
  summary: 'Read past agent sessions (Claude Code, Codex) into a local, redacted cache, and search them as evidence',
  subCommands: { enable, index, list, show, search, status, prune },
});

register(sessions);
