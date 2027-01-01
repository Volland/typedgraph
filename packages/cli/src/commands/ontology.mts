import { schemaGraph, buildLatGraph, canonicalType, canonicalView, checkDocuments, edgeSemantics, isKnownType, isPlain, ELEMENT_LABEL, readSchemaNote, schemaSetFromNotes, isSchemaNote, noOntologyMessage, subtypesOf, withSupertypes, type EdgeTypeSchema, type ElementSchema, type Graph, type GraphNode, type PropertySchema, type SchemaSet, type SectionSchema, TypeSchema, st, styledMessage, type StyledPart, type StyledText } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, type Ctx, toJson, jsonFlag, PLAIN_FLAG } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { parseYaml } from '@typedgraph/node-vault';
import { ONTOLOGY_GROUP } from '../cli/groups.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { exportCommand, importCommand, readSchemaNotes } from './schema.mjs';
import { runQuery, schemaGraphForRole } from './graph.mjs';
import { CONFIG_FILE, resolveSchemaFolder, SCHEMA_FOLDER_FLAG } from '../config.mjs';
import { codeFilter, IGNORE_FLAG, IGNORE_MISSING_ONTOLOGY_FLAG, ONLY_FLAG } from '../finding-flags.mjs';
import { MISSING_ONTOLOGY } from '../schema-folder.mjs';
import { TypedMap } from '../cli/args.mjs';
import { roleFindings, type RoleFindingKind, type RoleLens } from '../roles.mjs';
import { suggestName as suggestEdgeName } from '../suggest-name.mjs';
import { Formatter, formatFinding, StyleOptions } from '../colors.mjs';

// Split so tg check does not read the help text as an annotation.
const TG = '@' + 'tg:';

/** Edges the graph makes itself; they are not ontology edges. */
const STRUCTURAL = new Set(['contains', 'references']);
/** Properties tg adds on its own: a pinned id, and the test name of a test-call annotation. */
const BUILTIN_PROPS = new Set(['id', 'test']);
/** Labels every node of a kind has; they say nothing about its type in the ontology. */
const GENERIC_LABELS = new Set(['Section', ELEMENT_LABEL]);

/** A schema note in the schema folder, with the types and edge types it declares. */
export interface SchemaFile {
  /** The note's path relative to the project root, such as `Types/code-types.md`. */
  relativePath: string;
  types: string[];
  edgeTypes: string[];
}

/** The ontology of a schema folder, and whether the folder gives any schema notes at all. */
interface Loaded {
  set: SchemaSet;
  folder: string;
  /** False when the folder holds no schema note (`isSchemaNote`): it is missing, is not a directory, or none is readable. */
  hasSchemaNotes: boolean;
  /** The "No ontology declared" message for this folder, naming its markdown notes when there are some; set only when `hasSchemaNotes` is false. */
  noOntology: string | null;
  /** The paths of the schema notes read, in folder order. */
  files: string[];
}

function load(ctx: Ctx, flags: TypedMap<{'schema-folder'?: string}>): Loaded | { error: string } {
  const { folder, error } = resolveSchemaFolder(ctx.root, flags.get('schema-folder'));
  if (error) return { error };
  const notes = readSchemaNotes(ctx.root, folder);
  const hasSchemaNotes = notes.some((n) => isSchemaNote(n, folder));
  return { set: schemaSetFromNotes(notes.map((n) => readSchemaNote(n.path, n.frontmatter))), folder, hasSchemaNotes, noOntology: hasSchemaNotes ? null : noOntologyMessage(folder, notes), files: notes.map((n) => n.path) };
}

/** `n things`, with the count styled as a number. */
const counted = (fmt: Formatter<StyleOptions>, n: number, what: string) => `${fmt.number(n.toString())} ${what}${n === 1 ? '' : 's'}`;

/** A schema note as `tg ontology` and `tg ontology files` list it: its path, then its counts. */
const schemaFileLine = (fmt: Formatter<StyleOptions>, f: SchemaFile) => `${fmt.location(f.relativePath)} (${counted(fmt, f.types.length, 'type')}, ${counted(fmt, f.edgeTypes.length, 'edge type')})`;

/** Every schema note read, in folder order, with the types and edge types the set took from it. */
// @tg: implements:: [[openspec:tg-cli#Ontology listing]]
export function schemaFiles(set: SchemaSet, paths: string[]): SchemaFile[] {
  return paths.map((relativePath) => ({
    relativePath,
    types: [...set.schemas.values()].filter((t) => t.path === relativePath).map((t) => t.type),
    edgeTypes: [...set.edgeTypes.values()].filter((e) => e.path === relativePath).map((e) => e.type),
  }));
}

/** The supertype a property of `type` comes from, or null when the type declares it itself. */
function inheritedFrom(set: SchemaSet, type: string, name: string): string | null {
  if (set.declared.get(type)?.properties.some((p) => p.name === name)) return null;
  return (set.supertypes.get(type) ?? []).find((s) => set.declared.get(s)?.properties.some((p) => p.name === name)) ?? null;
}

const show = (v: unknown): string => {
  return (typeof v === 'string' ? v : JSON.stringify(v));
};

function descriptionSuffix(fmt: Formatter<StyleOptions>, p: { description?: string | null }) {
  return p.description ? ` — ${fmt.description(p.description)}` : '';
}

function describeProperty(fmt: Formatter<StyleOptions>, p: PropertySchema): string {
  const bits = [fmt.propertyType(p.many ? `${p.kind}[]` : p.kind)];
  if (p.values) bits.push(p.values.map(show).map(fmt.propertyValue).join('|'));
  if (p.default !== null && p.default !== undefined) bits.push(`default ${fmt.propertyValue(show(p.default))}`);
  if (p.required) bits.push(fmt.propertyRequired('required'));
  return `${fmt.propertyName(p.name)} (${bits.join(', ')})`;
}

/** An attribute as a property is shown, with only the keys an attribute has (TGS 0.5 section 4.3). */
function describeAttribute(fmt: Formatter<StyleOptions>, a: PropertySchema): string {
  const bits: string[] = [fmt.propertyType(a.kind === 'list' ? 'text' : a.kind)];
  if (a.values) bits.push(a.values.map(show).map(fmt.propertyValue).join('|'));
  if (a.required) bits.push(fmt.propertyRequired('required'));
  return `${fmt.propertyName(a.name)} (${bits.join(', ')})`;
}

/**
 * How often an element occurs and whether it is a node, in words; nothing for
 * the defaults (optional, any number, a node only with an id).
 */
function elementRules(fmt: Formatter<StyleOptions>, e: ElementSchema): string[] {
  const bits: string[] = [];
  if (e.required) bits.push(e.many ? 'required' : 'exactly one');
  else if (!e.many) bits.push('at most one');
  if (e.types.length) bits.push(`type ${e.types.map(fmt.nodeTypeRef).join('+')}`);
  if (e.node === true) bits.push('node');
  if (e.node === false) bits.push('node only with an id');
  return bits;
}

/**
 * A declaration in the shape of its YAML: the tag, then its `attributes` as
 * properties are listed, then its nested `elements`, each indented under it.
 */
// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]]
const elementLines = (fmt: Formatter<StyleOptions>, list: ElementSchema[], indent: string): string[] => {
  return list.flatMap((e) => {
    const rules = elementRules(fmt, e);
    return [
      `${indent}${fmt.elementName(`<${e.tag}>`)}${rules.length ? `  (${rules.join(', ')})` : ''}${descriptionSuffix(fmt, e)}`,
      ...(e.attributes.length ? [`${indent}  ${fmt.attributeHeading('attributes:')}`, ...attributeLines(fmt, e.attributes, `${indent}    `)] : []),
      ...(e.elements.length ? [`${indent}  ${fmt.elementHeading('elements:')}`, ...elementLines(fmt, e.elements, `${indent}    `)] : []),
    ];
  });
}

// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]]
const propertyLines = (fmt: Formatter<StyleOptions>, list: PropertySchema[], from: (p: PropertySchema) => string | null = () => null) => {
  const propertyLine = (p: PropertySchema) => `${describeProperty(fmt, p)}${from(p) ? ` from ${fmt.nodeTypeRef(from(p))}` : ''}`;
  return list.some((p) => p.description) ? [`    ${fmt.propertyHeading('properties:')}`, ...list.map((p) => `      ${propertyLine(p)}${p.description ? ` — ${fmt.description(p.description)}` : ''}`)] : [`    ${fmt.propertyHeading('properties:')} ${list.map(propertyLine).join('; ')}`];
};

// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]]
const attributeLines = (fmt: Formatter<StyleOptions>, list: PropertySchema[], indent: string) => {
  return list.map((a) => `${indent}${describeAttribute(fmt, a)}${descriptionSuffix(fmt, a)}`);
};

// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]]
const sectionLines = (fmt: Formatter<StyleOptions>, list: SectionSchema[], indent: string) => {
  return list.map((h) => `${indent}${fmt.sectionPrefix('## ')}${fmt.sectionName(h.heading)}${h.required ? '  (required)' : ''}${descriptionSuffix(fmt, h)}`);
};

const nodeTypeRefs = (fmt: Formatter<StyleOptions>, from: string[] | null) => {
  return from?.map(fmt.nodeTypeRef)?.join('|') ?? fmt.nodeTypeAny('any');
};

const edgeTypes = (fmt: Formatter<StyleOptions>, from: string[] | null, to: string[] | null): string => {
  return `${nodeTypeRefs(fmt, from)} → ${nodeTypeRefs(fmt, to)}`;
};

function declaredEdgeNames(set: SchemaSet): Set<string> {
  const names = new Set(set.edgeTypes.keys());
  for (const e of set.edgeTypes.values()) if (e.inverseEdge) names.add(e.inverseEdge.name);
  for (const t of set.schemas.values()) for (const e of t.edges ?? []) names.add(e.type);
  return names;
}

function propJson(p: PropertySchema) {
  return { name: p.name, kind: p.kind, many: p.many, values: p.values, default: p.default, required: p.required, description: p.description ?? null };
}

function elementJson(e: ElementSchema): Record<string, unknown> {
  return { tag: e.tag, description: e.description, types: e.types, required: e.required, many: e.many, node: e.node, attributes: e.attributes.map(propJson), elements: e.elements.map(elementJson) };
}

function sectionJson(h: SectionSchema) {
  return { heading: h.heading, description: h.description, required: h.required };
}

/** An edge type's inverse for `--json`: its name, uri, description and visualization, or null without one. */
function inverseJson(inv: EdgeTypeSchema['inverseEdge']) {
  return inv ? { name: inv.name, uri: inv.uri, description: inv.description ?? null, visualization: inv.style } : null;
}

/** The ontology as plain data, for `--json` and the MCP tool. */
// @tg: implements:: [[openspec:tg-cli#Ontology listing]]
// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]] {reviewed: "fp:3c35e15585f8"}
export function ontologyJson(set: SchemaSet, folder: string, files: string[] = []) {
  return {
    folder,
    files: schemaFiles(set, files),
    types: [...set.schemas.values()].map((t) => ({
      type: t.type,
      note: t.path,
      aliases: t.aliases ?? [],
      template: t.template,
      description: t.description ?? null,
      abstract: t.abstract === true,
      is: t.is ?? [],
      supertypes: set.supertypes.get(t.type) ?? [],
      properties: t.properties.map((p) => ({ ...propJson(p), inheritedFrom: inheritedFrom(set, t.type, p.name) })),
      edges: t.edges?.map((e) => ({ type: e.type, targets: e.targets, many: e.many, required: e.required, description: e.description ?? null })) ?? null,
      elements: (t.elements ?? []).map(elementJson),
      sections: (t.sections ?? []).map(sectionJson),
    })),
    edgeTypes: [...set.edgeTypes.values()].map((e) => ({
      type: e.type,
      note: e.path,
      from: e.from,
      to: e.to,
      description: e.description ?? null,
      inverseEdge: inverseJson(e.inverseEdge),
      properties: e.properties.map(propJson),
    })),
    diagnostics: set.diagnostics,
  };
}

/** The ontology without what lies outside the schema folder: no template links, and links in descriptions redacted. */
// @tg: implements:: [[openspec:tg-agent-integration#Role ontology listing]]
function ontologyForRole(json: ReturnType<typeof ontologyJson>, lens: RoleLens): unknown {
  const redact = (v: unknown): unknown => {
    if (typeof v === 'string') return lens.redact(v, null);
    if (Array.isArray(v)) return v.map(redact);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redact(x)])) : v;
  };
  return redact({ ...json, types: json.types.map((t) => ({ ...t, template: null })) });
}

// @tg: implements:: [[openspec:tg-cli#Ontology listing]] {reviewed: "fp:2a7584e335f7"}
// @tg: implements:: [[openspec:document-elements#Ontology listing explains documents]] {reviewed: "fp:2a7584e335f7"}
// @tg: implements:: [[openspec:tg-cli#Colored ontology listing]] {reviewed: "fp:2a7584e335f7"}
function runList(ctx: Ctx, { set, folder, hasSchemaNotes, noOntology, files: paths }: Loaded, flags: TypedMap<{ 'schema-folder'?: string; ignore?: string[] }>): number {
  if (!hasSchemaNotes && !flags.get('ignore')?.includes(MISSING_ONTOLOGY)) {
    ctx.err(`${noOntology}\n`);
    return EXIT_ERROR;
  }
  if (ctx.role) {
    ctx.out(`${toJson(ontologyForRole(ontologyJson(set, folder, paths), ctx.role.current().lens), ctx.jsonFormat)}\n`);
    return EXIT_OK;
  }
  if (ctx.json) {
    ctx.out(`${toJson(ontologyJson(set, folder, paths), ctx.jsonFormat)}\n`);
    return EXIT_OK;
  }
  if (set.schemas.size + set.edgeTypes.size === 0) {
    ctx.out(`No types or edge types declared in ${folder}.\n`);
    return EXIT_OK;
  }
  const { fmt } = ctx;
  const out: string[] = [];
  const files = schemaFiles(set, paths);
  out.push(`Ontology from ${fmt.location(folder)}: ${counted(fmt, files.length, 'schema file')}, ${counted(fmt, set.schemas.size, 'type')}, ${counted(fmt, set.edgeTypes.size, 'edge type')}`);
  out.push('', fmt.header('Schema files'));
  for (const f of files) out.push(`  ${schemaFileLine(fmt, f)}`);
  out.push('', fmt.nodeTypeHeading('Types'));
  let documents = false;
  for (const t of set.schemas.values()) {
    const kind = [t.abstract ? 'abstract' : '', t.is?.length ? `is ${t.is.map(fmt.nodeTypeRef).join(', ')}` : ''].filter(Boolean).join(', ');
    out.push(`  ${fmt.nodeType(t.type)}  ${fmt.location(`(${t.path})`)}${kind ? `  ${kind}` : ''}`);
    if (t.description) out.push(`    ${fmt.description(t.description)}`);
    if (t.abstract) {
      const subs = subtypesOf(t.type, set);
      out.push('    ' + fmt.instructions(`Only for inheritance: write one of its subtypes as a type${subs.length ? ` (${subs.map(fmt.nodeTypeRef).join(', ')})` : ''}; a query or edge rule on ${fmt.nodeTypeRef(t.type)} matches them all.`));
    }
    if (t.aliases?.length) out.push(`    aliases: ${t.aliases.join(', ')} — accepted in a note's type:; declarations name ${t.type}`);
    if (t.properties.length) out.push(...propertyLines(fmt, t.properties, (p) => inheritedFrom(set, t.type, p.name)));
    if (t.edges) out.push(`    ${fmt.edgeHeading('edges:')} ${t.edges.length ? t.edges.map((e) => `${fmt.edgeTypeRef(e.type)} → ${nodeTypeRefs(fmt, e.targets)}`).join('; ') : 'none'}`);
    if (t.sections?.length) out.push(`    ${fmt.sectionHeading('sections:')}`, ...sectionLines(fmt, t.sections, '      '));
    if (t.elements?.length) out.push(`    ${fmt.elementHeading('elements:')}`, ...elementLines(fmt, t.elements, '      '));
    documents ||= !!(t.sections?.length || t.elements?.length);
  }
  out.push('', fmt.edgeTypeHeading('Edge types'));
  for (const e of set.edgeTypes.values()) {
    out.push(`  ${fmt.edgeType(e.type)}: ${edgeTypes(fmt, e.from, e.to)}  ${fmt.location(`(${e.path})`)}`);
    const inv = e.inverseEdge;
    if (inv) out.push(inv.name === e.type ? '    symmetric: holds in both directions' : `    inverse: ${inv.name} (${edgeTypes(fmt, e.to, e.from)}), the same edge written from the other end${inv.uri ? `, uri ${inv.uri}` : ''}${inv.description ? ` — ${inv.description}` : ''}`);
    if (e.description) out.push(`    ${fmt.description(e.description)}`);
    if (e.properties.length) out.push(...propertyLines(fmt, e.properties));
  }
  out.push(
    '',
    fmt.instructions(
      `Write edges as \`- type:: [[target]] {property: value}\` in a doc section, or \`// ${TG} type:: [[target]]\` above code. A leading - on the type marks disagreement.`
    ),
  );
  if (documents)
    out.push(
      fmt.instructions(
        'Write an element as a tag on its own line, with blank lines around its content, inside a section of its type: `<tag id="name" attr="value">` ... `</tag>`. A nested element goes inside the element that lists it under `elements:`. Any element may have an `id`, which makes it a node addressable as `[[file#^name]]`, and a typed edge line inside it starts at the element.'
      ),
    );
  ctx.out(`${out.join('\n')}\n`);
  return EXIT_OK;
}

/**
 * `tg ontology files`: each schema note on its own line with its counts. `--plain` prints the bare paths, a format
 * scripts may rely on that must never change; `--json` an array of the notes with the names they declare.
 */
// @tg: implements:: [[openspec:tg-cli#Ontology schema files]]
// @tg: implements:: [[openspec:tg-cli#Plain output]]
function runFiles(ctx: Ctx, { set, folder, files: paths }: Loaded, flags: TypedMap<{ 'schema-folder'?: string; plain?: boolean }>): number {
  const files = schemaFiles(set, paths);
  if (flags.get('plain') && ctx.json) {
    ctx.err('--plain and --json cannot be used together\n');
    return EXIT_ERROR;
  }
  if (flags.get('plain')) ctx.out(files.map((f) => `${f.relativePath}\n`).join(''));
  else if (ctx.json) ctx.out(`${toJson(files, ctx.jsonFormat)}\n`);
  else if (!files.length) ctx.out(`No schema notes in ${folder}. Run tg init to install the code ontology, or add schema notes to ${folder}.\n`);
  else ctx.out(files.map((f) => `${schemaFileLine(ctx.fmt, f)}\n`).join(''));
  return EXIT_OK;
}

const filesCommand = command({
  name: 'files',
  summary: 'List the schema notes of the ontology, each with how many types and edge types it declares',
  flags: { json: jsonFlag('pretty'), 'schema-folder': SCHEMA_FOLDER_FLAG, plain: PLAIN_FLAG },
  exitCodes: {
    [EXIT_OK]: 'schema files listed',
    [EXIT_ERROR]: 'usage error or the schema folder cannot be loaded',
  },
  run: withOntology(runFiles),
});

/**
 * `tg ontology types` and `tg ontology edgeTypes`: one declared name per line. `--plain` prints the same names in a
 * format that never changes; `--json` the matching part of `tg ontology --json`.
 */
// @tg: implements:: [[openspec:tg-cli#Ontology type and edge type names]]
// @tg: implements:: [[openspec:tg-cli#Plain output]]
function runNames(part: 'types' | 'edgeTypes') {
  return (ctx: Ctx, { set, folder }: Loaded, flags: TypedMap<{ 'schema-folder'?: string; plain?: boolean }>): number => {
    if (flags.get('plain') && ctx.json) {
      ctx.err('--plain and --json cannot be used together\n');
      return EXIT_ERROR;
    }
    const names = part === 'types' ? [...set.schemas.keys()] : [...set.edgeTypes.keys()];
    if (flags.get('plain')) ctx.out(names.map((n) => `${n}\n`).join(''));
    else if (ctx.json) ctx.out(`${toJson(ontologyJson(set, folder)[part], ctx.jsonFormat)}\n`);
    else if (!names.length) ctx.out(`No ${part === 'types' ? 'types' : 'edge types'} declared in ${folder}.\n`);
    else ctx.out(names.map((n) => `${part === 'types' ? ctx.fmt.nodeType(n) : ctx.fmt.edgeType(n)}\n`).join(''));
    return EXIT_OK;
  };
}

const typesCommand = command({
  name: 'types',
    summary: 'List the names of the types the ontology declares',
  flags: { json: jsonFlag('pretty'), 'schema-folder': SCHEMA_FOLDER_FLAG, plain: PLAIN_FLAG },
  exitCodes: {
    [EXIT_OK]: 'type names listed',
    [EXIT_ERROR]: 'usage error or the schema folder cannot be loaded',
  },
  run: withOntology(runNames('types')),
});

const edgeTypesCommand = command({
  name: 'edgeTypes',
  aliases: ['edgetypes'],
  summary: 'List the names of the edge types the ontology declares',
  flags: { json: jsonFlag('pretty'), 'schema-folder': SCHEMA_FOLDER_FLAG, plain: PLAIN_FLAG },
  exitCodes: {
    [EXIT_OK]: 'edge type names listed',
    [EXIT_ERROR]: 'usage error or the schema folder cannot be loaded',
  },
  run: withOntology(runNames('edgeTypes')),
});

export interface OntologyFinding {
  kind: 'abstract-type' | 'unknown-type' | 'unknown-edge' | 'inverse-mismatch' | 'wrong-source' | 'wrong-target' | 'undeclared-property' | 'value-not-allowed' | 'missing-element' | 'too-many-elements' | 'missing-attribute' | 'attribute-value-not-allowed' | 'unclosed-element' | 'missing-section';
  file: string;
  line: number;
  edge: string;
  message: string;
  /** `message` as styled pieces, for colored output; left out of `--json`. */
  messageParts?: StyledPart[];
}

/** A finding of `tg ontology check`: an ontology finding, or, with no line, the missing ontology on the schema folder or a role on the config. */
type CheckFinding = Omit<OntologyFinding, 'kind' | 'line'> & { kind: OntologyFinding['kind'] | RoleFindingKind | typeof MISSING_ONTOLOGY; line: number | null };

class OntologyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OntologyError';
  }
}

/** Ontology types of a node as written: its labels without the generic `Section` and the supertypes the hierarchy adds. */
const writtenTypesOf = (graph: Graph, n: GraphNode | undefined): string[] => (n ? graph.writtenLabels(n.id).filter((l) => !GENERIC_LABELS.has(l)) : []);

function where(graph: Graph, sourceId: string, line: number): { file: string; line: number } {
  const n = graph.node(sourceId);
  const file = String(n?.props.file ?? n?.props.path ?? sourceId);
  return { file, line };
}

/** A note outside the docs folder: its id is its file. */
const isNote = (n: GraphNode) => !n.stub && n.props.path === n.id && /\.(md|adoc)$/i.test(n.id);

/** Typed edges in docs, notes and code that the ontology does not allow. */
// @tg: implements:: [[openspec:tg-cli#Ontology check]]
// @tg: implements:: [[openspec:schema-notes#Abstract types]]
// @tg: implements:: [[openspec:schema-notes#Unknown type names]]
export function checkOntology(graph: Graph, set: SchemaSet): OntologyFinding[] {
  if (set.schemas.size + set.edgeTypes.size === 0) return [];
  const declared = declaredEdgeNames(set);
  const sem = edgeSemantics(set);
  const out: OntologyFinding[] = [];
  // A doc typed with an abstract type: reported once per file and type, at the first node that has it.
  const seen = new Set<string>();
  // A type name in a declaration that no schema declares (TGS 0.8), at the schema note.
  for (const d of set.diagnostics) if (d.code === 'unknown-type') out.push({ kind: 'unknown-type', file: d.path ?? '', line: 1, edge: '', message: d.message, ...(d.messageParts ? { messageParts: d.messageParts } : {}) });
  for (const n of graph.nodes()) {
    for (const t of writtenTypesOf(graph, n)) {
      // A doc typed with a type the ontology does not declare: reported once per file and type, like an abstract one.
      // Code, spec and element nodes get labels from tg or from declarations, which are checked above.
      if (set.declared.size > 0 && !isKnownType(t, set) && (graph.writtenLabels(n.id).includes('Section') || isNote(n))) {
        const at = where(graph, n.id, Number(n.props.startLine ?? n.props.line ?? 1));
        if (seen.has(`${at.file}\0${t}`)) continue;
        seen.add(`${at.file}\0${t}`);
        const hint = suggestEdgeName(t, set.declared.keys());
        const m = st`type '${st.type(t)}' is not in the ontology${hint ? st`; did you mean '${st.type(hint)}'?` : ''}`;
        out.push({ kind: 'unknown-type', ...at, edge: '', ...styledMessage(m) });
        continue;
      }
      if (!set.schemas.get(t)?.abstract) continue;
      const at = where(graph, n.id, Number(n.props.startLine ?? n.props.line ?? 1));
      if (seen.has(`${at.file}\0${t}`)) continue;
      seen.add(`${at.file}\0${t}`);
      const subs = subtypesOf(t, set);
      const m = st`type '${st.type(t)}' is abstract; use one of its subtypes${subs.length ? st` (${st.join(subs.map(st.type))})` : ''}`;
      out.push({ kind: 'abstract-type', ...at, edge: '', ...styledMessage(m) });
    }
  }
  for (const e of graph.edges()) {
    if (STRUCTURAL.has(e.type)) continue;
    // Edges of a note count lines from 0, those of docs sections and code from 1.
    const source = graph.node(e.source);
    const at = where(graph, e.source, source && isNote(source) ? e.line + 1 : e.line);
    const push = (kind: OntologyFinding['kind'], m: StyledText) => out.push({ kind, ...at, edge: e.type, ...styledMessage(m) });
    const types = (names: string[], separator?: string) => st.join(names.map(st.type), separator);
    if (!declared.has(e.type)) {
      const hint = suggestEdgeName(e.type, declared);
      push('unknown-edge', st`edge type '${st.edge(e.type)}' is not in the ontology${hint ? st`; did you mean '${st.edge(hint)}'?` : ''}`);
      continue;
    }
    // An inverse name is the declared edge type read from its target: its ends swap.
    const canonical = canonicalType(e.type, sem);
    const et = set.edgeTypes.get(canonical.type);
    if (!et) continue;
    // A node of a subtype is a node of each of its supertypes, so `from: LegalEntity` accepts a Person.
    const [starts, ends] = canonical.reversed ? [et.to, et.from] : [et.from, et.to];
    const from = writtenTypesOf(graph, graph.node(e.source));
    // A session anchor not cached here ends at a `SessionRef` placeholder, which stands for the Session or Episode it names.
    const writtenTo = writtenTypesOf(graph, graph.node(e.target));
    const to = writtenTo.includes('SessionRef') ? [/#e\d+|#t\d+/.test(e.target) ? 'Episode' : 'Session'] : writtenTo;
    if (starts && from.length && !withSupertypes(from, set).some((t) => starts.includes(t))) push('wrong-source', st`'${st.edge(e.type)}' starts at ${types(starts, ' or ')}, not ${types(from)}`);
    if (ends && to.length && !withSupertypes(to, set).some((t) => ends.includes(t))) push('wrong-target', st`'${st.edge(e.type)}' ends at ${types(ends, ' or ')}, not ${types(to)}`);
    const props = new Map(et.properties.map((p) => [p.name, p]));
    for (const [k, v] of Object.entries(e.props)) {
      if (BUILTIN_PROPS.has(k)) continue;
      // The AsciiDoc reader records the section an edge is written in; nobody wrote that property.
      if (k === 'section' && source && isNote(source) && /\.adoc$/i.test(source.id)) continue;
      const p = props.get(k);
      if (!p) {
        push('undeclared-property', st`'${st.edge(e.type)}' declares no property '${st.prop(k)}'${props.size ? st` (declared: ${st.join([...props.keys()].map(st.prop))})` : ''}`);
        continue;
      }
      if (p.values && !(Array.isArray(v) ? v : [v]).every((x) => p.values!.some((a) => String(a) === String(x)))) push('value-not-allowed', st`'${st.edge(e.type)}' property '${st.prop(k)}' is ${st.propValue(show(v))}; allowed: ${st.join(p.values.map((x) => st.propValue(show(x))))}`);
    }
  }
  // Both ends of one edge written, and disagreeing.
  if (!isPlain(sem)) for (const d of canonicalView(graph, set).diagnostics) out.push({ kind: 'inverse-mismatch', ...where(graph, d.path ?? '', d.line), edge: '', message: d.message, ...(d.messageParts ? { messageParts: d.messageParts } : {}) });
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.message.localeCompare(b.message));
}

// @tg: implements:: [[openspec:tg-cli#Ontology check]] {reviewed: "fp:b468defc9656"}
// @tg: implements:: [[openspec:document-elements#Document shape validation]] {reviewed: "fp:b468defc9656"}
function runCheck(ctx: Ctx, { set, folder, hasSchemaNotes, noOntology }: Loaded, flags: TypedMap<{ 'schema-folder'?: string; only?: string[]; ignore?: string[] }>): number {
  const filter = codeFilter(flags.get('only'), flags.get('ignore'));
  let project: Project;
  try {
    project = new Project(ctx.root, { schemaFolder: folder });
  } catch (e) {
    if (e instanceof NoLatDir) {
      ctx.err(`${e.message}\n`);
      return EXIT_ERROR;
    }
    throw e;
  }
  const graph = buildLatGraph(project.index(), { code: { mode: 'annotated', files: project.codeSources() }, specs: project.specIndex(), schemas: set, notes: project.noteInputs(), parseYaml }).graph;
  const documents = checkDocuments(project.index(), project.specIndex(), set).map((d): OntologyFinding => ({ kind: d.kind, file: d.file, line: d.line, edge: '', message: d.message, ...(d.messageParts ? { messageParts: d.messageParts } : {}) }));
  const { fmt } = ctx;
  const missing: CheckFinding[] = hasSchemaNotes ? [] : [{ kind: MISSING_ONTOLOGY, file: folder.replace(/\/$/, '') || '.', line: null, edge: '', message: noOntology ?? '' }];
  const roles = roleFindings(project, set).map((f): CheckFinding => ({ kind: f.kind, file: CONFIG_FILE, line: null, edge: '', message: f.message }));
  // The missing ontology comes first, then the roles; the rest by file, line and message.
  const findings = [
    ...missing,
    ...roles,
    ...[...checkOntology(graph, set), ...documents].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.message.localeCompare(b.message)),
  ].filter((f) => filter.keeps(f.kind));
  // Hidden by --only alone, a missing ontology still gets a word on stderr; --ignore missing-ontology silences it.
  if (!hasSchemaNotes && filter.only && !filter.only.has(MISSING_ONTOLOGY) && !filter.ignore.has(MISSING_ONTOLOGY)) {
    const only = [...filter.only, MISSING_ONTOLOGY].join(',');
    ctx.err(`${fmt.warning('warning')} ${noOntology} --only hides the ${MISSING_ONTOLOGY} finding: report it with --only ${only}, or pass --ignore ${MISSING_ONTOLOGY} to skip it without this warning.\n`);
  }
  if (ctx.json) {
    ctx.out(`${toJson({ folder, findings }, ctx.jsonFormat)}\n`);
  } else if (findings.length) {
    // Edge, type and property names and values get the styles of the `tg ontology` listing.
    for (const f of findings) ctx.out(`- ${formatFinding(fmt, f.file, f.line, f.message, f.messageParts)}\n`);
    const hint = set.schemas.size + set.edgeTypes.size ? ` ${fmt.instructions('Run tg ontology to see the declared types and edges.')}` : '';
    ctx.out(`\n${fmt.error(`${findings.length} finding${findings.length === 1 ? '' : 's'}.`)}${hint}\n`);
  } else if (set.schemas.size + set.edgeTypes.size === 0) {
    ctx.out(`No types or edge types declared in ${folder}; nothing to check.\n`);
  } else {
    ctx.out(`${fmt.success(`All typed edges agree with the ontology in ${folder}.`)}\n`);
  }
  return findings.length ? EXIT_FINDINGS : EXIT_OK;
}

// "Ontology" and "schema" mean the same thing here, so `tg schema` is an alias of `tg ontology`.
// @tg: implements:: [[openspec:tg-cli#Schema is an alias of ontology]] {since: "2026-12-11", reviewed: "fp:d7a4680245ca"}
// @lat: [[cli#Code ontology#Ontology command#Schema is ontology]]
export const ontology = command({
  name: 'ontology',
  aliases: ['schema'],
  summary: 'List or check the project ontology, or exchange it with RDF tools as SHACL or OWL',
  group: ONTOLOGY_GROUP,
  subCommands: {
    '': command({
      name: '',
      summary: 'List the types and edge types of the project ontology, with their properties and allowed ends',
      description: st`The ontology is declared in the frontmatter of the schema notes: the Markdown files directly in ${st.loc('Types/')} or the configured schema folder.`,
      flags: { json: jsonFlag('pretty'), 'schema-folder': SCHEMA_FOLDER_FLAG, ignore: IGNORE_MISSING_ONTOLOGY_FLAG },
      exitCodes: {
        [EXIT_OK]: 'ontology listed',
        [EXIT_ERROR]: 'usage error, the schema folder cannot be loaded or no ontology declared',
      },
      supportsRole: true,
      run(ctx, args, flags) {
        // Words that name no sub-command end up here.
        if (args.length) {
          ctx.err(`usage: ${usageText(ontology)}\n`);
          return EXIT_ERROR;
        }
        return withOntology(runList)(ctx, args, flags);
      },
    }),
    check: command({
      name: 'check',
      summary: 'Check the types, typed edges, and required sections and elements of docs, the typed edges in code, and the roles of the config against the ontology',
      description: st`Links and comments that lead nowhere are found by ${st.cmd('tg check')}, and the properties of vault notes are checked by ${st.cmd('tg validate')}.`,
      seeAlso: [{ type: 'command', target: ['check'] }, { type: 'command', target: ['validate'] }, { type: 'topic', target: ['diagnostics'] }],
      flags: { json: jsonFlag('pretty'), 'schema-folder': SCHEMA_FOLDER_FLAG, only: ONLY_FLAG, ignore: IGNORE_FLAG },
      exitCodes: {
        [EXIT_OK]: 'docs, code and roles agree with the ontology',
        [EXIT_FINDINGS]: 'something the ontology does not allow, or requires and is missing, a broken or empty role, or no ontology declared',
        [EXIT_ERROR]: 'usage error, no docs folder, or the schema folder cannot be loaded',
      },
      run: withOntology(runCheck),
    }),
    files: filesCommand,
    types: typesCommand,
    edgeTypes: edgeTypesCommand,
    export: exportCommand,
    import: importCommand,
    cypher: command({
      name: 'cypher',
      summary: 'Run a read-only openCypher query over the ontology as a graph (tgs:SchemaType, tgs:SchemaEdgeType, tgs:SchemaProperty, ...)',
      args: [{ name: 'query', kind: 'string', required: true, variadic: true, description: 'read-only openCypher query (words are joined)' }],
      flags: { json: jsonFlag('minify'), 'schema-folder': SCHEMA_FOLDER_FLAG, ignore: IGNORE_MISSING_ONTOLOGY_FLAG },
      exitCodes: {
        [EXIT_OK]: 'query ran',
        [EXIT_ERROR]: 'usage error, query syntax error or a query the engine cannot run',
      },
      supportsRole: true,
      run(ctx, args, flags) {
        const query = args.join(' ').trim();
        if (!query) {
          ctx.err(`usage: ${usageText(ontology.subCommands!.cypher!, ['ontology', 'cypher'])}\n`);
          return EXIT_ERROR;
        }
        return withOntology(runCypher(query))(ctx, args, flags);
      },
    }),
  },
  noProject: true,
});

/** Query the schema graph of the ontology; its edge names have no inverses, so no edge semantics apply. */
// @tg: implements:: [[openspec:schema-graph#Querying the ontology from the CLI]]
function runCypher(query: string): (ctx: Ctx, loaded: Loaded, flags: TypedMap<{ 'schema-folder'?: string; ignore?: string[] }>) => number {
  return (ctx, { set, hasSchemaNotes, noOntology }, flags) => {
    // As `tg cypher` does: without schema notes there is no ontology to ask, unless the finding is ignored.
    if (!hasSchemaNotes && !flags.get('ignore')?.includes(MISSING_ONTOLOGY)) {
      ctx.err(`${noOntology}\n`);
      return EXIT_ERROR;
    }
    return runQuery(ctx, ctx.role ? schemaGraphForRole(ctx.role.current().lens, set) : schemaGraph(set), query, undefined);
  };
}

/** Load the ontology from the schema folder the options name, then run `task` on it with the options. */
function withOntology<F extends TypedMap<{'schema-folder'?: string}>>(task: (ctx: Ctx, loaded: Loaded, flags: F) => number): (ctx: Ctx, args: string[], flags: F) => number {
  return (ctx, _args, flags) => {
    const loaded = load(ctx, flags);
    if ('error' in loaded) {
      ctx.err(`${loaded.error}\n`);
      return EXIT_ERROR;
    }
    return task(ctx, loaded, flags);
  };
}

register(ontology);
