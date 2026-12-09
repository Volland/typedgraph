import { configFolder, normalizeFolder, schemaFolderProblem } from './schema/schema.js';

/**
 * The project config every tg host shares, `.tg/config.json`: what the tg CLI reads, the Obsidian plugin syncs
 * its schema folder with, and VS Code reads its schema folder from. Hosts do their own file access; this module
 * only parses, checks, merges and writes the text, so it runs in every host.
 */

/**
 * The checked contents of `.tg/config.json`. `spec/tg-config.schema.json` is generated from {@link TgConfigFile}, so
 * a key's doc comment is its description in editors, its `@pattern` must match {@link CONFIG_FOLDER_PATTERN} and its
 * `@default` must be the default folder as a config writes it.
 */
export interface TgConfig {
  /** Globs, relative to the project root, of `.adoc` files read as notes. */
  notes: string[];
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
}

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
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { raw: null, error: `${TG_CONFIG_PATH}: must be a JSON object` };
  return { raw: v as RawTgConfig, error: null };
}

/** The text `.tg/config.json` is written with: two-space indented JSON and a final newline. */
export function serializeConfig(raw: RawTgConfig): string {
  return `${JSON.stringify(raw, null, 2)}\n`;
}

/**
 * The checked config in a stored object: a broken key is reported in `error` and yields the empty value for what is
 * broken, so a typo never hides the rest of the project.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function checkConfig(raw: RawTgConfig): { config: TgConfig; error: string | null } {
  const config: TgConfig = { notes: [] };
  const errors: string[] = [];
  if (raw.notes !== undefined) {
    if (!Array.isArray(raw.notes) || raw.notes.some((n) => typeof n !== 'string')) errors.push(`${TG_CONFIG_PATH}: "notes" must be a list of glob strings`);
    else config.notes = raw.notes as string[];
  }
  for (const key of ['schemaFolder', 'templatesFolder'] as const) {
    if (raw[key] === undefined) continue;
    const problem = schemaFolderProblem(raw[key]);
    if (problem) errors.push(`${TG_CONFIG_PATH}: "${key}" ${problem}`);
    else config[key] = raw[key] as string;
  }
  return { config, error: errors.length ? errors.join('; ') : null };
}

/**
 * The text of `.tg/config.json` (`{ "notes": ["book/**\/*.adoc"], "schemaFolder": "Types" }`) as a checked config.
 * A missing file (null) is the empty config; a broken file or key is reported in `error` and yields the empty value
 * for what is broken.
 */
export function parseConfig(text: string | null): { config: TgConfig; error: string | null } {
  const { raw, error } = deserializeConfig(text);
  return raw === null ? { config: { notes: [] }, error } : checkConfig(raw);
}

/** The stored config with `patch` merged in, keeping every other key and their order. */
export function withConfig(before: RawTgConfig, patch: Partial<TgConfig>): RawTgConfig {
  return { ...before, ...patch };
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
