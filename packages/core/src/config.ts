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
  /** How notes are read into the graph: options every host applies when it indexes the project. */
  parser?: ParserConfig;
}

/** The `parser` object of `.tg/config.json`: how notes are read into the graph. */
export interface ParserConfig {
  /**
   * Read wikilinks and markdown links in frontmatter properties as edges typed by the property name
   * (`requirement: "[[Login]]"`). The default of `tg validate` and `tg inverses` `--[no-]frontmatter-edges`, and
   * the Obsidian plugin's "Frontmatter links as edges".
   * @default false
   */
  frontmatterEdges?: boolean;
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
  if (!isObject(v)) return { raw: null, error: `${TG_CONFIG_PATH}: must be a JSON object` };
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
  if (raw.parser !== undefined) {
    const parser = checkParser(raw.parser, errors);
    if (parser) config.parser = parser;
  }
  return { config, error: errors.length ? errors.join('; ') : null };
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
export function parseConfig(text: string | null): { config: TgConfig; error: string | null } {
  const { raw, error } = deserializeConfig(text);
  return raw === null ? { config: { notes: [] }, error } : checkConfig(raw);
}

/** A patch of the stored config: any key, at any depth, may be left out. */
export type TgConfigPatch = Omit<Partial<TgConfig>, 'parser'> & { parser?: Partial<ParserConfig> };

/**
 * The stored config with `patch` merged in, keeping every other key and their order. Objects such as `parser` are
 * merged key by key, so a patch of one of their keys keeps the others, including ones tg does not know.
 */
export function withConfig(before: RawTgConfig, patch: TgConfigPatch): RawTgConfig {
  return merge(before, patch as Record<string, unknown>);
}

/** Whether the config reads frontmatter links as edges; undefined when it does not say. */
export function frontmatterEdgesOf(config: TgConfig): boolean | undefined {
  return config.parser?.frontmatterEdges;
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
