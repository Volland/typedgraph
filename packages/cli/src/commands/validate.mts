import { existsSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { validateVault, type VaultFinding, type NoteInput } from '@typedgraph/core';
import { listNotes, parseYaml, readNote } from '@typedgraph/node-vault';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, formatFlag, register, type Ctx, type ParsedFlags, outputFormat, toJson, VALIDATION_GROUP, jsonFlag } from '../cli.mjs';
import { formatLocation, type Formatter, type StyleOptions, formatMessage } from '../colors.mjs';
import { sarifLog } from '../sarif.mjs';
import { CONFIG_FILE, configFindingMessage, FRONTMATTER_EDGES_FLAG, readConfig, resolveFrontmatterEdges, resolveSchemaFolder, SCHEMA_FOLDER_FLAG, VAULT_FLAG } from '../config.mjs';
import { VALIDATE_DIAGNOSTICS } from '../diagnostics.mjs';
import { targetFolder } from '../root.mjs';
import { st } from '../cli/styling.mjs';
import { codeFilter, hiddenOntologyWarning, IGNORE_FLAG, ONLY_FLAG } from '../finding-flags.mjs';
import { MISSING_ONTOLOGY } from '../schema-folder.mjs';


const str = (flags: Map<string, string | true>, k: string) => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Every markdown and AsciiDoc note under the vault (dot folders skipped), read-only, with parsed frontmatter. */
// @tg: implements:: [[openspec:tg-validate#Validate a vault]]
async function readVault(vault: string): Promise<NoteInput[]> {
  const files = await listNotes(vault);
  return Promise.all(files.map(async (f) => (await readNote(vault, f.path)).note));
}

function text(findings: VaultFinding[], notes: number, fmt: Formatter<StyleOptions>): string {
  // Errors red and warnings yellow, so the two stand apart at a glance; the rest is the plain line.
  const severity = (f: VaultFinding) => (f.severity === 'error' ? fmt.error(f.severity) : fmt.warning(f.severity));
  const lines = findings.map((f) => `${formatLocation(fmt, f.path ?? '(settings)', f.line)}: ${severity(f)} ${fmt.diagnosticCode(f.code)}: ${formatMessage(fmt, f.message, f.messageParts)}`);
  const errors = findings.filter((f) => f.severity === 'error').length;
  const counts = `${plural(errors, 'error')} and ${plural(findings.length - errors, 'warning')} in ${plural(notes, 'note')}.`;
  const summary = findings.length === 0 ? fmt.success(`No findings in ${plural(notes, 'note')}.`) : errors ? fmt.error(counts) : fmt.warning(counts);
  return `${[...lines, ...(lines.length ? [''] : []), summary].join('\n')}\n`;
}

/** SARIF 2.1.0 for GitHub code scanning; locations are relative to the working directory. */
// @tg: implements:: [[openspec:tg-validate#Output formats]]
function sarif(findings: VaultFinding[], vault: string, cwd: string): string {
  const uri = (p: string) => relative(cwd, join(vault, p)).split(sep).join('/');
  return sarifLog(findings.map((f) => ({ code: f.code, severity: f.severity, message: f.message, uri: f.path === null ? null : uri(f.path), line: f.line })), VALIDATE_DIAGNOSTICS);
}

// @tg: implements:: [[cli#Vault validation]] {since: "2026-10-09", reviewed: "fp:8a8c9cb9bd4e"}
// @lat: [[cli#Vault validation]]
// @tg: implements:: [[openspec:tg-validate#Exit codes and strictness]] {reviewed: "fp:166d5322b2c8"}
// @tg: implements:: [[openspec:tg-validate#Selecting findings]] {reviewed: "fp:166d5322b2c8"}
// @tg: implements:: [[openspec:tg-validate#Output formats]] {reviewed: "fp:166d5322b2c8"}
// @tg: implements:: [[openspec:tg-validate#Missing ontology]] {reviewed: "fp:166d5322b2c8"}
async function runValidate(ctx: Ctx, flags: ParsedFlags<typeof VALIDATE_FLAGS>): Promise<number> {
  const started = Date.now();
  const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'text');
  const filter = codeFilter(flags.get('only'), flags.get('ignore'), VALIDATE_DIAGNOSTICS);
  const vault = targetFolder(ctx, flags.get('vault'));
  if (!existsSync(vault) || !statSync(vault).isDirectory()) {
    ctx.err(`${vault} is not a directory\n`);
    return EXIT_ERROR;
  }
  const schema = resolveSchemaFolder(vault, flags.get('schema-folder'));
  if (schema.error) {
    ctx.err(`${schema.error}\n`);
    return EXIT_ERROR;
  }
  const notes = await readVault(vault);
  // A broken config falls back to the defaults, so other folders and edges may have been checked than it asks for.
  const { error: configError } = readConfig(vault);
  const broken: VaultFinding[] = configError ? [{ code: 'invalid-config', severity: 'error', path: CONFIG_FILE, line: null, message: configFindingMessage(configError) }] : [];
  const all = [...broken, ...validateVault(notes, {
    schemaFolder: schema.folder,
    schemaOnly: flags.get('schema-only'),
    frontmatterEdges: resolveFrontmatterEdges(vault, flags.get('frontmatter-edges')),
    parseYaml,
  })];
  const findings = all.filter((f) => filter.keeps(f.code));
  const missing = all.find((f) => f.code === MISSING_ONTOLOGY);
  const hidden = missing ? hiddenOntologyWarning(filter, missing.message, ctx.fmt) : null;
  if (hidden) ctx.err(hidden);
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.length - errors;
  const failed = errors > 0 || (flags.get('strict') && warnings > 0);

  if (format === 'json') ctx.out(`${toJson({ ok: !failed, notes: notes.length, counts: { error: errors, warning: warnings }, findings }, jsonFormat)}\n`);
  else if (format === 'sarif') ctx.out(sarif(findings, vault, ctx.cwd));
  else ctx.out(text(findings, notes.length, ctx.fmt));
  if (ctx.verbose) ctx.err(`validated ${plural(notes.length, 'note')} in ${Date.now() - started} ms\n`);
  return failed ? EXIT_FINDINGS : EXIT_OK;
}

const VALIDATE_FLAGS = flags({
  json: jsonFlag('pretty'),
  vault: VAULT_FLAG,
  'schema-folder': { ...SCHEMA_FOLDER_FLAG, description: st`folder of the schema notes (else ${st.value('schemaFolder')} in the vault's ${st.loc('.tg/config.json')}, else ${st.loc('Types/')})` },
  only: ONLY_FLAG,
  ignore: IGNORE_FLAG,
  'schema-only': { kind: 'bool', description: 'check only the schema notes\' declarations' },
  'frontmatter-edges': FRONTMATTER_EDGES_FLAG,
  strict: { kind: 'bool', description: st`exit ${st.value('1')} on warnings too` },
  format: formatFlag(['text', 'json', 'sarif'], st`output format (default: ${st.default('text')}, ${st.value('json')} with ${st.flag('--json')})`),
});

export const validate = command({
  name: 'validate',
  group: VALIDATION_GROUP,
  summary: 'Check the notes of a vault, or of any folder, against its schema notes',
  description: st`Reads every Markdown and AsciiDoc note, except in folders whose name starts with a dot, and checks its types, properties and edges against the schema notes, and the syntax of edges and embeds. It changes nothing and needs no docs folder. Broken links are found by ${st.cmd('tg check')}, undeclared edge types and edges in code by ${st.cmd('tg ontology check')}.`,
  seeAlso: [{ type: 'command', target: ['check'] }, { type: 'command', target: ['ontology', 'check'] }, { type: 'topic', target: ['diagnostics'] }],
  flags: VALIDATE_FLAGS,
  noProject: true,
  exitCodes: {
    [EXIT_OK]: st`no errors (and, with ${st.flag('--strict')}, no warnings); most findings in notes, such as a missing required property, are warnings`,
    [EXIT_FINDINGS]: st`errors found, such as a broken schema note or no schema notes, or warnings with ${st.flag('--strict')}`,
    [EXIT_ERROR]: 'usage error, the vault is not a directory or the schema folder is bad',
  },
  run(ctx, _args, flags) {
    return runValidate(ctx, flags);
  },
});

register(validate);
