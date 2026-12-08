import { existsSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { validateVault, type VaultFinding, type NoteInput } from '@obsigraph/core';
import { listNotes, parseYaml, readNote } from '@obsigraph/node-vault';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, VERSION, type Ctx, type ParsedFlags, toJson } from '../cli.mjs';
import { createFormatter, DEFAULT_STYLE_OPTIONS, formatLocation, type Formatter, type StyleOptions, formatMessage } from '../colors.mjs';
import { usageText } from '../cli/help.mjs';
import { resolveSchemaFolder, SCHEMA_FOLDER_FLAG, VAULT_FLAG } from '../config.mjs';


/** Short descriptions for SARIF rules, from the TGS specification's diagnostics table. */
const RULES: Record<string, string> = {
  'invalid-declaration': 'A schema key has a value of the wrong shape',
  'invalid-name': 'An edge type or inverse name is not one an edge line can carry',
  'unknown-kind': 'A property declares an unsupported kind',
  'duplicate-declaration': 'A type, edge type or prefix is declared in more than one schema note',
  'unknown-prefix': 'A uri uses a prefix that is not declared',
  'unsupported-version': 'The schema note declares a TGS version this reader does not support',
  'unknown-key': 'A schema declares a key from a newer TGS version',
  'missing-property': 'A required property is absent, null or empty',
  'value-not-allowed': 'A property value is not one of its allowed values',
  'unexpected-list': 'A property that is not many holds a list',
  'edge-not-allowed': 'An outgoing edge type is not allowed for the note type',
  'missing-edge': 'A required edge is missing',
  'too-many-edges': 'An edge that is not many appears more than once',
  'wrong-target-type': 'The edge target has none of the allowed target types',
  'wrong-source-type': 'The edge source has none of the edge type\'s source types',
  'missing-edge-property': 'A required edge property is absent',
  'edge-value-not-allowed': 'An edge property value is not one of its allowed values',
  'inverse-conflict': 'An inverse edge name is claimed by two edge types, or also declared as a different edge type',
  'inverse-duplicate': 'An inverse edge name is also declared as an edge type that says the same, reversed; that declaration is ignored',
  'inverse-mismatch': 'The two ends of one inverse or symmetric edge have different properties, or one denies what the other asserts',
  'missing-inverse': 'An inverse or symmetric edge is written at one end only',
  'edge-syntax': 'A malformed edge line, property block or duplicate edge id',
  style: 'An invalid visualization value',
  embed: 'A malformed, ambiguous or unpinned edge embed',
  'ambiguous-link': 'A bare link matches both a Markdown and an AsciiDoc note; write the extension',
  'adoc-include': 'An AsciiDoc include path uses an attribute the file does not set',
  'adoc-visible-edge': 'Edge syntax in AsciiDoc outside a comment renders as a description list',
  'adoc-meta-conflict': 'A property is set by both the leading block and a :tg-*: attribute',
  'frontmatter-yaml': 'The leading comment block of an AsciiDoc note is not valid YAML',
};

const str = (flags: Map<string, string | true>, k: string) => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);
/** The finding codes of `--only` or `--ignore`, already split and trimmed by the parser; `null` when the option is not given. */
const codes = (v: string[] | undefined) => (v === undefined ? null : new Set(v.filter(Boolean)));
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
  const used = [...new Set(findings.map((f) => f.code))].sort();
  const uri = (p: string) => relative(cwd, join(vault, p)).split(sep).join('/');
  const log = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'tg',
            version: VERSION,
            informationUri: 'https://typedgraph.org',
            rules: used.map((id) => ({ id, shortDescription: { text: RULES[id] ?? id } })),
          },
        },
        results: findings.map((f) => ({
          ruleId: f.code,
          level: f.severity,
          message: { text: f.message },
          locations: f.path === null ? [] : [{ physicalLocation: { artifactLocation: { uri: uri(f.path) }, region: { startLine: f.line ?? 1 } } }],
        })),
      },
    ],
  };
  return `${JSON.stringify(log, null, 2)}\n`;
}

// @tg: implements:: [[cli#Vault validation]] {since: "2026-10-09"}
// @lat: [[cli#Vault validation]]
// @tg: implements:: [[openspec:tg-validate#Exit codes and strictness]]
// @tg: implements:: [[openspec:tg-validate#Selecting findings]]
// @tg: implements:: [[openspec:tg-validate#Output formats]]
async function runValidate(ctx: Ctx, flags: ParsedFlags<typeof VALIDATE_FLAGS>): Promise<number> {
  const started = Date.now();
  const format = flags.get('format') ?? (ctx.json ? 'json' : 'text');
  const vault = resolve(ctx.cwd, flags.get('vault') ?? '.');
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
  const only = codes(flags.get('only'));
  const ignore = codes(flags.get('ignore')) ?? new Set<string>();
  const findings = validateVault(notes, {
    schemaFolder: schema.folder,
    schemaOnly: flags.get('schema-only'),
    frontmatterEdges: flags.get('frontmatter-edges'),
    parseYaml,
  }).filter((f) => (!only || only.has(f.code)) && !ignore.has(f.code));
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.length - errors;
  const failed = errors > 0 || (flags.get('strict') && warnings > 0);

  if (format === 'json') ctx.out(`${toJson({ ok: !failed, notes: notes.length, counts: { error: errors, warning: warnings }, findings })}\n`);
  else if (format === 'sarif') ctx.out(sarif(findings, vault, ctx.cwd));
  else ctx.out(text(findings, notes.length, createFormatter(DEFAULT_STYLE_OPTIONS, ctx.color)));
  if (ctx.verbose) ctx.err(`validated ${plural(notes.length, 'note')} in ${Date.now() - started} ms\n`);
  return failed ? EXIT_FINDINGS : EXIT_OK;
}

const VALIDATE_FLAGS = flags({
  vault: VAULT_FLAG,
  'schema-folder': { ...SCHEMA_FOLDER_FLAG, description: 'folder of the schema notes (else schemaFolder in the vault\'s .tg/config.json, else Types/)' },
  only: { kind: 'string', separator: ',', placeholder: 'code', description: 'report only these comma-separated finding codes' },
  ignore: { kind: 'string', separator: ',', placeholder: 'code', description: 'skip these comma-separated finding codes' },
  'schema-only': { kind: 'bool', description: 'check only the schema notes\' declarations' },
  'frontmatter-edges': { kind: 'bool', description: 'read links in frontmatter properties as edges' },
  strict: { kind: 'bool', description: 'exit 1 on warnings too' },
  format: { kind: 'choice', choices: ['text', 'json', 'sarif'], description: 'output format (default: text, json with --json)', errorMessage: (v) => `unknown format "${v}"; expected text, json or sarif` },
});

export const validate = command({
  name: 'validate',
  summary: 'Validate a vault against its schema notes: edge syntax, schema, style and embed findings',
  flags: VALIDATE_FLAGS,
  noProject: true,
  run(ctx, args, flags) {
    if (args.length) {
      ctx.err(`usage: ${usageText(validate)}\n`);
      return EXIT_ERROR;
    }
    return runValidate(ctx, flags);
  },
});

register(validate);
