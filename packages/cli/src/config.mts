import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag } from './cli/args.mjs';
import { configFolder, DEFAULT_SCHEMA_FOLDER, normalizeFolder, schemaFolderProblem } from '@typedgraph/core';
import { st, type StyledText } from './cli/styling.mjs';

export { configFolder, schemaFolderProblem };

/** `--vault`, shared by every command that reads a vault folder (`validate`, `inverses`, `export`, `schema`). */
export const VAULT_FLAG = flag({
  kind: 'string',
  placeholder: 'dir',
  description: st`vault folder to read (default: the current directory)`,
});

/** `--schema-folder`, shared by every command that reads or writes the ontology. */
export const SCHEMA_FOLDER_FLAG = flag({
  kind: 'string',
  placeholderRaw: [['cliDefault', 'Types']],
  description: st`folder of the schema notes (else ${st.value('schemaFolder')} in ${st.loc('.tg/config.json')}, else ${st.loc('Types/')})`,
});

/** `--templates-folder`, shared by every command that writes the type templates. */
export const TEMPLATES_FOLDER_FLAG = flag({
  kind: 'string',
  placeholderRaw: [['cliDefault', 'Templates']],
  description: st`folder of the type template notes (else ${st.value('templatesFolder')} in ${st.loc('.tg/config.json')}, else ${st.loc('Templates/')})`,
});

export interface TgConfig {
  /** Globs, relative to the project root, of `.adoc` files read as notes. */
  notes: string[];
  /** The schema folder, relative to the project root, as written (`Ontology`); absent means `Types/`. */
  schemaFolder?: string;
  /** The folder of the type template notes, relative to the project root, as written (`Templates`); absent means `Templates/`. */
  templatesFolder?: string;
}

/** What each key of `.tg/config.json` means, for `tg help config-file`; typed by `TgConfig`, so a new key needs one. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const CONFIG_KEYS: Record<keyof TgConfig, StyledText> = {
  notes: st`A list of globs, relative to the project root, of AsciiDoc (${st.loc('.adoc')}) files read as notes: checked by ${st.cmd('tg check')}, found by ${st.cmd('tg locate')}, ${st.cmd('tg section')} and ${st.cmd('tg search')}, and queryable with ${st.cmd('tg cypher')} (default: ${st.default('none')})`,
  schemaFolder: st`The folder of the schema notes, relative to the project root, for every command that reads or writes the ontology; ${st.flag('--schema-folder')} overrides it (default: ${st.default('Types')})`,
  templatesFolder: st`The folder of the type template notes that ${st.cmd('tg init')}, ${st.cmd('tg upgrade')}, ${st.cmd('tg migrate')} and ${st.cmd('tg gen')} write; ${st.flag('--templates-folder')} overrides it (default: ${st.default('Templates')})`,
};

/** The folder, with a trailing slash, that holds the code ontology's template notes unless a project names another. */
export const DEFAULT_TEMPLATES_FOLDER = 'Templates/';

/** Where the committed config lives; the derived caches beside it are ignored. */
export const CONFIG_FILE = '.tg/config.json';

/** Contents of the `.tg/.gitignore` that keeps derived files out of git but `config.json` in. */
export const TG_GITIGNORE = 'vectors.json\nvectors.f32\n';

/**
 * Read `.tg/config.json`: `{ "notes": ["book/**\/*.adoc"], "schemaFolder": "Types" }`. A missing file is the empty
 * config; a broken file or key is reported in `error` and yields the empty value for what is broken, so a typo
 * never hides the rest of the project.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function readConfig(root: string): { config: TgConfig; error: string | null } {
  let raw: string;
  try {
    raw = readFileSync(join(root, CONFIG_FILE), 'utf8');
  } catch {
    return { config: { notes: [] }, error: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { config: { notes: [] }, error: `${CONFIG_FILE}: ${(e as Error).message.split('\n')[0]}` };
  }
  const obj = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) as { notes?: unknown; schemaFolder?: unknown; templatesFolder?: unknown };
  const config: TgConfig = { notes: [] };
  const errors: string[] = [];
  if (obj.notes !== undefined) {
    if (!Array.isArray(obj.notes) || obj.notes.some((n) => typeof n !== 'string')) errors.push(`${CONFIG_FILE}: "notes" must be a list of glob strings`);
    else config.notes = obj.notes as string[];
  }
  if (obj.schemaFolder !== undefined) {
    const problem = schemaFolderProblem(obj.schemaFolder);
    if (problem) errors.push(`${CONFIG_FILE}: "schemaFolder" ${problem}`);
    else config.schemaFolder = obj.schemaFolder as string;
  }
  if (obj.templatesFolder !== undefined) {
    const problem = schemaFolderProblem(obj.templatesFolder);
    if (problem) errors.push(`${CONFIG_FILE}: "templatesFolder" ${problem}`);
    else config.templatesFolder = obj.templatesFolder as string;
  }
  return { config, error: errors.length ? errors.join('; ') : null };
}

/**
 * The schema folder a command reads, with a trailing slash: `--schema-folder`, else `schemaFolder` in the
 * project's `.tg/config.json`, else `Types/`. An unusable flag value is an error for the caller to report.
 */
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function resolveSchemaFolder(root: string, flag: string | undefined): { folder: string; error: string | null } {
  if (typeof flag === 'string') {
    const problem = schemaFolderProblem(flag);
    return problem ? { folder: DEFAULT_SCHEMA_FOLDER, error: `--schema-folder ${problem}` } : { folder: normalizeFolder(configFolder(flag)), error: null };
  }
  const { schemaFolder } = readConfig(root).config;
  return { folder: schemaFolder ? normalizeFolder(configFolder(schemaFolder)) : DEFAULT_SCHEMA_FOLDER, error: null };
}

/**
 * The folder of the type template notes, with a trailing slash: `--templates-folder`, else `templatesFolder` in the
 * project's `.tg/config.json`, else `Templates/`. An unusable flag value is an error for the caller to report.
 */
// @tg: implements:: [[openspec:tg-cli#Templates folder]]
export function resolveTemplatesFolder(root: string, flag: string | undefined): { folder: string; error: string | null } {
  if (typeof flag === 'string') {
    const problem = schemaFolderProblem(flag);
    return problem ? { folder: DEFAULT_TEMPLATES_FOLDER, error: `--templates-folder ${problem}` } : { folder: normalizeFolder(configFolder(flag)), error: null };
  }
  const { templatesFolder } = readConfig(root).config;
  return { folder: templatesFolder ? normalizeFolder(configFolder(templatesFolder)) : DEFAULT_TEMPLATES_FOLDER, error: null };
}

/**
 * Why a schema folder and a templates folder cannot be used together, or null: every note directly in the schema
 * folder declares a type, so the type templates must live elsewhere.
 */
// @tg: implements:: [[openspec:tg-cli#Templates folder]]
export function folderClash(schemaFolder: string, templatesFolder: string): string | null {
  return schemaFolder === templatesFolder ? `the templates folder ${templatesFolder} must differ from the schema folder, where every note declares a type` : null;
}

/** The config file with `patch` merged in, keeping every other key and their order; null when `before` is not a JSON object. */
export function withConfig(before: string | null, patch: Record<string, unknown>): string | null {
  let obj: Record<string, unknown> = {};
  if (before !== null) {
    try {
      const v: unknown = JSON.parse(before);
      if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
      obj = v as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return `${JSON.stringify({ ...obj, ...patch }, null, 2)}\n`;
}
