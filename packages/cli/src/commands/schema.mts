import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { isSchemaPath, readSchemaNote, schemaSetFromNotes, splitFrontmatter } from '@typedgraph/core';
import { exportOwl, importOwl, type OwlImport } from '@typedgraph/core/src/owl.js';
import { exportShacl, importShacl, planImport, schemaFormats, type ExistingNote, type ShaclImport } from '@typedgraph/core/src/shacl.js';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flag, flags, ParsedFlags, type Command, type Ctx, type FlagInfo, toJson, jsonFlag } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { IMPORT_EXPORT_GROUP } from '../cli/groups.mjs';
import { resolveSchemaFolder, SCHEMA_FOLDER_FLAG, VAULT_FLAG } from '../config.mjs';
import { targetFolder } from '../root.mjs';
import { st } from '../cli/styling.mjs';
import { missingOntology, readSchemaNotes } from '../schema-folder.mjs';

export { readSchemaNotes };

/** An absolute IRI that Turtle can write between angle brackets: a scheme, then none of the characters IRIREF excludes. */
const ABSOLUTE_IRI = /^[a-z][a-z0-9+.-]*:[^\x00-\x20<>"{}|\\^`]*$/i;

/** Report the first of the given option values that is no absolute IRI; an export with one is a file no parser reads. */
// @tg: implements:: [[openspec:shacl-interop#IRI options are absolute IRIs]]
function badIri(ctx: Ctx, options: Record<string, string | undefined>): boolean {
  const bad = Object.entries(options).find(([, iri]) => iri !== undefined && !ABSOLUTE_IRI.test(iri));
  if (bad) ctx.err(`--${bad[0]} must be an absolute IRI such as https://example.org/schema#, not "${bad[1]}"\n`);
  return bad !== undefined;
}

// @tg: implements:: [[rdf#Commands]] {since: "2026-10-06", reviewed: "fp:d3228066fe49"}
// @lat: [[rdf#Commands]]
// @tg: implements:: [[openspec:shacl-interop#Export schemas as SHACL]] {reviewed: "fp:a6156124f027"}
// @tg: implements:: [[openspec:owl-export#Export schemas as OWL]] {reviewed: "fp:a6156124f027"}
// @tg: implements:: [[openspec:owl-export#Loss report]] {reviewed: "fp:a6156124f027"}
// @tg: implements:: [[openspec:tg-cli#Schema folder required]] {reviewed: "fp:a6156124f027"}
function runExport(ctx: Ctx, outArg: string, vault: string, folder: string, flags: ParsedFlags<typeof EXPORT_FLAGS>): number {
  const format = flags.get('format') ?? 'shacl';
  const owlIris = format === 'owl' ? { 'ontology-iri': flags.get('ontology-iri'), 'ontology-version-iri': flags.get('ontology-version-iri') } : {};
  if (badIri(ctx, { base: flags.get('base'), ...owlIris })) return EXIT_ERROR;
  const noOntology = missingOntology(vault, folder);
  if (noOntology) {
    ctx.err(`${noOntology}\n`);
    return EXIT_ERROR;
  }
  const notes = readSchemaNotes(vault, folder);
  const set = schemaSetFromNotes(notes.map((n) => readSchemaNote(n.path, n.frontmatter)));
  const bodies = new Map(notes.map((n) => [n.path, splitFrontmatter(n.text).body]));
  const body = (p: string) => bodies.get(p) ?? null;
  const owl = format === 'owl' ? exportOwl(set, { base: flags.get('base'), ontologyIri: flags.get('ontology-iri'), versionIri: flags.get('ontology-version-iri'), label: folder.replace(/\/$/, ''), body }) : null;
  const ttl = owl ? owl.turtle : exportShacl(set, { base: flags.get('base'), body });
  const out = resolve(ctx.cwd, outArg);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, ttl);
  const counts = { types: set.schemas.size, edgeTypes: set.edgeTypes.size };
  if (ctx.json) {
    ctx.out(`${toJson({ out, format, ...counts, diagnostics: set.diagnostics, ...(owl ? { losses: owl.losses } : {}) }, ctx.jsonFormat)}\n`);
    return EXIT_OK;
  }
  const lines =
    counts.types + counts.edgeTypes === 0
      ? [`No types found in ${folder}; wrote prefixes only to ${relative(ctx.cwd, out)}.`]
      : [`Exported ${counts.types} type${counts.types === 1 ? '' : 's'} and ${counts.edgeTypes} edge type${counts.edgeTypes === 1 ? '' : 's'} from ${folder} to ${relative(ctx.cwd, out)} as ${owl ? 'OWL' : 'SHACL'}.`];
  if (set.diagnostics.length) {
    lines.push('', `${set.diagnostics.length} schema diagnostic${set.diagnostics.length === 1 ? '' : 's'}:`);
    for (const d of set.diagnostics) lines.push(`  ${d.path}: ${d.message}`);
  }
  if (owl) {
    lines.push('', owl.losses.length ? `Loss report (${owl.losses.length} thing${owl.losses.length === 1 ? '' : 's'} OWL does not express):` : 'Loss report: everything was expressed in OWL.');
    for (const l of owl.losses) lines.push(`  ${l.code} ${l.subject}: ${l.message}`);
  }
  ctx.out(`${lines.join('\n')}\n`);
  return EXIT_OK;
}

// @tg: implements:: [[rdf#Commands]] {since: "2026-10-06", reviewed: "fp:bcb09985668d"}
// @lat: [[rdf#Commands]]
// @tg: implements:: [[openspec:shacl-interop#Drop report]] {reviewed: "fp:9ada29c503b5"}
// @tg: implements:: [[owl#Import]] {since: "2026-12-11", reviewed: "fp:9ada29c503b5"}
// @tg: implements:: [[openspec:owl-import#Import OWL into schema notes]] {reviewed: "fp:9ada29c503b5"}
// @tg: implements:: [[openspec:owl-import#Import loss report]] {reviewed: "fp:9ada29c503b5"}
function runImport(ctx: Ctx, fileArg: string, vault: string, folder: string, flags: ParsedFlags<typeof IMPORT_FLAGS>): number {
  const file = resolve(ctx.cwd, fileArg);
  if (!existsSync(file)) {
    ctx.err(`${file} does not exist\n`);
    return EXIT_ERROR;
  }
  const layout = flags.get('layout') ?? 'auto';
  if (layout !== 'auto' && layout !== 'per-type' && layout !== 'single') {
    ctx.err(`unknown layout "${layout}"; expected auto, per-type or single\n`);
    return EXIT_ERROR;
  }
  const format = flags.get('format') ?? 'shacl';
  if (badIri(ctx, { base: flags.get('base') })) return EXIT_ERROR;
  // Schema notes lie directly in the schema folder, so the option is a note name, with or without `.md`.
  const into = flags.get('into')?.replace(/\.md$/i, '');
  if (into !== undefined && (!into.trim() || /[\\/]/.test(into))) {
    ctx.err(`--into must be the name of a note in ${folder}, such as Shapes, not a path\n`);
    return EXIT_ERROR;
  }
  let imp: ShaclImport | OwlImport;
  let found: ReturnType<typeof schemaFormats>;
  try {
    const text = readFileSync(file, 'utf8');
    found = schemaFormats(text);
    imp = format === 'owl' ? importOwl(text, { base: flags.get('base') }) : importShacl(text, { base: flags.get('base') });
  } catch (e) {
    ctx.err(`cannot read ${relative(ctx.cwd, file)} as Turtle: ${(e as Error).message}\n`);
    return EXIT_ERROR;
  }
  // Each import skips what the other one reads, so a file in the other format would pass as imported with nothing in it.
  if (!found[format]) {
    const names = { shacl: 'SHACL shapes', owl: 'OWL ontology' };
    const other = format === 'owl' ? 'shacl' : 'owl';
    ctx.err(`${relative(ctx.cwd, file)} has no ${names[format]}${found[other] ? ` but ${other === 'owl' ? 'an ' : ''}${names[other]}; import it with --format ${other}` : '; nothing was imported'}\n`);
    return EXIT_ERROR;
  }
  const plan = planImport(imp, readSchemaNotes(vault, folder), { folder, layout, into: into ?? (format === 'owl' ? 'Ontology' : undefined), force: !!flags.get('force') });
  // A name or `tgs:note` in the file can hold a slash; such a note would land elsewhere, even outside the vault.
  const stray = plan.writes.find((w) => !isSchemaPath(w.path, folder));
  if (stray) {
    ctx.err(`${[...stray.types, ...stray.edgeTypes].join(', ')} would be written to ${stray.path}, which is not a note in ${folder}; import with --layout single\n`);
    return EXIT_ERROR;
  }
  for (const w of plan.writes) {
    const full = join(vault, w.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, w.text);
  }
  const code = plan.conflicts.length ? EXIT_FINDINGS : EXIT_OK;
  if (ctx.json) {
    const report = 'losses' in imp ? { losses: imp.losses } : { dropped: imp.dropped };
    ctx.out(`${toJson({ file, types: imp.types.length, edgeTypes: imp.edgeTypes.length, writes: plan.writes.map(({ text: _t, ...w }) => w), unchanged: plan.unchanged, conflicts: plan.conflicts, warnings: plan.warnings, ...report }, ctx.jsonFormat)}\n`);
    return code;
  }
  const lines = [`Imported ${imp.types.length} type${imp.types.length === 1 ? '' : 's'} and ${imp.edgeTypes.length} edge type${imp.edgeTypes.length === 1 ? '' : 's'} from ${relative(ctx.cwd, file)}.`];
  for (const w of plan.writes) lines.push(`  ${w.created ? 'created' : 'updated'} ${w.path} (${[...w.types, ...w.edgeTypes].join(', ')})`);
  for (const p of plan.unchanged) lines.push(`  unchanged ${p}`);
  if (plan.conflicts.length) {
    lines.push('', 'Not changed:');
    for (const c of plan.conflicts) lines.push(`  ${c.message}`);
  }
  if (plan.warnings.length) {
    lines.push('', 'Not kept by this layout:');
    for (const w of plan.warnings) lines.push(`  ${w}`);
  }
  if ('losses' in imp) {
    lines.push('', imp.losses.length ? `Loss report (${imp.losses.length} thing${imp.losses.length === 1 ? '' : 's'} TGS does not express):` : 'Loss report: everything was imported.');
    for (const l of imp.losses) lines.push(`  ${l.code} ${l.subject}: ${l.message}`);
  } else {
    lines.push('', imp.dropped.length ? `Drop report (${imp.dropped.length} construct${imp.dropped.length === 1 ? '' : 's'} outside the TGS subset):` : 'Drop report: everything was imported.');
    for (const d of imp.dropped) lines.push(`  ${d.shape}: ${d.construct}`);
  }
  ctx.out(`${lines.join('\n')}\n`);
  return code;
}

const BASE_FLAG = flag({ kind: 'string', placeholder: 'iri', description: st`base IRI for declarations without a uri, ending in ${st.value('#')}, ${st.value('/')} or ${st.value(':')} because names are appended as they are (default: ${st.default('urn:tgs:')})` });

const BASE_FLAGS = flags({
  vault: VAULT_FLAG,
  'schema-folder': SCHEMA_FOLDER_FLAG,
  base: BASE_FLAG,
});

const EXPORT_FLAGS = flags({
  json: jsonFlag('pretty'),
  format: { kind: 'choice', choices: ['shacl', 'owl'], default: 'shacl', description: st`export format: SHACL shapes or an OWL ontology (default: ${st.default('shacl')})`, errorMessage: (v) => `unknown format "${v}"; expected shacl or owl` },
  vault: VAULT_FLAG,
  'schema-folder': SCHEMA_FOLDER_FLAG,
  base: BASE_FLAG,
  'ontology-iri': { kind: 'string', placeholder: 'iri', description: 'IRI of the OWL ontology (default: the base IRI without a trailing # or :); ignored by --format shacl' },
  'ontology-version-iri': { kind: 'string', placeholder: 'iri', description: 'version IRI of the OWL ontology (default: none); ignored by --format shacl' },
});

const IMPORT_FLAGS = flags({
  json: jsonFlag('pretty'),
  format: { kind: 'choice', choices: ['shacl', 'owl'], default: 'shacl', description: st`import format: SHACL shapes or an OWL ontology (default: ${st.default('shacl')})`, errorMessage: (v) => `unknown format "${v}"; expected shacl or owl` },
  vault: VAULT_FLAG,
  'schema-folder': SCHEMA_FOLDER_FLAG,
  layout: { kind: 'choice', choices: ['auto', 'per-type', 'single'], description: st`where new types go: one note per type, a single note (see ${st.flag('--into')}), or ${st.value('auto')}, the notes that a file exported by tg names, else one per type (default: ${st.default('auto')})` },
  into: { kind: 'string', placeholder: 'name', description: st`note that receives new declarations with ${st.flag('--layout single')} (default: ${st.default('Shapes')}, or ${st.default('Ontology')} for ${st.flag('--format owl')})` },
  force: { kind: 'bool', description: 'also update notes that declare types missing from the import; those types are kept' },
  base: BASE_FLAG,
});

/**
 * Run an `ontology export` or `ontology import` sub-command on its Turtle file, in the vault and schema folder its options name; a missing file
 * or a bad folder is a usage error.
 */
function inSchemaFolder<F extends Record<string, FlagInfo> & typeof BASE_FLAGS>(
  cmd: () => Command,
  flags: F,
  task: (ctx: Ctx, target: string, vault: string, folder: string, flags: NoInfer<ParsedFlags<F>>) => number,
): NonNullable<Command['run']> {
  return command({
    name: '',
    summary: '',
    flags: BASE_FLAGS,
    run(ctx, args, flags) {
      const [target] = args;
      if (!target) {
        ctx.err(`usage: ${usageText(cmd(), ['ontology', cmd().name])}\n`);
        return EXIT_ERROR;
      }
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
      return task(ctx, target, vault, schema.folder, flags as unknown as ParsedFlags<F>);
    },
  }).run!;
}

/** `tg ontology export`: the schema notes as SHACL shapes or an OWL ontology. */
export const exportCommand: Command = {
  name: 'export',
  group: IMPORT_EXPORT_GROUP,
  summary: 'Export the schema notes as SHACL shapes or an OWL ontology',
  seeAlso: [{ type: 'command', target: ['ontology', 'import'] }],
  args: [{ name: 'out', kind: 'string', placeholder: 'out.ttl', required: true, complete: 'file', description: 'Turtle file to write; an existing file is overwritten' }],
  flags: EXPORT_FLAGS,
  exitCodes: {
    [EXIT_OK]: 'SHACL shapes or OWL ontology exported',
    [EXIT_ERROR]: 'usage error, no ontology declared, the vault is not a directory or the schema folder is bad',
  },
  run: inSchemaFolder(() => exportCommand, EXPORT_FLAGS, runExport),
};

/** `tg ontology import`: SHACL shapes or an OWL ontology into schema notes. */
export const importCommand: Command = {
  name: 'import',
  group: IMPORT_EXPORT_GROUP,
  summary: 'Import SHACL shapes or an OWL ontology into schema notes',
  description: 'Writes the notes at once, without a dry run. A type or edge type that the project already declares is replaced in the note that declares it; the text and other frontmatter of that note stay. Prints what was written and what the format could not carry over.',
  args: [{ name: 'file', kind: 'string', placeholder: 'file.ttl', required: true, complete: 'file', description: 'Turtle file to read' }],
  flags: IMPORT_FLAGS,
  seeAlso: [{ type: 'command', target: ['ontology', 'export'] }],
  exitCodes: {
    [EXIT_OK]: 'SHACL shapes or OWL ontology imported',
    [EXIT_FINDINGS]: st`some schema notes were left unchanged because they declare more than the import (use ${st.flag('--force')})`,
    [EXIT_ERROR]: 'usage error, a missing or unreadable Turtle file, the vault is not a directory or the schema folder is bad',
  },
  run: inSchemaFolder(() => importCommand, IMPORT_FLAGS, runImport),
};
