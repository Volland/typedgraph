import type { DeletionPolicy, InversePlacement, SourceOfTruth } from './schema/maintain.js';
import { checkRole, type RoleConfig } from './roles/role.js';
import { configFolder, normalizeFolder, schemaFolderProblem } from './schema/schema.js';

/**
 * The project config every tg host shares, `.tg/config.json`: what the tg CLI reads, the Obsidian plugin syncs
 * its schema folder with, and VS Code reads its schema folder from. Hosts do their own file access; this module
 * only parses, checks, merges and writes the text, so it runs in every host.
 */

/**
 * The files `notes` or `code` reads: a list of files, folders or globs, which is short for an object that only has
 * `include`.
 */
export type FileList = string[] | FileSelection;

/** What to read, what to leave out, and whether what git ignores is left out. */
export interface FileSelection {
  /**
   * Files, folders or globs, relative to the project root. An entry starting with `!` takes files back out; the last
   * match wins. Absent means every file for `code` and none for `notes`.
   */
  include?: string[];
  /**
   * Files that are left out even when `include` names them, as patterns with the meaning they have in a `.gitignore`.
   * An entry starting with `!` brings files back, also those that git ignores; the last match wins. The list replaces
   * the default one: files and folders whose name starts with a dot and, for `code`, also Markdown and
   * AsciiDoc files, `lat.md/` and `tg.md/`. `.git`, `.tg` and `node_modules` are left out unless an entry is `!.git`,
   * `!.tg` or `!node_modules`.
   */
  exclude?: string[];
  /**
   * Whether files that git ignores are left out.
   * @default true
   */
  useGitignore?: boolean;
}

/** A {@link FileList} as an object. */
export const fileSelection = (list: FileList | undefined): FileSelection => (Array.isArray(list) ? { include: list } : (list ?? {}));

/**
 * The checked contents of `.tg/config.json`. `spec/tg-config.schema.json` is generated from {@link TgConfigFile}, so
 * a key's doc comment is its description in editors, its `@pattern` must match {@link CONFIG_FOLDER_PATTERN} and its
 * `@default` must be the default folder as a config writes it.
 */
export interface TgConfig {
  /**
   * Files, folders or globs, relative to the project root, of the Markdown and AsciiDoc files outside the docs folder
   * read as notes. A folder means every `.md` and `.adoc` file below it; an MDX file is a note only when an entry ends
   * in `.mdx`, as `docs/*.{md,mdx}` does. An entry starting with `!` takes files back out; the last match wins. An
   * object with `include`, `exclude` and `useGitignore` also chooses what is left out.
   */
  notes: FileList;
  /**
   * Files, folders or globs, relative to the project root, of the files scanned for code annotations and symbols. An
   * entry starting with `!` takes files back out; the last match wins. Absent means every file. Markdown and
   * AsciiDoc files, `lat.md/`, `tg.md/`, dot files and folders and what git ignores are left out, unless an object with
   * `include`, `exclude` and `useGitignore` says otherwise.
   */
  code?: FileList;
  /**
   * The schema folder, relative to the project root, as written (`Ontology`); absent means `Types/`.
   * @default "Types"
   * @patternErrorMessage Must name a folder below the project root, relative to it and without a `..` segment.
   * @pattern ^(?!\s*(?:\.[/\\])*(?:[/\\]|[A-Za-z]:))(?!\s*(?:\.[/\\])*\.?[/\\]*\s*$)(?!(?:.*[/\\]|\s*)\.\.(?:[/\\]|\s*$))
   */
  schemaFolder?: string;
  /**
   * The folder of the type template notes, relative to the project root, as written (`Templates`); absent means `Templates/`.
   * @default "Templates"
   * @patternErrorMessage Must name a folder below the project root, relative to it and without a `..` segment.
   * @pattern ^(?!\s*(?:\.[/\\])*(?:[/\\]|[A-Za-z]:))(?!\s*(?:\.[/\\])*\.?[/\\]*\s*$)(?!(?:.*[/\\]|\s*)\.\.(?:[/\\]|\s*$))
   */
  templatesFolder?: string;
  /**
   * How notes are read into the graph: options every host applies when it indexes the project, which change what the
   * graph holds but never a note.
   */
  parser?: ParserConfig;
  /**
   * How notes are kept consistent with each other: options of the commands and editor actions that rewrite notes to
   * complete or repair what they say, such as writing the missing end of an inverse edge.
   */
  sync?: SyncConfig;
  /**
   * Agent session transcripts (Claude Code, Codex) read as evidence for typed intent. Off until `enabled` is true:
   * nothing reads a transcript before then, and the cache in `.tg/sessions/` never leaves the machine.
   */
  sessions?: SessionsConfig;
  /** How `tg harvest` finds candidate intent in cached sessions. */
  harvest?: HarvestConfig;
  /**
   * The kinds of agents and people that read the graph, by name, and what each sees: `tg role` lists and previews them.
   * A role focuses its reader and is not access control. One with an unknown or invalid key cannot be used at all.
   * @propertyNames {"pattern": "^[a-z][a-z0-9-]*$"}
   */
  roles?: Record<string, RoleConfig>;
}

/** The `sessions` object of `.tg/config.json`: whether and how tg reads agent session transcripts. */
export interface SessionsConfig {
  /**
   * Read this project's agent transcripts into the local cache. The team agrees to it by committing it; each machine
   * still indexes only its own transcripts.
   * @default false
   */
  enabled?: boolean;
  /** The agents whose transcripts are read. */
  agents?: ('claude' | 'codex')[];
  /** The folder of Claude Code's project transcripts, in place of `$CLAUDE_CONFIG_DIR/projects` or `~/.claude/projects`. */
  claudeDir?: string;
  /** The folder of Codex sessions, in place of `$CODEX_HOME/sessions` or `~/.codex/sessions`. */
  codexDir?: string;
  /** Regular expressions whose matches are replaced by `[redacted:project]` before anything is cached. */
  redact?: string[];
  /** File name globs whose reads are dropped whole, beside `.env*`, `*.pem`, `*.key`, `id_rsa*` and `id_ed25519*`. */
  dropFiles?: string[];
}

/** The `harvest` object of `.tg/config.json`: how candidate intent is found in cached sessions. */
export interface HarvestConfig {
  /** Extra phrases per detector, such as `{"phrase": ["we agreed"]}`; matched case-insensitively. */
  phrases?: Record<string, string[]>;
  /** Detectors to run; all of them when absent. */
  detectors?: ('rejected' | 'correction' | 'unapplied-record' | 'revert' | 'phrase' | 'term')[];
  /** The `proposed_by` target of suggested records, such as `team#Claude`. */
  proposedBy?: string;
}

/** The detectors `tg harvest` runs, strongest first. */
export const HARVEST_DETECTORS = ['rejected', 'correction', 'unapplied-record', 'revert', 'phrase', 'term'] as const;

/**
 * The `parser` object of `.tg/config.json`: how notes are read into the graph. Its options change what the graph
 * holds, never a note; options that rewrite notes belong in {@link SyncConfig}.
 */
export interface ParserConfig {
  /**
   * Read wikilinks and markdown links in frontmatter properties as edges typed by the property name
   * (`requirement: "[[Login]]"`). The default of `tg validate` and `tg inverses` `--[no-]frontmatter-edges`, and
   * the Obsidian plugin's "Frontmatter links as edges".
   * @default false
   */
  frontmatterEdges?: boolean;
}

/**
 * The `sync` object of `.tg/config.json`: how notes are kept consistent with each other. Its options steer the
 * commands and editor actions that rewrite notes to complete or repair them; how notes are read belongs in
 * {@link ParserConfig}.
 */
export interface SyncConfig {
  /**
   * How the missing or differing end of an inverse or symmetric edge is written: the defaults of `tg inverses`, of
   * the Obsidian plugin's and of the VS Code extension's inverse edge settings.
   */
  inverseEdges?: InverseEdgesConfig;
}

/** The `sync.inverseEdges` object of `.tg/config.json`: how both ends of inverse and symmetric edges are kept written. */
export interface InverseEdgesConfig {
  /**
   * Where a missing end goes in the other note: under `heading` (created at the end when missing), at the end of the
   * note, or as a frontmatter link, which carries no properties. The default of `tg inverses --placement`.
   * @default "heading"
   */
  placement?: InversePlacement;
  /**
   * The heading missing ends are written under. The default of `tg inverses --heading`.
   * @default "Relations"
   * @pattern \S
   */
  heading?: string;
  /**
   * When the two ends of an edge have different properties, whose are kept: the end written with the declared name,
   * or the end in the more recently modified note. The default of `tg inverses --property-winner`.
   * @default "declared"
   */
  propertyWinner?: SourceOfTruth;
  /**
   * What happens to a lone end: `keep` always writes its other end; `declared` and `last-edited` mirror deletions,
   * judged by that source of truth. The default of `tg inverses --deletion-winner`.
   * @default "keep"
   */
  deletionWinner?: 'keep' | 'declared' | 'last-edited';
}

/** The values each choice key of `sync.inverseEdges` accepts. */
export const INVERSE_EDGE_CHOICES = {
  placement: ['heading', 'end', 'frontmatter'],
  propertyWinner: ['declared', 'last-edited'],
  deletionWinner: ['keep', 'declared', 'last-edited'],
} as const satisfies { placement: readonly InversePlacement[]; propertyWinner: readonly SourceOfTruth[]; deletionWinner: readonly DeletionPolicy[] };

/** True when A and B are the same union. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
// `deletionWinner` is spelt out above so the JSON Schema has one enum; this fails to compile when it drifts from DeletionPolicy.
true satisfies Same<NonNullable<InverseEdgesConfig['deletionWinner']>, DeletionPolicy>;

/** `.tg/config.json` as a project writes it: every key optional, and `$schema` for editors. */
export interface TgConfigFile extends Partial<TgConfig> {
  /** The JSON Schema editors check the file against. */
  $schema?: string;
}

/**
 * The folders {@link schemaFolderProblem} accepts, as the JSON Schema `pattern` of `schemaFolder` and
 * `templatesFolder`: not the root, not absolute, no `..` segment.
 */
export const CONFIG_FOLDER_PATTERN = String.raw`^(?!\s*(?:\.[/\\])*(?:[/\\]|[A-Za-z]:))(?!\s*(?:\.[/\\])*\.?[/\\]*\s*$)(?!(?:.*[/\\]|\s*)\.\.(?:[/\\]|\s*$))`;

/** `.tg/config.json` as stored: a JSON object, with keys tg does not know kept as they are. */
export type RawTgConfig = Record<string, unknown>;

/** The folder, with a trailing slash, that holds the code ontology's template notes unless a project names another. */
export const DEFAULT_TEMPLATES_FOLDER = 'Templates/';

/** Where the committed config lives, relative to the project root; the derived caches beside it are ignored. */
export const TG_CONFIG_PATH = '.tg/config.json';

/**
 * The text of `.tg/config.json` as a JSON object: a missing file (null) is the empty object; text that is not JSON,
 * or not a JSON object, yields null and the reason in `error`.
 */
export function deserializeConfig(text: string | null): { raw: RawTgConfig | null; error: string | null } {
  if (text === null) return { raw: {}, error: null };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return { raw: null, error: `${TG_CONFIG_PATH}: ${(e as Error).message.split('\n')[0]}` };
  }
  if (!isObject(v)) return { raw: null, error: `${TG_CONFIG_PATH}: must be a JSON object` };
  return { raw: v, error: null };
}

/** The text `.tg/config.json` is written with: two-space indented JSON and a final newline. */
export function serializeConfig(raw: RawTgConfig): string {
  return `${JSON.stringify(raw, null, 2)}\n`;
}

/** A checked config, with what is wrong with it. */
export interface CheckedConfig {
  config: TgConfig;
  /** Every problem found, or null. */
  error: string | null;
  /** Why each broken role was left out of `config.roles`, by name; absent when none is broken. */
  roleErrors?: ReadonlyMap<string, string>;
  /** Why no role can be read at all, when the file or its `roles` is broken; it does not mean that none is declared. */
  rolesError?: string;
}

/**
 * The checked config in a stored object: a broken key is reported in `error` and yields the empty value for what is
 * broken, so a typo never hides the rest of the project.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function checkConfig(raw: RawTgConfig): CheckedConfig {
  const config: TgConfig = { notes: [] };
  const errors: string[] = [];
  if (raw.notes !== undefined) {
    config.notes = checkFileList(raw.notes, 'notes', errors) ?? [];
  }
  if (raw.code !== undefined) {
    const code = checkFileList(raw.code, 'code', errors);
    if (code) config.code = code;
  }
  for (const key of ['schemaFolder', 'templatesFolder'] as const) {
    if (raw[key] === undefined) continue;
    const problem = schemaFolderProblem(raw[key]);
    if (problem) errors.push(`${TG_CONFIG_PATH}: "${key}" ${problem}`);
    else config[key] = raw[key] as string;
  }
  if (raw.parser !== undefined) {
    const parser = checkParser(raw.parser, errors);
    if (parser) config.parser = parser;
  }
  if (raw.sync !== undefined) {
    const sync = checkSync(raw.sync, errors);
    if (sync) config.sync = sync;
  }
  if (raw.sessions !== undefined) {
    const sessions = checkSessions(raw.sessions, errors);
    if (sessions) config.sessions = sessions;
  }
  if (raw.harvest !== undefined) {
    const harvest = checkHarvest(raw.harvest, errors);
    if (harvest) config.harvest = harvest;
  }
  const roles = raw.roles === undefined ? {} : checkRoles(raw.roles, errors);
  if (roles.roles) config.roles = roles.roles;
  return { config, error: errors.length ? errors.join('; ') : null, ...(roles.roleErrors ? { roleErrors: roles.roleErrors } : {}), ...(roles.rolesError ? { rolesError: roles.rolesError } : {}) };
}

/** The usable roles, and why each of the others, or all of them, cannot be used. */
// @tg: implements:: [[openspec:tg-roles#Broken role is unusable]]
function checkRoles(raw: unknown, errors: string[]): { roles?: Record<string, RoleConfig>; roleErrors?: Map<string, string>; rolesError?: string } {
  if (!isObject(raw)) {
    const rolesError = `${TG_CONFIG_PATH}: "roles" must be an object`;
    errors.push(rolesError);
    return { rolesError };
  }
  const roles: [string, RoleConfig][] = [];
  const roleErrors = new Map<string, string>();
  for (const [name, value] of Object.entries(raw)) {
    const { role, error } = checkRole(name, value);
    if (role) roles.push([name, role]);
    else {
      roleErrors.set(name, error);
      errors.push(`${TG_CONFIG_PATH}: role "${name}": ${error}`);
    }
  }
  return { roles: Object.fromEntries(roles), ...(roleErrors.size ? { roleErrors } : {}) };
}

/** The checked `parser` object, null when it is not an object; each broken key is reported and left out. */
function checkParser(raw: unknown, errors: string[]): ParserConfig | null {
  if (!isObject(raw)) {
    errors.push(`${TG_CONFIG_PATH}: "parser" must be an object`);
    return null;
  }
  const parser: ParserConfig = {};
  if (raw.frontmatterEdges !== undefined) {
    if (typeof raw.frontmatterEdges === 'boolean') parser.frontmatterEdges = raw.frontmatterEdges;
    else errors.push(`${TG_CONFIG_PATH}: "parser.frontmatterEdges" must be true or false`);
  }
  return parser;
}

/** The checked `sync` object, null when it is not an object; each broken key is reported and left out. */
function checkSync(raw: unknown, errors: string[]): SyncConfig | null {
  if (!isObject(raw)) {
    errors.push(`${TG_CONFIG_PATH}: "sync" must be an object`);
    return null;
  }
  const sync: SyncConfig = {};
  if (raw.inverseEdges !== undefined) {
    const inverse = checkInverseEdges(raw.inverseEdges, errors);
    if (inverse) sync.inverseEdges = inverse;
  }
  return sync;
}

/** The checked `sync.inverseEdges` object, null when it is not an object; each broken key is reported and left out. */
function checkInverseEdges(raw: unknown, errors: string[]): InverseEdgesConfig | null {
  const at = `${TG_CONFIG_PATH}: "sync.inverseEdges`;
  if (!isObject(raw)) {
    errors.push(`${at}" must be an object`);
    return null;
  }
  const inverse: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(INVERSE_EDGE_CHOICES)) {
    const v = raw[key];
    if (v === undefined) continue;
    if ((allowed as readonly unknown[]).includes(v)) inverse[key] = v as string;
    else errors.push(`${at}.${key}" must be one of ${allowed.join(', ')}`);
  }
  if (raw.heading !== undefined) {
    if (typeof raw.heading === 'string' && raw.heading.trim()) inverse.heading = raw.heading.trim();
    else errors.push(`${at}.heading" must be a non-empty string`);
  }
  return inverse as InverseEdgesConfig;
}

/** The list or object a `notes` or `code` key holds, without its broken parts; undefined when it is neither. */
// @tg: implements:: [[openspec:tg-cli#File lists in the project config]] {confidence: partial}
function checkFileList(raw: unknown, key: string, errors: string[]): FileList | undefined {
  if (isStrings(raw)) return raw;
  if (!isObject(raw)) {
    errors.push(`${TG_CONFIG_PATH}: "${key}" must be a list of glob strings, or an object with "include", "exclude" and "useGitignore"`);
    return undefined;
  }
  const out: FileSelection = {};
  for (const part of ['include', 'exclude'] as const) {
    const v = raw[part];
    if (isStrings(v)) out[part] = v;
    else if (v !== undefined) errors.push(`${TG_CONFIG_PATH}: "${key}.${part}" must be a list of glob strings`);
  }
  if (typeof raw.useGitignore === 'boolean') out.useGitignore = raw.useGitignore;
  else if (raw.useGitignore !== undefined) errors.push(`${TG_CONFIG_PATH}: "${key}.useGitignore" must be true or false`);
  return out;
}

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** The checked `sessions` object, null when it is not an object; each broken key is reported and left out. */
function checkSessions(raw: unknown, errors: string[]): SessionsConfig | null {
  const at = `${TG_CONFIG_PATH}: "sessions`;
  if (!isObject(raw)) {
    errors.push(`${at}" must be an object`);
    return null;
  }
  const out: SessionsConfig = {};
  if (raw.enabled !== undefined) {
    if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
    else errors.push(`${at}.enabled" must be true or false`);
  }
  if (raw.agents !== undefined) {
    if (isStrings(raw.agents) && raw.agents.every((a) => a === 'claude' || a === 'codex')) out.agents = raw.agents as ('claude' | 'codex')[];
    else errors.push(`${at}.agents" must be a list of claude and codex`);
  }
  for (const key of ['claudeDir', 'codexDir'] as const) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] === 'string' && raw[key].trim()) out[key] = raw[key];
    else errors.push(`${at}.${key}" must be a folder path`);
  }
  if (raw.redact !== undefined) {
    const bad = isStrings(raw.redact) ? raw.redact.find((r) => { try { new RegExp(r); return false; } catch { return true; } }) : null;
    if (!isStrings(raw.redact)) errors.push(`${at}.redact" must be a list of regular expressions`);
    else if (bad !== undefined && bad !== null) errors.push(`${at}.redact" holds an invalid regular expression: ${bad}`);
    else out.redact = raw.redact;
  }
  if (raw.dropFiles !== undefined) {
    if (isStrings(raw.dropFiles)) out.dropFiles = raw.dropFiles;
    else errors.push(`${at}.dropFiles" must be a list of file name globs`);
  }
  return out;
}

/** The checked `harvest` object, null when it is not an object; each broken key is reported and left out. */
function checkHarvest(raw: unknown, errors: string[]): HarvestConfig | null {
  const at = `${TG_CONFIG_PATH}: "harvest`;
  if (!isObject(raw)) {
    errors.push(`${at}" must be an object`);
    return null;
  }
  const out: HarvestConfig = {};
  if (raw.phrases !== undefined) {
    if (isObject(raw.phrases) && Object.values(raw.phrases).every(isStrings)) out.phrases = raw.phrases as Record<string, string[]>;
    else errors.push(`${at}.phrases" must map detector names to lists of phrases`);
  }
  if (raw.detectors !== undefined) {
    if (isStrings(raw.detectors) && raw.detectors.every((d) => (HARVEST_DETECTORS as readonly string[]).includes(d))) out.detectors = raw.detectors as HarvestConfig['detectors'];
    else errors.push(`${at}.detectors" must be a list of ${HARVEST_DETECTORS.join(', ')}`);
  }
  if (raw.proposedBy !== undefined) {
    if (typeof raw.proposedBy === 'string' && raw.proposedBy.trim()) out.proposedBy = raw.proposedBy.trim();
    else errors.push(`${at}.proposedBy" must be a section id`);
  }
  return out;
}

/** True for a JSON object: not null, not an array. */
function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** `patch` merged into `before`, object values merged key by key, so keys only `before` has stay, in their order. */
function merge(before: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...before };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isObject(v) && isObject(before[k]) ? merge(before[k], v) : v;
  }
  return out;
}

/**
 * The text of `.tg/config.json` (`{ "notes": ["book/**\/*.adoc"], "schemaFolder": "Types" }`) as a checked config.
 * A missing file (null) is the empty config; a broken file or key is reported in `error` and yields the empty value
 * for what is broken.
 */
export function parseConfig(text: string | null): CheckedConfig {
  const { raw, error } = deserializeConfig(text);
  return raw === null ? { config: { notes: [] }, error, ...(error ? { rolesError: error } : {}) } : checkConfig(raw);
}

/** A patch of the stored config: any key, at any depth, may be left out. */
export type TgConfigPatch = Omit<Partial<TgConfig>, 'parser' | 'sync' | 'sessions' | 'harvest' | 'roles'> & { parser?: Partial<ParserConfig>; sync?: { inverseEdges?: Partial<InverseEdgesConfig> }; sessions?: Partial<SessionsConfig>; harvest?: Partial<HarvestConfig>; roles?: Record<string, Partial<RoleConfig>> };

/**
 * The stored config with `patch` merged in, keeping every other key and their order. Objects such as `parser` and `sync` are
 * merged key by key, so a patch of one of their keys keeps the others, including ones tg does not know.
 */
export function withConfig(before: RawTgConfig, patch: TgConfigPatch): RawTgConfig {
  return merge(before, patch as Record<string, unknown>);
}

/** Whether the config reads frontmatter links as edges; undefined when it does not say. */
export function frontmatterEdgesOf(config: TgConfig): boolean | undefined {
  return config.parser?.frontmatterEdges;
}

/** The inverse edge options the config names; a key it does not name is absent. */
export function inverseEdgesOf(config: TgConfig): InverseEdgesConfig {
  return config.sync?.inverseEdges ?? {};
}

/** The schema folder a config names, with a trailing slash; null when it names none. */
export function schemaFolderOf(config: TgConfig): string | null {
  return config.schemaFolder === undefined ? null : normalizeFolder(configFolder(config.schemaFolder));
}

/** The templates folder a config names, with a trailing slash; null when it names none. */
export function templatesFolderOf(config: TgConfig): string | null {
  return config.templatesFolder === undefined ? null : normalizeFolder(configFolder(config.templatesFolder));
}

/** The stored config with `schemaFolder` set to `folder`, as a config writes it, keeping every other key. */
export function withSchemaFolder(before: RawTgConfig, folder: string): RawTgConfig {
  return withConfig(before, { schemaFolder: configFolder(folder) });
}
