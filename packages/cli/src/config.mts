import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag } from './cli/args.mjs';
import { TG_CONFIG_PATH, configFolder, DEFAULT_SCHEMA_FOLDER, DEFAULT_INVERSE_HEADING, DEFAULT_TEMPLATES_FOLDER, frontmatterEdgesOf, inverseEdgesOf, normalizeFolder, parseConfig, schemaFolderOf, schemaFolderProblem, templatesFolderOf, type CodeMode, type DeletionPolicy, type InversePlacement, type SourceOfTruth, type CheckedConfig, type TgConfig } from '@typedgraph/core';
import { st, type StyledText } from './cli/styling.mjs';

export { configFolder, schemaFolderProblem };

/** `--vault`, shared by every command that reads a vault folder (`validate`, `sync`, `export`, `schema`). */
export const VAULT_FLAG = flag({
  kind: 'string',
  placeholder: 'dir',
  description: st`vault folder to read (default: ${st.flag('--dir')}, else the current directory)`,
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

/** `--code`, shared by the commands that query the graph (`cypher`, `dashboard`). */
export const CODE_FLAG = flag({
  kind: 'choice',
  choices: ['off', 'annotated', 'all'],
  description: st`code nodes to add to the graph (default: ${st.value('TG_CODE')}, else ${st.default('annotated')})`,
});

/** The code mode of a run: `--code`, else `TG_CODE`, else `annotated`. */
// @tg: implements:: [[openspec:code-layer#Code mode setting]]
export function codeMode(flag: string | true | undefined, env: string | undefined): CodeMode {
  const v = typeof flag === 'string' ? flag : env;
  if (v === 'off' || v === 'all' || v === 'annotated') return v;
  if (v) throw new Error(`unknown code mode "${v}"; expected off, annotated or all`);
  return 'annotated';
}

/** `--[no-]frontmatter-edges`, shared by every command that can read frontmatter links as edges (`validate`, `sync`). */
export const FRONTMATTER_EDGES_FLAG = flag({
  kind: 'optional-bool',
  description: st`read links in frontmatter properties as edges (else ${st.value('parser.frontmatterEdges')} in ${st.loc('.tg/config.json')}, else off)`,
});

/** What each key of `.tg/config.json` means, for `tg help config-file`; typed by `TgConfig`, so a new key needs one. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const CONFIG_KEYS: Record<keyof TgConfig, StyledText> = {
  notes: st`A list of folders or globs, relative to the project root, of Markdown and AsciiDoc files outside the docs folder read as notes, each one typed node with its properties; an entry starting with ${st.value('!')} takes files back out, and the last match wins. Notes are checked by ${st.cmd('tg check')}, found by ${st.cmd('tg locate')}, ${st.cmd('tg section')} and ${st.cmd('tg search')}, and queryable with ${st.cmd('tg cypher')} (default: ${st.default('none')})`,
  schemaFolder: st`The folder of the schema notes, relative to the project root, for every command that reads or writes the ontology; ${st.flag('--schema-folder')} overrides it (default: ${st.default('Types')})`,
  templatesFolder: st`The folder of the type template notes that ${st.cmd('tg init')}, ${st.cmd('tg upgrade')}, ${st.cmd('tg migrate')} and ${st.cmd('tg gen')} write; ${st.flag('--templates-folder')} overrides it (default: ${st.default('Templates')})`,
  parser: st`How notes are read into the graph, for the CLI, the Obsidian plugin and VS Code alike: ${st.value('frontmatterEdges')} (${st.value('true')} or ${st.value('false')}) reads links in frontmatter properties as edges; ${st.flag('--[no-]frontmatter-edges')} overrides it (default: ${st.default('false')})`,
  sync: st`How ${st.cmd('tg sync')} and the editors keep notes consistent: ${st.value('inverseEdges')} holds the defaults of ${st.flag('--placement')}, ${st.flag('--heading')}, ${st.flag('--property-winner')} and ${st.flag('--deletion-winner')} (${st.value('placement')}, ${st.value('heading')}, ${st.value('propertyWinner')}, ${st.value('deletionWinner')}); a flag overrides each`,
  sessions: st`Agent session transcripts read as evidence, off by default: ${st.value('enabled')} (set by ${st.cmd('tg sessions enable')}), ${st.value('agents')} (${st.value('claude')}, ${st.value('codex')}), ${st.value('claudeDir')} and ${st.value('codexDir')} in place of the agents' own folders, ${st.value('redact')} (regular expressions replaced before caching) and ${st.value('dropFiles')} (file globs whose reads are dropped); the cache in ${st.loc('.tg/sessions/')} never leaves the machine`,
  harvest: st`How ${st.cmd('tg harvest')} finds candidates: ${st.value('phrases')} (extra phrases per detector), ${st.value('detectors')} (the detectors to run) and ${st.value('proposedBy')} (the ${st.edge('proposed_by')} target of suggested records)`,
  roles: st`The kinds of agents and people that read the graph, by name, shown with ${st.cmd('tg role show')}: ${st.value('purpose')}, ${st.value('select')} (Cypher queries for what the role sees), ${st.value('exclude')} (${st.value('folders')} and ${st.value('types')} it never sees), ${st.value('outside')} (${st.value('title')}, ${st.value('marker')} or ${st.value('silent')}, default: ${st.default('marker')}) and ${st.value('budget')} (estimated tokens, default: ${st.default('1500')}); a role focuses its reader and is not access control`,
};

/** Where the committed config lives; the derived caches beside it are ignored. */
export const CONFIG_FILE = TG_CONFIG_PATH;

/** Contents of the `.tg/.gitignore` that keeps derived files out of git but `config.json` in. */
export const TG_GITIGNORE = 'vectors.json\nvectors.f32\nsessions/\n';

/** Write a file in `.tg/cache/`, a folder that keeps itself out of git, whatever the project's `.tg/.gitignore` lists. */
// @tg: implements:: [[openspec:tg-context#Edit hook]]
// @tg: implements:: [[openspec:tg-context#Episodes in context]]
export function writeTgCache(root: string, file: string, text: string): void {
  const dir = join(root, '.tg/cache');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '.gitignore'), '*\n');
  const tmp = join(dir, `${file}.${process.pid}.tmp`);
  writeFileSync(tmp, text);
  renameSync(tmp, join(dir, file));
}

/** What is wrong with the config as the message of a finding on that file, which names it already. */
export function configFindingMessage(error: string): string {
  return error.replaceAll(`${TG_CONFIG_PATH}: `, '');
}

/** Read `.tg/config.json` under `root` and check it ({@link parseConfig}); a missing file is the empty config. */
// @tg: implements:: [[openspec:tg-cli#Schema folder]]
export function readConfig(root: string): CheckedConfig {
  let text: string | null = null;
  try {
    text = readFileSync(join(root, TG_CONFIG_PATH), 'utf8');
  } catch (e) {
    // A missing or unreadable file is the empty config, but an unreadable one does not say that no roles are declared.
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') return { ...parseConfig(null), rolesError: `${TG_CONFIG_PATH}: cannot be read (${code ?? String(e)})` };
  }
  return parseConfig(text);
}

/** Tell the person what is wrong with the config of `root`; the command carries on, with the default for each broken key. */
// @tg: implements:: [[openspec:tg-cli#Parser options from the project config]]
// @tg: implements:: [[openspec:tg-cli#Sync options from the project config]]
export function reportConfigError(root: string, err: (text: string) => void): void {
  const { error } = readConfig(root);
  if (error) err(`${error}; the default is used instead\n`);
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
