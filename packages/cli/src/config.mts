import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag } from './cli/args.mjs';
import { TG_CONFIG_PATH, configFolder, DEFAULT_SCHEMA_FOLDER, DEFAULT_INVERSE_HEADING, DEFAULT_TEMPLATES_FOLDER, frontmatterEdgesOf, inverseEdgesOf, normalizeFolder, parseConfig, schemaFolderOf, schemaFolderProblem, templatesFolderOf, type DeletionPolicy, type InversePlacement, type SourceOfTruth, type TgConfig } from '@typedgraph/core';

export { configFolder, schemaFolderProblem };

/** `--vault`, shared by every command that reads a vault folder (`validate`, `inverses`, `export`, `schema`). */
export const VAULT_FLAG = flag({
  kind: 'string',
  placeholder: 'dir',
  description: 'vault folder to read (default: the current directory)',
});

/** `--schema-folder`, shared by every command that reads or writes the ontology. */
export const SCHEMA_FOLDER_FLAG = flag({
  kind: 'string',
  placeholderRaw: DEFAULT_SCHEMA_FOLDER,
  description: 'folder of the schema notes (else schemaFolder in .tg/config.json, else Types/)',
});

/** `--templates-folder`, shared by every command that writes the type templates. */
export const TEMPLATES_FOLDER_FLAG = flag({
  kind: 'string',
  placeholderRaw: DEFAULT_TEMPLATES_FOLDER,
  description: 'folder of the type template notes (else templatesFolder in .tg/config.json, else Templates/)',
});

/** `--[no-]frontmatter-edges`, shared by every command that can read frontmatter links as edges (`validate`, `inverses`). */
export const FRONTMATTER_EDGES_FLAG = flag({
  kind: 'optional-bool',
  description: 'read links in frontmatter properties as edges (else parser.frontmatterEdges in .tg/config.json, else off)',
});

/** Contents of the `.tg/.gitignore` that keeps derived files out of git but `config.json` in. */
export const TG_GITIGNORE = 'vectors.json\nvectors.f32\n';

/** Read `.tg/config.json` under `root` and check it ({@link parseConfig}); a missing file is the empty config. */
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function readConfig(root: string): { config: TgConfig; error: string | null } {
  let text: string | null = null;
  try {
    text = readFileSync(join(root, TG_CONFIG_PATH), 'utf8');
  } catch {
    // A missing or unreadable file is the empty config.
  }
  return parseConfig(text);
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
  return { folder: schemaFolderOf(readConfig(root).config) ?? DEFAULT_SCHEMA_FOLDER, error: null };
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
  return { folder: templatesFolderOf(readConfig(root).config) ?? DEFAULT_TEMPLATES_FOLDER, error: null };
}

/**
 * Whether a command reads frontmatter links as edges: `--frontmatter-edges` or `--no-frontmatter-edges`, else
 * `parser.frontmatterEdges` in the project's `.tg/config.json`, else off.
 */
// @tg: implements:: [[openspec:tg-cli#Parser options from the project config]]
export function resolveFrontmatterEdges(root: string, flag: boolean | undefined): boolean {
  return flag ?? frontmatterEdgesOf(readConfig(root).config) ?? false;
}

/** How `tg inverses` writes the ends of inverse and symmetric edges. */
export interface InverseOptions {
  placement: InversePlacement;
  heading: string;
  propertyWinner: SourceOfTruth;
  deletionWinner: DeletionPolicy;
}

/**
 * The inverse edge options of `tg inverses`: each flag given, else its key in `sync.inverseEdges` of the
 * project's `.tg/config.json`, else the default (under a `Relations` heading, the declared end winning, lone ends kept).
 */
// @tg: implements:: [[openspec:tg-cli#Sync options from the project config]]
export function resolveInverseOptions(root: string, flags: Partial<InverseOptions>): InverseOptions {
  const config = inverseEdgesOf(readConfig(root).config);
  return {
    placement: flags.placement ?? config.placement ?? 'heading',
    heading: flags.heading ?? config.heading ?? DEFAULT_INVERSE_HEADING,
    propertyWinner: flags.propertyWinner ?? config.propertyWinner ?? 'declared',
    deletionWinner: flags.deletionWinner ?? config.deletionWinner ?? 'keep',
  };
}

/**
 * Why a schema folder and a templates folder cannot be used together, or null: every note directly in the schema
 * folder declares a type, so the type templates must live elsewhere.
 */
// @tg: implements:: [[openspec:tg-cli#Templates folder]]
export function folderClash(schemaFolder: string, templatesFolder: string): string | null {
  return schemaFolder === templatesFolder ? `the templates folder ${templatesFolder} must differ from the schema folder, where every note declares a type` : null;
}
