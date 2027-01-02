import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { configFolder, folderClash, readConfig, resolveSchemaFolder, resolveTemplatesFolder, TG_GITIGNORE, SCHEMA_FOLDER_FLAG, TEMPLATES_FOLDER_FLAG } from '../config.mjs';
import { walkProject } from '../walk.mjs';
import { command, EXIT_ERROR, EXIT_OK, flags, register, SETUP_GROUP, type Ctx, type ParsedFlags, toJson, jsonFlag } from '../cli.mjs';
import { unifiedDiff } from '../diff.mjs';
import { DOCS_DIRS, existingDocsDir, type DocsDir } from '../root.mjs';
import { TG_CONFIG_PATH, DEFAULT_SCHEMA_FOLDER, DEFAULT_TEMPLATES_FOLDER, deserializeConfig, parseMarkdown, serializeConfig, withConfig, type RoleConfig, type SpecFrameworkId, type TgConfig } from '@typedgraph/core';
import { AGENT_IDS, AGENTS, detectAgents, parseAgents, type Agent } from './agents.mjs';
import { CORE_ONTOLOGY_FILE, moveToCore } from '../core-ontology.mjs';
import { forSchema, forTemplates, ONTOLOGY_TEMPLATES, OPENSPEC_PATCHES, SKILLS, SPEC_TEMPLATES, STAGE_PATCHES, TEMPLATES } from './gen.mjs';
import { withOpenspecRules } from './openspec-config.mjs';
import { detectIntegrations, forIntegrations, INTEGRATION_IDS, INTEGRATIONS, parseIntegrations, WORKFLOW_PATH, workflowText, type IntegrationId } from '../integrations.mjs';
import { DEFAULT_ROLE_IDS, DEFAULT_ROLES, declaresRoleTypes, planRoles, rolesInConfig, type DefaultRole } from '../default-roles.mjs';
import { offerUpdate } from '../update.mjs';
import { adrDirs, detectSpecs, forSpecs, forStage, installOptions, showCommand, SPEC_IDS, SPEC_ONTOLOGY_FILE, SPEC_SETUPS, SPEC_STAGES, specOntology, specSetup } from '../specs.mjs';
import { st } from '../cli/styling.mjs';

export { forSchema };

export const BEGIN = '%% tg:begin %%';
export const END = '%% tg:end %%';
const LAT_BEGIN = '%% lat:begin %%';
const LAT_END = '%% lat:end %%';

export interface Change {
  path: string;
  before: string | null;
  after: string;
}

const block = (docs: DocsDir, specs: readonly SpecFrameworkId[], folder: string, integrations: readonly IntegrationId[] = []): string => `${BEGIN}\n${forSchema(forIntegrations(forDocs(forSpecs(TEMPLATES.agents, specs), docs), integrations), folder).trimEnd()}\n${END}\n`;

/** Template text for a project whose docs folder is `docs`: the bundled text names `lat.md/`. */
// @tg: implements:: [[openspec:tg-agent-integration#Docs folder choice]]
export function forDocs(text: string, docs: DocsDir): string {
  return docs === 'lat.md' ? text : text.replaceAll('lat.md/lat.md', `${docs}/${docs}`).replaceAll('lat.md/', `${docs}/`);
}

/** A tg ontology file such as `Types/core-types.md`, moved into the schema folder `folder`. */
export const inSchemaFolder = (file: string, folder: string): string => `${folder}${basename(file)}`;

function between(text: string, begin: string, end: string): { start: number; stop: number } | null {
  const s = text.indexOf(begin);
  const e = text.indexOf(end, s + begin.length);
  return s === -1 || e === -1 ? null : { start: s, stop: e + end.length };
}

/** Put the managed block into an instruction file, replacing a previous tg block and, with `migrate`, a lat block. */
// @tg: implements:: [[openspec:tg-agent-integration#Migration from lat]]
export function withBlock(existing: string | null, migrate: boolean, docs: DocsDir = 'lat.md', specs: readonly SpecFrameworkId[] = [], folder: string = DEFAULT_SCHEMA_FOLDER, integrations: readonly IntegrationId[] = []): { text: string; hadLat: boolean } {
  const text = existing ?? '';
  const mine = between(text, BEGIN, END);
  const lat = between(text, LAT_BEGIN, LAT_END);
  const managed = block(docs, specs, folder, integrations).trimEnd();
  if (mine) {
    const updated = `${text.slice(0, mine.start)}${managed}${text.slice(mine.stop)}`;
    // A file that already has a tg block (from an earlier init without --migrate) can still hold the lat block: drop it.
    const stale = migrate ? between(updated, LAT_BEGIN, LAT_END) : null;
    if (!stale) return { text: updated, hadLat: lat !== null };
    const after = updated.slice(stale.stop).replace(/^\n+/, '');
    return { text: `${updated.slice(0, stale.start).replace(/\n+$/, '')}${after ? `\n\n${after}` : '\n'}`, hadLat: true };
  }
  if (lat && migrate) return { text: `${text.slice(0, lat.start)}${managed}${text.slice(lat.stop)}`, hadLat: true };
  const sep = text === '' ? '' : text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
  return { text: `${text}${sep}${managed}\n`, hadLat: lat !== null };
}

interface HookEntry {
  matcher?: string;
  hooks?: { type?: string; command?: string }[];
}

/** Claude Code hook events tg handles, with the tool matcher of those that take one. */
const CLAUDE_HOOKS: readonly [string, string, string | undefined][] = [
  ['UserPromptSubmit', 'tg hook claude UserPromptSubmit', undefined],
  ['PreToolUse', 'tg hook claude PreToolUse', 'Edit|Write|MultiEdit'],
  ['Stop', 'tg hook claude Stop', undefined],
];

/** Merge tg hooks into a Claude Code settings object without disturbing other entries. */
// @tg: implements:: [[openspec:tg-agent-integration#Migration from lat]]
export function withHooks(settings: Record<string, unknown>, migrate: boolean): Record<string, unknown> {
  const out = JSON.parse(JSON.stringify(settings)) as { hooks?: Record<string, HookEntry[]> };
  out.hooks ??= {};
  for (const [event, command, matcher] of CLAUDE_HOOKS) {
    let entries = out.hooks[event] ?? [];
    if (migrate) {
      entries = entries
        .map((e) => ({ ...e, hooks: e.hooks?.filter((h) => !/^lat hook claude /.test(h.command ?? '')) }))
        .filter((e) => (e.hooks?.length ?? 0) > 0);
    }
    const present = entries.some((e) => e.hooks?.some((h) => h.command === command));
    if (!present) entries.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command }] });
    out.hooks[event] = entries;
  }
  return out;
}

/** The session capture hooks, registered only while `sessions.enabled` is true. */
export const SESSION_HOOK_EVENTS = ['SessionEnd', 'SessionStart'] as const;
const sessionCommand = (agent: 'claude' | 'codex', event: string) => `tg hook ${agent} ${event}`;

/**
 * Add the session capture hooks (`SessionEnd`, `SessionStart`) of an agent to its hooks settings, or, with `on`
 * false, remove them; every other hook is kept. Claude Code's `.claude/settings.json` and Codex's `.codex/hooks.json`
 * share the shape.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Claude Code registration]]
// @tg: implements:: [[openspec:tg-agent-integration#Codex session hooks]]
export function withSessionHooks(settings: Record<string, unknown>, agent: 'claude' | 'codex', on: boolean): Record<string, unknown> {
  const out = JSON.parse(JSON.stringify(settings)) as { hooks?: Record<string, HookEntry[]> };
  out.hooks ??= {};
  for (const event of SESSION_HOOK_EVENTS) {
    const command = sessionCommand(agent, event);
    let entries = (out.hooks[event] ?? []).map((e) => ({ ...e, hooks: e.hooks?.filter((h) => on || h.command !== command) })).filter((e) => (e.hooks?.length ?? 0) > 0);
    if (on && !entries.some((e) => e.hooks?.some((h) => h.command === command))) entries = [...entries, { hooks: [{ type: 'command', command }] }];
    if (entries.length) out.hooks[event] = entries;
    else delete out.hooks[event];
  }
  if (!Object.keys(out.hooks).length) delete out.hooks;
  return out;
}

export function withMcp(config: Record<string, unknown>, migrate: boolean, proposedBy: string | null = null): Record<string, unknown> {
  const out = JSON.parse(JSON.stringify(config)) as { mcpServers?: Record<string, unknown> };
  out.mcpServers ??= {};
  out.mcpServers.tg = { command: 'tg', args: proposedBy ? ['mcp', '--proposed-by', `[[${proposedBy}]]`] : ['mcp'] };
  if (migrate) delete out.mcpServers.lat;
  return out;
}

/**
 * The agent the MCP server writes for: with the team ontology in the schema folder and exactly one section typed
 * `TeamAgent` in the docs, its id (`agents#Claude`); otherwise null, and writes carry no `proposed_by`.
 */
// @tg: implements:: [[openspec:tg-write#Proposed by agents]]
export function teamAgent(root: string, docs: string, schemaFolder: string): string | null {
  if (!existsSync(join(root, schemaFolder, 'team-types.md')) || !existsSync(join(root, docs))) return null;
  const found: string[] = [];
  for (const rel of walkProject(join(root, docs)).filter((p) => p.endsWith('.md'))) {
    const path = `${docs}/${rel}`;
    const parsed = parseMarkdown(path, read(join(root, path)) ?? '');
    if (!parsed.frontmatter.types?.includes('TeamAgent')) continue;
    const depths = parsed.flat.map((x) => x.depth).filter((d) => d >= 2);
    const depth = depths.length ? Math.min(...depths) : 2;
    for (const x of parsed.flat) if (x.depth === depth) found.push(`${rel.replace(/\.md$/, '')}#${x.heading.trim()}`);
  }
  return found.length === 1 ? found[0]! : null;
}

export const OPENSPEC_BEGIN = '<!-- tg:begin -->';
export const OPENSPEC_END = '<!-- tg:end -->';

/** OpenSpec's skill folder and Claude Code command, by the workflow stage each one drives. */
const OPENSPEC_FILES: [keyof typeof OPENSPEC_PATCHES, string, string][] = [
  ['propose', 'openspec-propose', '.claude/commands/opsx/propose.md'],
  ['apply', 'openspec-apply-change', '.claude/commands/opsx/apply.md'],
  ['archive', 'openspec-archive-change', '.claude/commands/opsx/archive.md'],
  ['explore', 'openspec-explore', '.claude/commands/opsx/explore.md'],
];

const OPENSPEC_CONFIG = 'openspec/config.yaml';
export const ONTOLOGY_SCHEMA = 'Types/code-types.md';
const LEGACY_ONTOLOGY_SCHEMA = 'ontology/code-types.md';

/** Append or replace the tg block at the end of an OpenSpec skill or command; text outside the block is kept as is. */
// @tg: implements:: [[openspec:tg-agent-integration#OpenSpec skill patching]]
export function withOpenspecBlock(existing: string, patch: string): string {
  const managed = `${OPENSPEC_BEGIN}\n${patch.trimEnd()}\n${OPENSPEC_END}`;
  const mine = between(existing, OPENSPEC_BEGIN, OPENSPEC_END);
  if (mine) return `${existing.slice(0, mine.start)}${managed}${existing.slice(mine.stop)}`;
  const sep = existing.endsWith('\n\n') ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
  return `${existing}${sep}${managed}\n`;
}

/** What `tg init` can set up; each part can be chosen or skipped on its own. */
export const PARTS = [
  { id: 'instructions', name: 'Agent instructions (CLAUDE.md, AGENTS.md, Cursor rules)' },
  { id: 'hooks', name: 'Claude Code hooks and the tg MCP server' },
  { id: 'skills', name: 'tg skills for each agent' },
  { id: 'specs', name: 'Spec frameworks: choose and install OpenSpec, Spec Kit, Kiro, BMAD, GSD, OpenFlow or ADRs; tg steps in their skills and commands' },
  { id: 'ontology', name: 'Code ontology: code-ontology.md in the docs, Types/, Templates/' },
  { id: 'roles', name: 'Roles for agents: reviewer, security and qa in .tg/config.json, each with a Claude Code agent' },
] as const;

export type Part = (typeof PARTS)[number]['id'];
export const PART_IDS: Part[] = PARTS.map((p) => p.id);
/** Older part names still accepted on the command line. */
const PART_ALIASES_TYPED = { openspec: 'specs' } satisfies Record<string, Part>;
const PART_ALIASES = PART_ALIASES_TYPED as Record<string, Part>;
const PART_ALIAS_IDS = Object.keys(PART_ALIASES_TYPED) as (keyof typeof PART_ALIASES)[];

export interface InitOptions {
  /** Parts to set up (default all). */
  parts?: Iterable<Part>;
  /** Other tools the generated instructions, skills and spec steps are fitted to (default none). */
  integrations?: readonly IntegrationId[];
  /** Docs folder to create when the project has none (default `lat.md`); an existing one always wins. */
  docs?: DocsDir;
  /** Spec frameworks to wire up (default: the ones the project already uses). */
  specs?: readonly SpecFrameworkId[];
  /**
   * Schema folder from `--schema-folder`, already checked (with a trailing slash). It is written to
   * `.tg/config.json` when it differs from what the project uses; without it, the config's folder or `Types/`.
   */
  schemaFolder?: string;
  /**
   * Templates folder from `--templates-folder`, already checked (with a trailing slash). It is written to
   * `.tg/config.json` when it differs from what the project uses; without it, the config's folder or `Templates/`.
   */
  templatesFolder?: string;
  /** Default roles to declare, each with an agent file for Claude Code (default none). */
  roles?: readonly DefaultRole[];
}

const INDEX = `# Project

This directory defines the high-level concepts, business logic and architecture of the project in markdown, managed with the \`tg\` CLI (compatible with lat.md). Run \`tg check\` to validate it.
`;

const INDEX_ONTOLOGY = `
- [[code-ontology]] — shared vocabulary of intent types and typed edges between intent and code
`;

/** A JSON object from a file that other tools write too: empty for a missing or blank file, null for one that cannot be read as an object. */
function readJson(path: string): Record<string, unknown> | null {
  if (!existsSync(path)) return {};
  const text = read(path);
  if (text?.trim() === '') return {};
  try {
    const v = JSON.parse(text ?? '') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Plan an edit of a JSON file the user and other tools share with tg, such as `.claude/settings.json`. A file that is
 * not a JSON object (a comment or a trailing comma is enough) is left alone with a note: writing it back would lose
 * everything in it.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Unreadable settings files kept]]
export function planJson(root: string, rel: string, edit: (json: Record<string, unknown>) => Record<string, unknown>, add: (rel: string, after: string) => void, notes: string[]): void {
  const json = readJson(join(root, rel));
  if (json === null) notes.push(`${rel} is not a JSON object (comments and trailing commas are not valid JSON); it was not changed. Fix it, then run this command again.`);
  else add(rel, `${JSON.stringify(edit(json), null, 2)}\n`);
}

function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// @tg: implements:: [[openspec:tg-agent-integration#Bundled skills]]
// @tg: implements:: [[openspec:tg-agent-integration#Safe init]]
// @tg: implements:: [[openspec:tg-agent-integration#Skills-only init]]
// @tg: implements:: [[openspec:tg-agent-integration#Skills per agent]]
// @tg: implements:: [[openspec:tg-agent-integration#OpenSpec skill patching]]
// @tg: implements:: [[openspec:tg-agent-integration#Setup parts]]
export function planInit(root: string, agents: readonly Agent[], migrate: boolean, options: InitOptions = {}): { changes: Change[]; notes: string[]; empty: boolean } {
  const parts = new Set<Part>(options.parts ?? PART_IDS);
  const docs = existingDocsDir(root) ?? options.docs ?? 'lat.md';
  const specs = options.specs ?? detectSpecs(root);
  const integrations = options.integrations ?? [];
  const schemaFolder = options.schemaFolder ?? resolveSchemaFolder(root, undefined).folder;
  const templatesFolder = options.templatesFolder ?? resolveTemplatesFolder(root, undefined).folder;
  const text = (t: string) => forTemplates(forSchema(forIntegrations(forDocs(forSpecs(t, specs), docs), integrations), schemaFolder), templatesFolder);
  const changes: Change[] = [];
  const notes: string[] = [];
  // Whether the chosen parts have no file for the chosen agents at all, rather than files that are up to date.
  let empty = true;
  const add = (rel: string, after: string) => {
    empty = false;
    const before = read(join(root, rel));
    if (before !== after) changes.push({ path: rel, before, after });
  };
  const ids = new Set(agents.map((a) => a.id));
  // Codex and generic agents share `.agents/skills`; each folder is handled once.
  const skillDirs = [...new Set(agents.map((a) => a.skills))];

  if ((parts.has('instructions') || parts.has('ontology')) && !existsSync(join(root, docs))) {
    add(`${docs}/${docs}`, parts.has('ontology') ? `${INDEX}${INDEX_ONTOLOGY}` : INDEX);
  }
  if (parts.has('ontology')) planOntology(root, docs, schemaFolder, templatesFolder, add, notes);
  // Tool-owned: rewritten for the frameworks in use, so adding one later brings its types.
  const specTypes = parts.has('ontology') ? specOntology(specs) : null;
  if (specTypes) add(inSchemaFolder(SPEC_ONTOLOGY_FILE, schemaFolder), forSchema(specTypes, schemaFolder));
  if (parts.has('instructions')) {
    for (const doc of new Set(agents.map((a) => a.instructions))) {
      if (doc === '.cursor/rules/tg.mdc') {
        add(doc, text(TEMPLATES.cursor));
        continue;
      }
      const r = withBlock(read(join(root, doc)), migrate, docs, specs, schemaFolder, integrations);
      if (r.hadLat && !migrate && !(read(join(root, doc)) ?? '').includes(BEGIN)) notes.push(`${doc} has a lat.md block; it is left in place. Re-run with --migrate to replace it with the tg block.`);
      add(doc, r.text);
    }
  }
  const sessionsOn = readConfig(root).config.sessions?.enabled === true;
  if (parts.has('hooks') && ids.has('claude')) {
    planJson(root, '.claude/settings.json', (json) => {
      const settings = withHooks(json, migrate);
      return sessionsOn ? withSessionHooks(settings, 'claude', true) : settings;
    }, add, notes);
    planJson(root, '.mcp.json', (json) => withMcp(json, migrate, teamAgent(root, docs, schemaFolder)), add, notes);
  }
  if (parts.has('hooks') && ids.has('codex') && sessionsOn) {
    planJson(root, '.codex/hooks.json', (json) => withSessionHooks(json, 'codex', true), add, notes);
  }
  if (parts.has('skills')) {
    for (const dir of skillDirs) for (const [name, skill] of Object.entries(SKILLS)) add(`${dir}/${name}/SKILL.md`, text(skill));
  }
  if (parts.has('specs')) {
    for (const [stage, skill, command] of OPENSPEC_FILES) {
      const paths = skillDirs.map((dir) => `${dir}/${skill}/SKILL.md`);
      if (ids.has('claude')) paths.push(command);
      for (const rel of paths) {
        const text = read(join(root, rel));
        if (text !== null) add(rel, withOpenspecBlock(text, forIntegrations(OPENSPEC_PATCHES[stage], integrations)));
      }
    }
    const config = read(join(root, OPENSPEC_CONFIG));
    if (config !== null) {
      const next = withOpenspecRules(config, integrations);
      if (next === null) notes.push(`${OPENSPEC_CONFIG} is not a YAML mapping with a rules mapping; tg rules were not added.`);
      else add(OPENSPEC_CONFIG, next);
    }
    planSpecPatches(root, agents, add, integrations);
    planSpecScaffolds(root, specs, add, integrations);
  }
  // The pull request workflow: created once, then only its pinned version moves.
  if (integrations.includes('github-action')) add(WORKFLOW_PATH, workflowText(read(join(root, WORKFLOW_PATH))));
  const roles = parts.has('roles') ? planRoles(root, options.roles ?? [], ids.has('claude'), add, notes) : {};
  planConfig(root, { schemaFolder: options.schemaFolder, templatesFolder: options.templatesFolder, roles }, add, notes);
  return { changes, notes, empty: empty && !notes.length };
}

/**
 * Every other framework's skills and commands get the tg block of their stage
 * when they exist in a selected agent's folders: a framework whose files are
 * there is in use, whatever was ticked.
 */
// @tg: implements:: [[openspec:spec-frameworks#Framework skill patching]]
function planSpecPatches(root: string, agents: readonly Agent[], add: (rel: string, after: string) => void, integrations: readonly IntegrationId[]): void {
  const skillDirs = [...new Set(agents.map((a) => a.skills))];
  const commandDirs = [...new Set(agents.flatMap((a) => a.commands))];
  for (const setup of SPEC_SETUPS) {
    for (const stage of SPEC_STAGES) {
      const p = setup.patches[stage];
      if (!p) continue;
      const paths = [
        ...skillDirs.flatMap((d) => p.skills.map((n) => `${d}/${n}/SKILL.md`)),
        ...commandDirs.flatMap((d) => p.commands.flatMap((n) => ['.md', '.prompt.md', '.agent.md'].map((ext) => `${d}/${n}${ext}`))),
      ];
      for (const rel of paths) {
        const existing = read(join(root, rel));
        if (existing !== null) add(rel, withOpenspecBlock(existing, forIntegrations(forStage(STAGE_PATCHES[stage], setup), integrations)));
      }
    }
  }
}

/**
 * Files tg writes for a chosen framework itself: Kiro's always-included
 * steering file, and for ADRs without a folder yet, `docs/adr/` with a first
 * record and a template (written only when absent).
 */
// @tg: implements:: [[openspec:spec-frameworks#Framework scaffolds]]
function planSpecScaffolds(root: string, specs: readonly SpecFrameworkId[], add: (rel: string, after: string) => void, integrations: readonly IntegrationId[]): void {
  if (specs.includes('kiro')) add('.kiro/steering/tg.md', forIntegrations(SPEC_TEMPLATES.kiroSteering, integrations));
  if (specs.includes('adr') && !adrDirs(root).length) {
    const first = 'docs/adr/0001-record-architecture-decisions.md';
    if (!existsSync(join(root, first))) add(first, SPEC_TEMPLATES.adrFirst.replace('{{date}}', new Date().toISOString().slice(0, 10)));
    if (!existsSync(join(root, 'docs/adr/template.md'))) add('docs/adr/template.md', SPEC_TEMPLATES.adrTemplate);
  }
}

/**
 * AsciiDoc notes: when the project holds `.adoc` files outside the docs folder and has no `notes` globs yet,
 * propose them in `.tg/config.json`, and keep the derived caches in `.tg/` out of git without ignoring the config.
 * Projects without `.adoc` files are left exactly as they were.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial, reviewed: "fp:ef52f36e3316"}
function planNotes(root: string, patch: Partial<TgConfig>, notes: string[]): boolean {
  const adoc = walkProject(root).filter((e) => e.toLowerCase().endsWith('.adoc') && !DOCS_DIRS.some((d) => e.startsWith(`${d}/`)));
  if (!adoc.length) return false;
  const { config, error } = readConfig(root);
  // A config that only holds the default roles does not say that the notes were left out on purpose.
  const { raw } = deserializeConfig(read(join(root, TG_CONFIG_PATH)));
  if (error) {
    notes.push(`${error}; its notes globs were not changed.`);
  } else if (!config.notes.length && raw && Object.keys(raw).every((k) => k === 'roles')) {
    const folders = [...new Set(adoc.map((e) => (e.includes('/') ? e.slice(0, e.indexOf('/')) : '')))].sort();
    const globs = folders.map((f) => (f ? `${f}/**/*.adoc` : '*.adoc'));
    patch.notes = globs;
    notes.push(`${adoc.length} .adoc file${adoc.length === 1 ? '' : 's'} found; ${TG_CONFIG_PATH} proposes ${globs.join(', ')} as notes. Edit the globs to taste.`);
  }
  return true;
}

/**
 * A schema folder given with `--schema-folder` is recorded as `schemaFolder` in `.tg/config.json`, and a templates
 * folder given with `--templates-folder` as `templatesFolder`, when it differs from the folder the project uses,
 * so every later command (and, for the schema folder, the Obsidian plugin) reads the same one.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Schema folder choice]] {reviewed: "fp:79368534a619"}
// @tg: implements:: [[openspec:tg-agent-integration#Templates folder choice]] {reviewed: "fp:79368534a619"}
function planFolder(root: string, key: 'schemaFolder' | 'templatesFolder', folder: string | undefined, fallback: string, patch: Partial<TgConfig>): void {
  if (folder === undefined) return;
  const { config } = readConfig(root);
  const value = config[key];
  const current = value === undefined ? undefined : configFolder(value);
  const wanted = configFolder(folder);
  if (current === wanted || (current === undefined && folder === fallback)) return;
  patch[key] = wanted;
}

/** `.tg/config.json` with the AsciiDoc note globs, the schema and templates folders and the default roles, written once, and the `.tg/.gitignore` beside it. */
function planConfig(root: string, folders: { schemaFolder?: string; templatesFolder?: string; roles?: Record<string, RoleConfig> }, add: (rel: string, after: string) => void, notes: string[]): void {
  const patch: Partial<TgConfig> = {};
  const adoc = planNotes(root, patch, notes);
  planFolder(root, 'schemaFolder', folders.schemaFolder, DEFAULT_SCHEMA_FOLDER, patch);
  planFolder(root, 'templatesFolder', folders.templatesFolder, DEFAULT_TEMPLATES_FOLDER, patch);
  if (Object.keys(folders.roles ?? {}).length) patch.roles = folders.roles;
  if (Object.keys(patch).length) {
    const { raw } = deserializeConfig(read(join(root, TG_CONFIG_PATH)));
    if (raw === null) notes.push(`${TG_CONFIG_PATH} is not a JSON object; it was not changed.`);
    else add(TG_CONFIG_PATH, serializeConfig(withConfig(raw, patch)));
  }
  if (!adoc && !Object.keys(patch).length) return;
  const ignore = read(join(root, '.tg/.gitignore'));
  // An earlier `*` would hide the committed config, so it is replaced by the list of derived files.
  if (ignore === null || ignore.split('\n').some((l) => l.trim() === '*')) add('.tg/.gitignore', TG_GITIGNORE);
}

/**
 * The code ontology: its guide in lat.md, its schema in `Types/` where every
 * host looks for schema notes, and a template per type in `Templates/`. All are
 * project-owned once written, so a re-run never overwrites local edits.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Code ontology install]]
function planOntology(root: string, docs: DocsDir, folder: string, templates: string, add: (rel: string, after: string) => void, notes: string[]): void {
  const schema = inSchemaFolder(ONTOLOGY_SCHEMA, folder);
  const core = inSchemaFolder(CORE_ONTOLOGY_FILE, folder);
  const files: [string, string][] = [
    [`${docs}/code-ontology.md`, forTemplates(forSchema(forDocs(TEMPLATES.ontologyGuide, docs), folder), templates)],
    [schema, forTemplates(forSchema(forDocs(TEMPLATES.ontologySchema, docs), folder), templates)],
    ...Object.entries(ONTOLOGY_TEMPLATES).map(([type, text]): [string, string] => [`${templates}${type}.md`, text]),
  ];
  for (const [rel, text] of files) if (!existsSync(join(root, rel))) add(rel, text);
  // The shared core is tool-owned and always current. A code ontology from before 0.30 declares `contradicts`
  // itself; it moves to the core unless the project changed it, so no name is declared twice.
  const mine = read(join(root, schema));
  const moved = mine === null ? null : moveToCore(mine);
  if (moved?.text) add(schema, moved.text);
  if (moved?.kept.length) {
    notes.push(`${schema} declares its own ${moved.kept.map((k) => `'${k}'`).join(', ')} with changes of yours, so ${core} was not written; move your changes into a schema note of your own and run tg upgrade again to use the shared core.`);
  } else add(core, TEMPLATES.coreSchema);
  if (existsSync(join(root, LEGACY_ONTOLOGY_SCHEMA)) && !existsSync(join(root, schema))) {
    notes.push(`${LEGACY_ONTOLOGY_SCHEMA} is from an older tg init; tools read schemas from ${folder}, so delete it once you have moved any edits into ${schema}.`);
  }
  // The lat.md index must list every file, or `tg check` would fail right after init.
  const indexPath = `${docs}/${docs}`;
  const index = read(join(root, indexPath));
  if (index !== null && !existsSync(join(root, `${docs}/code-ontology.md`)) && !index.includes('[[code-ontology]]')) {
    add(indexPath, `${index}${index.endsWith('\n') ? '' : '\n'}${INDEX_ONTOLOGY.trimStart()}`);
  }
}

/** Agents from `--agent`, else ticked in the terminal, else detected, else Claude Code; null after reporting a bad `--agent`. */
// @tg: implements:: [[openspec:tg-agent-integration#Agent selection]]
async function chooseAgents(ctx: Ctx, root: string, flag: string[] | undefined, interactive: boolean): Promise<Agent[] | null> {
  if (flag !== undefined) {
    const { agents, unknown } = parseAgents(flag ?? []);
    if (unknown.length || !agents.length) {
      ctx.err(`unknown agent "${unknown.join(', ') || flag.join(', ')}"; expected one or more of ${AGENT_IDS.join(', ')}, comma-separated\n`);
      return null;
    }
    return agents;
  }
  const detected = detectAgents(root);
  const preselected = new Set((detected.length ? detected : AGENTS.filter((a) => a.id === 'claude')).map((a) => a.id));
  if (!interactive) return AGENTS.filter((a) => preselected.has(a.id));
  const picked = new Set(await ctx.choose!('Coding agents to set up', AGENTS.map((a) => ({ id: a.id, label: a.name, checked: preselected.has(a.id) }))));
  return AGENTS.filter((a) => picked.has(a.id));
}

/** Parts from `--only`, `--skip` and the older opt-out flags, else ticked in the terminal, else all; null after reporting a bad name. */
// @tg: implements:: [[openspec:tg-agent-integration#Setup parts]]
async function chooseParts(ctx: Ctx, flags: ParsedFlags<typeof INIT_FLAGS>, interactive: boolean): Promise<Part[] | null> {
  const list = (name: 'only' | 'skip'): Part[] | null => {
    const v = flags.get(name);
    if (v === undefined) return [];
    const ids = v.map((x) => x.trim()).filter(Boolean).map((x) => PART_ALIASES[x] ?? x);
    const bad = ids.filter((id) => !(PART_IDS as string[]).includes(id));
    if (bad.length || !ids.length) {
      ctx.err(`unknown part "${bad.join(', ') || v}" for --${name}; expected ${PART_IDS.join(', ')}, comma-separated\n`);
      return null;
    }
    return ids as Part[];
  };
  const only = list('only');
  const skip = list('skip');
  if (!only || !skip) return null;
  if (flags.get('skills-only')) only.push('skills', 'specs');
  if (flags.get('no-ontology')) skip.push('ontology');
  if (flags.get('no-openspec')) skip.push('specs');
  const given = flags.has('only') || flags.has('skip') || flags.get('skills-only') || flags.get('no-ontology') || flags.get('no-openspec');
  if (given) return (only.length ? only : PART_IDS).filter((p) => !skip.includes(p));
  if (!interactive) return [...PART_IDS];
  // Every part is offered ticked: the spec frameworks step that follows asks which framework, or none.
  const picked = await ctx.choose!('What to set up or update', PARTS.map((p) => ({ id: p.id, label: p.name, checked: true })));
  return PART_IDS.filter((p) => picked.includes(p));
}

/**
 * Integrations from `--integrations` (`none` for none), else ticked in the terminal, else the ones the project's
 * generated files already use, which is none for a new project; null after reporting a bad name.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Integrations]]
async function chooseIntegrations(ctx: Ctx, root: string, flag: string[] | undefined, interactive: boolean): Promise<IntegrationId[] | null> {
  if (flag !== undefined) {
    const r = parseIntegrations(flag);
    if ('error' in r) {
      ctx.err(`${r.error}\n`);
      return null;
    }
    return r.ids;
  }
  const detected = detectIntegrations(root);
  if (!interactive) return detected;
  const picked = await ctx.choose!(
    'Integrations to use',
    INTEGRATIONS.map((i) => ({ id: i.id, label: `${i.name}${detected.includes(i.id) ? '  (found)' : ''}`, checked: detected.includes(i.id) })),
  );
  return INTEGRATION_IDS.filter((id) => picked.includes(id));
}

/**
 * Default roles from `--roles` (`none` for none), else ticked in the terminal, else all of them in a project whose
 * config has no `roles` yet: a project that declares its own, or took one out, gets none back unasked.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Default roles]]
async function chooseRoles(ctx: Ctx, root: string, flag: string[] | undefined, interactive: boolean): Promise<DefaultRole[] | null> {
  if (flag !== undefined) {
    const ids = flag.map((x) => x.trim()).filter(Boolean);
    if (ids.length === 1 && ids[0] === 'none') return [];
    const bad = ids.filter((id) => !(DEFAULT_ROLE_IDS as string[]).includes(id));
    if (bad.length || !ids.length) {
      ctx.err(`unknown role "${bad.join(', ') || flag}"; expected one or more of ${DEFAULT_ROLE_IDS.join(', ')}, comma-separated, or none\n`);
      return null;
    }
    return DEFAULT_ROLE_IDS.filter((id) => ids.includes(id));
  }
  const declared = rolesInConfig(root);
  const open = DEFAULT_ROLE_IDS.filter((id) => !declared?.includes(id));
  if (!interactive) return declared === null ? open : [];
  if (!open.length) return [];
  const picked = await ctx.choose!('Roles for agents to add', open.map((id) => ({ id, label: `${id} — ${DEFAULT_ROLES[id].purpose}`, checked: declared === null })));
  return open.filter((id) => picked.includes(id));
}

/**
 * A framework to suggest when a project uses none, with the reason: OpenSpec's
 * change deltas suit an existing codebase, Spec Kit's feature specs a new one.
 */
// @tg: implements:: [[openspec:spec-frameworks#Project analysis]]
export function recommendSpec(root: string): { id: SpecFrameworkId; reason: string } {
  const code = walkProject(root).filter((e) => /\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|rb|php|cs|swift|c|cc|cpp|h)$/i.test(e)).length;
  return code >= 10 ? { id: 'openspec', reason: `${code} source files: change proposals with deltas fit an existing codebase` } : { id: 'speckit', reason: 'little code yet: feature specs, plans and tasks fit a new project' };
}

/**
 * Spec frameworks from `--spec` (`none` for none), else ticked in the terminal
 * (the detected ones, or the recommended one), else the detected ones. Null
 * after reporting a bad name.
 */
// @tg: implements:: [[openspec:spec-frameworks#Framework choice]] {reviewed: "fp:1bc88d1f189f"}
async function chooseSpecs(ctx: Ctx, root: string, flag: string[] | undefined, interactive: boolean): Promise<SpecFrameworkId[] | null> {
  const detected = detectSpecs(root);
  if (flag !== undefined) {
    const ids = flag.map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (ids.length === 1 && ids[0] === 'none') return [];
    const bad = ids.filter((id) => !specSetup(id));
    if (bad.length || !ids.length) {
      ctx.err(`unknown spec framework "${bad.join(', ') || flag}"; expected one or more of ${SPEC_IDS.join(', ')}, comma-separated, or none\n`);
      return null;
    }
    return SPEC_IDS.filter((id) => ids.includes(id));
  }
  if (!interactive) return detected;
  const rec = detected.length ? null : recommendSpec(root);
  const picked = await ctx.choose!(
    'Spec frameworks to use',
    SPEC_SETUPS.map((s) => ({
      id: s.id,
      // Right after the name, so a narrow terminal that shortens the line keeps it.
      label: s.blurb.replace(' — ', () => `${detected.includes(s.id) ? ' (found)' : rec?.id === s.id ? ` (recommended: ${rec.reason})` : ''} — `),
      checked: detected.includes(s.id) || rec?.id === s.id,
    })),
  );
  return SPEC_IDS.filter((id) => picked.includes(id));
}

/**
 * Set up each chosen framework the project does not use yet by running its own
 * installer (`openspec init`, `specify init`, cc-sdd, BMAD, GSD, OpenFlow), so its skills
 * exist before tg patches them. A person picks how (the installed tool, a
 * one-off npx or uvx run, or a global install first) or skips; scripts run the
 * first way only with `--install-spec`. Otherwise, and in a dry run, the
 * commands are returned as notes.
 */
// @tg: implements:: [[openspec:spec-frameworks#Framework install]]
async function installSpecs(ctx: Ctx, root: string, specs: readonly SpecFrameworkId[], agents: readonly Agent[], opts: { interactive: boolean; run: boolean; dryRun: boolean }): Promise<{ notes: string[]; installed: SpecFrameworkId[] }> {
  const notes: string[] = [];
  const installed: SpecFrameworkId[] = [];
  const present = detectSpecs(root);
  for (const id of specs) {
    if (present.includes(id)) continue;
    const setup = specSetup(id)!;
    const { options, note } = installOptions(id, agents, ctx.env, opts.interactive);
    if (!options.length) {
      if (note) notes.push(`${setup.name}: ${note}`);
      continue;
    }
    if (opts.dryRun || !ctx.exec) {
      notes.push(`${setup.name} is not set up here; ${opts.dryRun ? 'tg init would offer to run' : 'run'} ${showCommand(options[0]!.steps)}, then tg init again.`);
      continue;
    }
    let chosen = opts.run ? options[0]! : null;
    if (opts.interactive && !opts.run) {
      const pick = await ctx.select!(`Set up ${setup.name} in this project now?`, [...options.map((o) => ({ id: o.id, label: o.label })), { id: 'skip', label: 'Skip (print the command)' }]);
      chosen = options.find((o) => o.id === pick) ?? null;
    }
    if (!chosen) {
      notes.push(`${setup.name} is not set up here; run ${showCommand(options[0]!.steps)}, then tg init again so tg can add its steps.${note ? ` ${note}` : ''}`);
      continue;
    }
    let ok = true;
    for (const step of chosen.steps) {
      // Installer chatter goes to stderr, so `--json` keeps stdout to one document.
      ctx.err(`$ ${showCommand([step])}\n`);
      const code = await ctx.exec(step, root);
      if (code !== 0) {
        notes.push(`${showCommand([step])} exited with ${code}; ${setup.name} may be only partly set up.`);
        ok = false;
        break;
      }
    }
    if (ok) installed.push(id);
  }
  return { notes, installed };
}

/**
 * The docs folder: the existing one (`lat.md/` first), else `--docs`, else
 * asked in the terminal when init will create it, else `lat.md`. Null after
 * reporting a bad `--docs`.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Docs folder choice]]
async function chooseDocs(ctx: Ctx, root: string, flag: string | undefined, ask: boolean): Promise<{ dir: DocsDir; notes: string[] } | null> {
  if (flag !== undefined && !(DOCS_DIRS as readonly string[]).includes(flag)) {
    ctx.err(`unknown docs folder "${flag}"; expected ${DOCS_DIRS.join(' or ')}\n`);
    return null;
  }
  const existing = existingDocsDir(root);
  if (existing) return { dir: existing, notes: flag && flag !== existing ? [`${existing}/ already exists and is used; --docs ${flag} applies only to projects without a docs folder.`] : [] };
  if (flag) return { dir: flag as DocsDir, notes: [] };
  if (!ask) return { dir: 'lat.md', notes: [] };
  const dir = (await ctx.select!('Docs folder to create', [
    { id: 'lat.md', label: 'lat.md/  (also works with the lat command)' },
    { id: 'tg.md', label: 'tg.md/' },
  ])) as DocsDir;
  return { dir, notes: [] };
}

const INIT_FLAGS = flags({
  json: jsonFlag('minify'),
  agent: { kind: 'choice', separator: ',', choices: AGENT_IDS, description: st`comma-separated agents to set up (default: ${st.default('detected')}, else ${st.default('claude')})`, errorMessage: (v, f) => `unknown agent "${v}"; expected one or more of ${f.choices?.join(', ')}` },
  only: { kind: 'choice', separator: ',', choices: PART_IDS, hiddenChoices: PART_ALIAS_IDS, description: 'set up only these comma-separated parts (hooks: Claude Code hooks and the tg MCP server; roles needs ontology)', errorMessage: (v) => `unknown part "${v}" for --only; expected ${PART_IDS.join(', ')}, comma-separated` },
  skip: { kind: 'choice', separator: ',', choices: PART_IDS, hiddenChoices: PART_ALIAS_IDS, description: 'set up every part except these comma-separated ones', errorMessage: (v) => `unknown part "${v}" for --skip; expected ${PART_IDS.join(', ')}, comma-separated`  },
  spec: { kind: 'choice', separator: ',', choices: [...SPEC_IDS, 'none'], description: st`comma-separated spec frameworks, or ${st.value('none')} (default: those in use); one the project lacks also needs its installer`, errorMessage: (v) => `unknown spec framework "${v}"; expected one or more of ${SPEC_IDS.join(', ')}, comma-separated, or none` },
  'install-spec': { kind: 'bool', description: 'run the installer of a missing spec framework without asking; it may be downloaded with npx or uvx' },
  docs: { kind: 'choice', choices: DOCS_DIRS, description: st`docs folder to create when there is none (default: ${st.default('lat.md')})` },
  'schema-folder': SCHEMA_FOLDER_FLAG,
  'templates-folder': TEMPLATES_FOLDER_FLAG,
  'dry-run': { kind: 'bool', description: 'print the diff and write nothing, without asking' },
  write: { kind: 'bool', deprecated: true, description: st`no effect: ${st.cmd('tg init')} writes unless ${st.flag('--dry-run')} is given` },
  yes: { kind: 'bool', description: 'take the defaults without asking, also in a terminal' },
  migrate: { kind: 'bool', description: st`replace an existing lat.md setup (${st.value('lat:begin')} block, lat hooks and MCP entry)` },
  'no-ontology': { kind: 'bool', deprecated: true, description: st`same as ${st.flag('--skip')} ${st.value('ontology')}` },
  'no-openspec': { kind: 'bool', deprecated: true, description: st`same as ${st.flag('--skip')} ${st.value('specs')}` },
  'skills-only': { kind: 'bool', deprecated: true, description: st`same as ${st.flag('--only')} ${st.value('skills,specs')}` },
  integrations: { kind: 'choice', separator: ',', choices: [...INTEGRATION_IDS, 'none'], description: st`comma-separated integrations, or ${st.value('none')} (default: those in use); ${st.value('lat')}: also require ${st.cmd('lat check')}, ${st.value('github-action')}: a workflow that reviews pull requests`, errorMessage: (v) => `unknown integration "${v}"` },
  roles: { kind: 'choice', separator: ',', choices: [...DEFAULT_ROLE_IDS, 'none'], description: st`comma-separated default roles to add, or ${st.value('none')} (default: all, unless the project has roles)`, errorMessage: (v) => `unknown role "${v}"; expected one or more of ${DEFAULT_ROLE_IDS.join(', ')}, comma-separated, or none` },
  'no-update-check': { kind: 'bool', description: 'do not look for a newer tg in the npm registry and offer to install it (skipped anyway with --yes, --json or --dry-run, in CI, and with TG_NO_UPDATE_CHECK=1)' },
});

// @tg: implements:: [[openspec:tg-agent-integration#Safe init]] {reviewed: "fp:1419770fc0fd"}
// @tg: implements:: [[openspec:tg-agent-integration#Interactive setup]] {reviewed: "fp:1419770fc0fd"}
// @tg: implements:: [[openspec:tg-agent-integration#Migration from lat]] {reviewed: "fp:1419770fc0fd"}
// @tg: implements:: [[openspec:spec-frameworks#Framework choice]] {reviewed: "fp:1419770fc0fd"}
export const init = command({
  name: 'init',
  group: SETUP_GROUP,
  summary: st`Set up a project for your coding agents: docs folder, ontology, instructions, hooks, MCP server, skills, roles and spec framework`,
  description: st`In a terminal it asks what to set up, then writes; elsewhere, and with ${st.flag('--json')}, it writes the defaults at once. ${st.flag('--dry-run')} only prints the diff. Running it again overwrites your edits to the tg skills and inside the ${st.value('tg:begin')} block, and keeps the text around that block.`,
  seeAlso: [{ type: 'command', target: ['upgrade'] }, { type: 'command', target: ['gen'] }, { type: 'command', target: ['migrate'] }, { type: 'command', target: ['role'] }, { type: 'topic', target: ['config-file'] }],
  args: [{ name: 'dir', kind: 'string', default: '.', complete: 'dir', description: 'folder to set up, created when missing; the current folder is taken as it is, also inside a project' }],
  flags: INIT_FLAGS,
  noProject: true,
  exitCodes: {
    [EXIT_OK]: 'set up, previewed, or nothing to do, also when the installer of a spec framework failed',
    [EXIT_ERROR]: 'usage error, or a bad schema or templates folder; a choice cancelled with Ctrl+C exits with 130',
  },
  async run(ctx, args, flags) {
    // Init sets up the folder it is pointed at, never a parent: a stray docs folder higher up must not capture it.
    const root = resolve(ctx.cwd, args[0] ?? (flags.has('dir') ? ctx.root : '.'));
    // `--yes` and `--json` are for scripts: no checklist, no confirmation.
    const interactive = !!ctx.choose && !!ctx.select && !ctx.json && !flags.get('yes');
    const schema = resolveSchemaFolder(root, flags.get('schema-folder'));
    const templates = resolveTemplatesFolder(root, flags.get('templates-folder'));
    const folderError = schema.error ?? templates.error ?? folderClash(schema.folder, templates.folder);
    if (folderError) {
      ctx.err(`${folderError}\n`);
      return EXIT_ERROR;
    }
    // A newer tg brings newer instructions and skills: offer it before anything is chosen or written.
    const update = await offerUpdate(ctx, 'init', args, flags, interactive);
    if (update.relaunched !== null) return update.relaunched;
    const agents = await chooseAgents(ctx, root, flags.get('agent'), interactive);
    if (!agents) return EXIT_ERROR;
    const parts = await chooseParts(ctx, flags, interactive);
    if (!parts) return EXIT_ERROR;
    if (!agents.length || !parts.length) {
      ctx.out('Nothing selected; nothing to do.\n');
      return EXIT_OK;
    }
    const docs = await chooseDocs(ctx, root, flags.get('docs'), interactive && (parts.includes('instructions') || parts.includes('ontology')));
    if (!docs) return EXIT_ERROR;
    const specs = parts.includes('specs') ? await chooseSpecs(ctx, root, flags.get('spec'), interactive) : detectSpecs(root);
    if (!specs) return EXIT_ERROR;
    // Integrations change only generated text: asked for when instructions, skills or spec steps are written.
    const texts = parts.includes('instructions') || parts.includes('skills') || parts.includes('specs');
    const integrations = await chooseIntegrations(ctx, root, flags.get('integrations'), interactive && texts);
    if (!integrations) return EXIT_ERROR;
    // The default roles query the code ontology, so without it they would only be reported by `tg ontology check`.
    const ontologyNote = read(join(root, inSchemaFolder(ONTOLOGY_SCHEMA, schema.folder)));
    const roleTypes = ontologyNote === null ? parts.includes('ontology') : declaresRoleTypes(ontologyNote);
    const roles = parts.includes('roles') && (roleTypes || flags.has('roles')) ? await chooseRoles(ctx, root, flags.get('roles'), interactive) : [];
    if (!roles) return EXIT_ERROR;
    const install = parts.includes('specs') ? await installSpecs(ctx, root, specs, agents, { interactive, run: flags.get('install-spec'), dryRun: flags.get('dry-run') }) : { notes: [], installed: [] };
    const { changes, notes, empty } = planInit(root, agents, flags.get('migrate'), { parts, integrations, docs: docs.dir, specs, roles: roleTypes ? roles : [], schemaFolder: flags.has('schema-folder') ? schema.folder : undefined, templatesFolder: flags.has('templates-folder') ? templates.folder : undefined });
    notes.unshift(...update.notes, ...docs.notes, ...install.notes);
    if (roles.length && !roleTypes) notes.push(`The default roles need the types Constraint, Requirement and Scenario and the edge constrains of the code ontology, so none was added; run tg init --only ontology,roles.`);
    // Roles the project already declares are set up, though they plan no file.
    if (empty && !(parts.includes('roles') && rolesInConfig(root)?.length)) notes.push(`The chosen parts (${parts.join(', ')}) write nothing for ${agents.map((a) => a.name).join(', ')} in this project.`);
    // Writing is the default; `--dry-run` only prints the diff. `--write` is accepted for older scripts and changes nothing.
    const write = !flags.get('dry-run');
    const files = `${changes.length} file${changes.length === 1 ? '' : 's'}`;
    if (ctx.json) {
      ctx.out(`${toJson({ root, write, agents: agents.map((a) => a.id), parts, integrations, docs: docs.dir, schemaFolder: schema.folder, templatesFolder: templates.folder, specs, roles: roleTypes ? roles : [], installed: install.installed, changes: changes.map((c) => ({ path: c.path, created: c.before === null })), notes }, ctx.jsonFormat)}\n`);
    } else if (!changes.length) {
      for (const n of notes) ctx.out(`Note: ${n}\n`);
      const present = detectSpecs(root);
      ctx.out(notes.length || specs.some((id) => !present.includes(id)) ? 'No files to change.\n' : `${basename(root)} is already set up; nothing to change.\n`);
    } else if (!write) {
      const { fmt } = ctx;
      for (const c of changes) ctx.out(`${unifiedDiff(c.path, c.before, c.after, fmt)}\n\n`);
      for (const n of notes) ctx.out(`Note: ${n}\n`);
      ctx.out(`Dry run: ${files} would change. Run tg init without --dry-run to apply.\n`);
    } else {
      // Colored as the rest of the output is (`Ctx.color`); scripts get plain lines.
      const [created, updated] = ctx.color ? ['\x1b[32m+ created\x1b[0m', '\x1b[33m~ updated\x1b[0m'] : ['+ created', '~ updated'];
      for (const c of changes) ctx.out(`  ${c.before === null ? created : updated} ${c.path}\n`);
      for (const n of notes) ctx.out(`Note: ${n}\n`);
      ctx.out(`Wrote ${files}.\n`);
    }
    if (write) {
      for (const c of changes) {
        const full = join(root, c.path);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, c.after);
      }
    }
    return EXIT_OK;
  },
});

register(init);
