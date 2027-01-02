import { isEdgeTypeName, markdownTarget, type Diagnostic } from '../edges/parse.js';
import { titleOf, type Graph, type GraphNode } from '../graph/graph.js';
import { canonicalView, edgeSemantics, edgesFrom, isPlain, loneEnds, writtenAt } from './inverse.js';
import { toYaml } from './frontmatter.js';
import { ID_KINDS, type IdKind, type IdRule } from './ids.js';
import { quoteName } from '../cypher/lexer.js';
import { plain as plainText, st, styledMessage, type StyledText } from '../styling.js';

export type PropertyKind = 'text' | 'number' | 'boolean' | 'date' | 'datetime' | 'link' | 'list';
// @tg: implements:: [[openspec:schema-notes#Property declarations]]
export const PROPERTY_KINDS: readonly PropertyKind[] = ['text', 'number', 'boolean', 'date', 'datetime', 'link', 'list'];

export interface PropertySchema {
  name: string;
  kind: PropertyKind;
  default: unknown;
  required: boolean;
  /** The value is a list; always true for kind `list`. */
  many: boolean;
  /** Allowed values (enum); null means any. */
  values: unknown[] | null;
  /** IRI or CURIE as written; null means base IRI plus name. */
  uri: string | null;
  /** What the property means, for people and agents (TGS 0.4). */
  description?: string | null;
}

/** One allowed outgoing edge type of a node type. */
export interface EdgeRule {
  type: string;
  /** Allowed target types; null means any target. */
  targets: string[] | null;
  many: boolean;
  required: boolean;
  description?: string | null;
}

/**
 * A block-level XML element a document of a type may contain (TGS 0.4): what
 * the tag means, its attributes, nested elements, and whether it becomes a
 * graph node.
 */
export interface ElementSchema {
  /** Tag name as declared; matched case-insensitively. */
  tag: string;
  description: string | null;
  /** Labels an element node gets besides `Element`. */
  types: string[];
  /** At least one is required in each document (or parent element). */
  required: boolean;
  /** More than one is allowed. */
  many: boolean;
  /** `true` makes every occurrence a node, `false` only those with an `id`; null means a node when `types` is non-empty or it has an `id`. */
  node: boolean | null;
  /** Attribute declarations, in the form of `properties`. */
  attributes: PropertySchema[];
  /** Elements allowed inside this one. */
  elements: ElementSchema[];
}

/** A heading a document of a type has (TGS 0.4). */
export interface SectionSchema {
  heading: string;
  description: string | null;
  required: boolean;
}

export interface TypeSchema {
  type: string;
  /** Path of the schema note. */
  path: string;
  properties: PropertySchema[];
  /** Allowed outgoing edges; null means unrestricted. */
  edges: EdgeRule[] | null;
  /** Raw `visualization` block (alias `style`), interpreted by the visualization config. */
  style: Record<string, unknown> | null;
  uri: string | null;
  /** Template link as written (`[[...]]`, markdown link or path). */
  template: string | null;
  /** Declared under `schema:` (or implied by the note title), so the note body is the template. */
  bodyIsTemplate: boolean;
  /** Identifiers generated for new notes of this type. */
  ids: IdRule[];
  /** What the type means, for people and agents (TGS 0.4). */
  description?: string | null;
  /** Block-level XML elements a document of this type may contain (TGS 0.4). */
  elements?: ElementSchema[];
  /** Headings a document of this type has (TGS 0.4). */
  sections?: SectionSchema[];
  /** Direct supertypes as declared in `is` (TGS 0.7); absent when none. */
  is?: string[];
  /** Declared `abstract: true` (TGS 0.7): a type only to inherit from and to name in queries and rules, never written as a note's `type`. Concrete types can be supertypes too. */
  abstract?: boolean;
  /** Path of the schema note that declares the template, when the type inherits it (TGS 0.7): its `template` link resolves from there, and with `bodyIsTemplate` its body is the template. */
  templateNote?: string;
  /** Other names notes may use for this type in `type:` (TGS 0.8); absent when none are declared. Not inherited. */
  aliases?: string[];
}

export interface EdgeTypeSchema {
  type: string;
  path: string;
  /** Allowed source types; null means any. */
  from: string[] | null;
  /** Allowed target types; null means any. */
  to: string[] | null;
  properties: PropertySchema[];
  uri: string | null;
  style: Record<string, unknown> | null;
  description?: string | null;
  /**
   * The reverse direction (TGS 0.7): an edge written `B -name-> A` is this edge from A to B. Its
   * `name` equals `type` for a symmetric edge type. Absent when the edge type has none.
   */
  inverseEdge?: InverseEdgeSchema;
}

/** The inverse direction of an edge type, as a declaration of its own: name, identifier, display hints and meaning. */
export interface InverseEdgeSchema {
  /** The inverse name; the edge type's own name for a symmetric edge type. */
  name: string;
  /** IRI or CURIE as written; null means base IRI plus the inverse name. */
  uri: string | null;
  /** Raw `visualization` block (alias `style`) for edges written with the inverse name. */
  style: Record<string, unknown> | null;
  description?: string;
}

/** Everything one schema note declares. */
export interface SchemaNote {
  path: string;
  types: TypeSchema[];
  edgeTypes: EdgeTypeSchema[];
  prefixes: Record<string, string>;
  diagnostics: Diagnostic[];
}

export interface SchemaSet {
  /** Effective types: each with what it inherits from its supertypes (TGS 0.7). */
  schemas: Map<string, TypeSchema>;
  /** Types exactly as declared, without inherited parts; what SHACL export and `tg ontology` show as a type's own. */
  declared: Map<string, TypeSchema>;
  /** Type name -> every supertype, nearest first, for types that declare `is`. */
  supertypes: Map<string, string[]>;
  /** Alias -> primary type name, for every alias that survived conflict resolution (TGS 0.8). */
  aliases: Map<string, string>;
  edgeTypes: Map<string, EdgeTypeSchema>;
  /** Built-in prefixes plus those declared in schema notes. */
  prefixes: Record<string, string>;
  diagnostics: Diagnostic[];
}

export const DEFAULT_SCHEMA_FOLDER = 'Types/';
/** The Typed Graph Schema version this reader implements. */
// @tg: implements:: [[openspec:tgs-spec#Versioning]]
// @tg: implements:: [[openspec:tgs-spec#AsciiDoc notes in TGS 0.3]] {confidence: partial}
// @tg: implements:: [[openspec:tgs-spec#TGS 0.6 published]]
// @tg: implements:: [[openspec:tgs-spec#TGS 0.7 published]]
// @tg: implements:: [[openspec:tgs-spec#TGS 0.8 draft]]
export const TGS_VERSION = '0.8';
// @tg: implements:: [[openspec:tgs-spec#Namespace IRI]]
export const TGS_NAMESPACE = 'https://typedgraph.org/ns/tgs#';
/** Namespaces the `tgs:` terms had before TGS 0.6; SHACL import reads them as {@link TGS_NAMESPACE}. */
export const TGS_FORMER_NAMESPACES: readonly string[] = ['https://volland.github.io/obsigraph/ns/tgs#'];
export const DEFAULT_BASE_IRI = 'urn:tgs:';
// @tg: implements:: [[openspec:schema-notes#Identifiers]] {reviewed: "fp:365f7d327952"}
export const BUILTIN_PREFIXES: Readonly<Record<string, string>> = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  sh: 'http://www.w3.org/ns/shacl#',
  owl: 'http://www.w3.org/2002/07/owl#',
  schema: 'https://schema.org/',
  foaf: 'http://xmlns.com/foaf/0.1/',
  tgs: TGS_NAMESPACE,
};
const IRI_SCHEMES = new Set(['http', 'https', 'urn', 'mailto', 'tag', 'did', 'file']);

const TYPE_KEYS = new Set(['properties', 'edges', 'visualization', 'style', 'uri', 'template', 'id', 'description', 'elements', 'sections', 'is', 'abstract', 'aliases']);
const EDGE_TYPE_KEYS = new Set(['from', 'to', 'properties', 'uri', 'visualization', 'style', 'description', 'inverseEdge']);
const ELEMENT_KEYS = new Set(['description', 'type', 'required', 'many', 'node', 'attributes', 'elements']);

// @tg: implements:: [[openspec:tgs-spec#Host independence]]
export function normalizeFolder(folder: string): string {
  const f = folder.trim().replace(/^\/+/, '');
  return f === '' ? '' : f.endsWith('/') ? f : `${f}/`;
}

/** A schema folder as a project config writes it: forward slashes, no leading `./`, no trailing slash (`Types`). */
export function configFolder(folder: string): string {
  return folder.trim().replaceAll('\\', '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '');
}

/** Why a schema folder from a flag or a project config cannot be used, or null when it can: a folder below the project root. */
export function schemaFolderProblem(value: unknown): string | null {
  if (typeof value !== 'string') return 'must be a folder path';
  const v = configFolder(value);
  if (!v || v === '.') return 'must name a folder below the project root';
  if (v.startsWith('/') || /^[A-Za-z]:/.test(v)) return 'must be relative to the project root';
  if (v.split('/').some((p) => p === '..')) return 'must stay inside the project';
  return null;
}

/** True when `path` is a markdown note directly inside the schema folder. */
// @tg: implements:: [[openspec:schema-notes#Schema notes are discovered by location]]
export function isSchemaPath(path: string, folder: string): boolean {
  const f = normalizeFolder(folder);
  if (!f || !path.startsWith(f) || !path.endsWith('.md')) return false;
  return !path.slice(f.length).includes('/');
}

/** Report a declaration problem; the code defaults to `invalid-declaration`. */
type Diag = (message: StyledText, code?: string) => void;

/**
 * Read every declaration in a schema note: the type named by the title
 * (`schema:`), types under `schemas:`, edge types under `edgeTypes:` and
 * prefixes. A note with none of these keys declares an empty title type.
 */
// @lat: [[graph-model#Schema notes]]
// @tg: implements:: [[openspec:schema-notes#Schema notes are discovered by location]] {reviewed: "fp:3e5082b85ca6"}
// @tg: implements:: [[openspec:tgs-spec#Versioning]] {reviewed: "fp:3e5082b85ca6"}
export function readSchemaNote(path: string, frontmatter: Record<string, unknown> | null | undefined): SchemaNote {
  const fm = frontmatter ?? {};
  const out: SchemaNote = { path, types: [], edgeTypes: [], prefixes: {}, diagnostics: [] };
  const diag: Diag = (message, code = 'invalid-declaration') => out.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(message), code });

  let strict = false;
  if (fm.tgs !== undefined) {
    const v = typeof fm.tgs === 'number' && Number.isInteger(fm.tgs) ? `${fm.tgs}.0` : String(fm.tgs);
    const m = /^(\d+)\.(\d+)$/.exec(v);
    if (!m) diag(st`\`tgs\` must be a version such as "${st.propValue(TGS_VERSION)}"`);
    else if (Number(m[1]) !== 0) {
      diag(st`TGS version ${st.propValue(v)} is not supported (this reader implements ${st.propValue(TGS_VERSION)}); schema ignored`, 'unsupported-version');
      return out;
    } else if (Number(m[2]) > 2) strict = true;
  }

  const has = (k: string) => fm[k] !== undefined;
  if (has('schema') || !(has('schemas') || has('edgeTypes') || has('prefixes'))) {
    const raw = fm.schema;
    if (raw !== undefined && raw !== null && !isRecord(raw)) diag('`schema` must be a mapping');
    const title = titleOf(path);
    const problem = typeNameProblem(title);
    if (problem) diag(st`Type '${st.type(title)}': ${problem}`, 'invalid-name');
    out.types.push(readTypeBlock(title, path, isRecord(raw) ? raw : {}, true, diag, strict));
  }
  if (has('schemas')) {
    if (!isRecord(fm.schemas)) diag('`schemas` must be a mapping from type name to schema');
    else
      for (const [name, raw] of Object.entries(fm.schemas)) {
        const d: Diag = (m, c) => diag(st`Type '${st.type(name)}': ${m}`, c);
        // Still read, like an edge type name edge lines cannot carry.
        const problem = typeNameProblem(name);
        if (problem) d(problem, 'invalid-name');
        if (raw !== null && !isRecord(raw)) d('schema must be a mapping');
        out.types.push(readTypeBlock(name, path, isRecord(raw) ? raw : {}, false, d, strict));
      }
  }
  if (has('edgeTypes')) {
    if (!isRecord(fm.edgeTypes)) diag('`edgeTypes` must be a mapping from edge type name to declaration');
    else
      for (const [name, raw] of Object.entries(fm.edgeTypes)) {
        const d: Diag = (m, c) => diag(st`Edge type '${st.edge(name)}': ${m}`, c);
        // Edge lines cannot carry the name, but edge notes and frontmatter edges can, so the declaration is still read.
        if (!isEdgeTypeName(name) && !isReservedName(name)) d(nameRule(name), 'invalid-name');
        if (raw !== null && !isRecord(raw)) d('declaration must be a mapping');
        out.edgeTypes.push(readEdgeTypeBlock(name, path, isRecord(raw) ? raw : {}, d, strict));
      }
  }
  if (has('prefixes')) {
    if (!isRecord(fm.prefixes)) diag('`prefixes` must be a mapping from prefix to IRI');
    else
      for (const [p, iri] of Object.entries(fm.prefixes)) {
        if (typeof iri === 'string' && iri) out.prefixes[p] = iri;
        else diag(`Prefix '${p}' must map to an IRI`);
      }
  }
  return out;
}

/**
 * Read the schema of the type named by a note's title. Kept for callers
 * that only care about the single-type form; see {@link readSchemaNote}.
 */
export function readSchema(path: string, frontmatter: Record<string, unknown> | null | undefined): { schema: TypeSchema; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const raw = frontmatter?.schema;
  const diag: Diag = (message, code = 'invalid-declaration') => diagnostics.push({ path, line: 0, column: 0, ...styledMessage(message), code });
  if (raw !== undefined && raw !== null && !isRecord(raw)) diag('`schema` must be a mapping');
  const schema = readTypeBlock(titleOf(path), path, isRecord(raw) ? raw : {}, true, diag, false);
  return { schema, diagnostics };
}

// @tg: implements:: [[openspec:document-elements#Descriptions]]
function readTypeBlock(type: string, path: string, decl: Record<string, unknown>, bodyIsTemplate: boolean, diag: Diag, strict: boolean): TypeSchema {
  if (strict) for (const k of Object.keys(decl)) if (!TYPE_KEYS.has(k)) diag(st`Unknown key '${st.prop(k)}' (newer TGS version?)`, 'unknown-key');
  // `visualization` is the documented key; `style` is accepted as an alias.
  const vis = decl.visualization ?? decl.style;
  if (vis !== undefined && !isRecord(vis)) diag('`visualization` must be a mapping');
  const properties = readProperties(decl.properties, diag);
  const ids = readIds(decl.id, diag);
  const elements = readElements(decl.elements, diag, strict);
  const sections = readSections(decl.sections, diag);
  const aliases = readAliases(type, decl.aliases, diag);
  // An id property that is not declared is a plain text property.
  for (const r of ids) if (!properties.some((p) => p.name === r.property)) properties.push({ name: r.property, kind: 'text', default: null, required: false, many: false, values: null, uri: null });
  const is = (readNames(decl.is, '`is`', diag) ?? []).map((n) => n.trim()).filter(Boolean);
  if (is.includes(type)) diag(`\`is\` names the type itself`, 'inheritance-cycle');
  if (decl.abstract !== undefined && typeof decl.abstract !== 'boolean') diag('`abstract` must be true or false');
  return {
    type,
    path,
    properties,
    ids,
    edges: readEdges(decl.edges, diag),
    style: isRecord(vis) ? vis : null,
    uri: readString(decl.uri, '`uri`', diag),
    template: readString(decl.template, '`template`', diag),
    bodyIsTemplate,
    ...described(readString(decl.description, '`description`', diag)),
    ...(elements.length ? { elements } : {}),
    ...(sections.length ? { sections } : {}),
    ...(is.length ? { is: [...new Set(is.filter((n) => n !== type))] } : {}),
    ...(decl.abstract === true ? { abstract: true } : {}),
    ...(aliases.length ? { aliases } : {}),
  };
}

/** Read `aliases`: one name or a list of names, other than the type's own; repeats are dropped. */
// @tg: implements:: [[openspec:schema-notes#Type aliases]]
function readAliases(type: string, raw: unknown, diag: Diag): string[] {
  const names = readNames(raw, '`aliases`', diag) ?? [];
  const out: string[] = [];
  for (const n of names.map((x) => x.trim())) {
    if (!n) diag('`aliases` must not contain an empty name');
    else if (n === type) diag(st`Alias '${st.type(n)}' is the type's own name; ignored`);
    else if (!out.includes(n)) out.push(n);
  }
  return out;
}

/** `{description}` when there is one, else nothing, so undescribed declarations read exactly as before TGS 0.4. */
function described(description: string | null): { description?: string } {
  return description ? { description } : {};
}

/**
 * Read `elements`: a mapping from tag name to declaration, or a list of tag
 * names. A declaration may be null (a tag with no rules) or a description string.
 */
// @tg: implements:: [[openspec:document-elements#Element declarations]]
function readElements(raw: unknown, diag: Diag, strict: boolean): ElementSchema[] {
  if (raw === undefined || raw === null) return [];
  const out: ElementSchema[] = [];
  const entries: [string, unknown][] = Array.isArray(raw)
    ? raw.flatMap((x): [string, unknown][] => (typeof x === 'string' ? [[x, null]] : (diag('Each entry in a list of `elements` must be a tag name'), [])))
    : isRecord(raw)
      ? Object.entries(raw)
      : (diag('`elements` must be a mapping from tag name to declaration'), []);
  for (const [tag, v] of entries) {
    const d: Diag = (m, c) => diag(st`Element '${st.element(tag)}': ${m}`, c);
    if (!/^[A-Za-z][\w.-]*$/.test(tag)) {
      d('is not a valid tag name; ignored');
      continue;
    }
    if (out.some((e) => e.tag.toLowerCase() === tag.toLowerCase())) {
      d('is declared twice; the first wins');
      continue;
    }
    const decl: Record<string, unknown> = typeof v === 'string' ? { description: v } : isRecord(v) ? v : {};
    if (v !== null && v !== undefined && typeof v !== 'string' && !isRecord(v)) d('declaration must be a mapping or a description');
    if (strict) for (const k of Object.keys(decl)) if (!ELEMENT_KEYS.has(k)) d(`Unknown key '${k}' (newer TGS version?)`, 'unknown-key');
    if (decl.node !== undefined && typeof decl.node !== 'boolean') d('`node` must be true or false');
    out.push({
      tag,
      description: readString(decl.description, '`description`', d),
      types: readNames(decl.type, '`type`', d) ?? [],
      required: decl.required === true,
      many: decl.many !== false,
      node: typeof decl.node === 'boolean' ? decl.node : null,
      attributes: readProperties(decl.attributes, d),
      elements: readElements(decl.elements, d, strict),
    });
  }
  return out;
}

/** Read an `elements` value (as written in YAML, or from a `tgs:elements` annotation) into declarations. */
export function readElementDeclarations(raw: unknown, report: (message: string) => void = () => {}): ElementSchema[] {
  return readElements(raw, (m) => report(plainText(m)), false);
}

/** Read a `sections` value into declarations. */
export function readSectionDeclarations(raw: unknown, report: (message: string) => void = () => {}): SectionSchema[] {
  return readSections(raw, (m) => report(plainText(m)));
}

/** Element declarations as TGS YAML, using shorthands where they are lossless: a description string, or null for a bare tag. */
export function compactElements(list: ElementSchema[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const e of list) {
    const o: Record<string, unknown> = {};
    if (e.description) o.description = e.description;
    if (e.types.length) o.type = e.types.length === 1 ? e.types[0] : e.types;
    if (e.required) o.required = true;
    if (!e.many) o.many = false;
    if (e.node !== null) o.node = e.node;
    if (e.attributes.length) o.attributes = compactProperties(e.attributes);
    if (e.elements.length) o.elements = compactElements(e.elements);
    const keys = Object.keys(o);
    out[e.tag] = keys.length === 0 ? null : keys.length === 1 && keys[0] === 'description' ? o.description : o;
  }
  return out;
}

/** Section declarations as TGS YAML. */
export function compactSections(list: SectionSchema[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const h of list) out[h.heading] = h.required ? { ...(h.description ? { description: h.description } : {}), required: true } : (h.description ?? null);
  return out;
}

/** Property declarations as TGS YAML: a kind shorthand where nothing else is set. */
export function compactProperties(props: PropertySchema[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of props) {
    const o: Record<string, unknown> = {};
    if (p.kind !== 'text') o.kind = p.kind;
    if (p.default !== null && p.default !== undefined) o.default = p.default;
    if (p.required) o.required = true;
    if (p.many && p.kind !== 'list') o.many = true;
    if (p.values) o.values = p.values;
    if (p.uri) o.uri = p.uri;
    if (p.description) o.description = p.description;
    const keys = Object.keys(o);
    out[p.name] = keys.length === 0 ? 'text' : keys.length === 1 && keys[0] === 'kind' ? o.kind : o;
  }
  return out;
}

/** Read `sections`: a mapping from heading to declaration (or description), or a list of headings. */
// @tg: implements:: [[openspec:document-elements#Section declarations]]
function readSections(raw: unknown, diag: Diag): SectionSchema[] {
  if (raw === undefined || raw === null) return [];
  const entries: [string, unknown][] = Array.isArray(raw)
    ? raw.flatMap((x): [string, unknown][] => (typeof x === 'string' ? [[x, null]] : (diag('Each entry in a list of `sections` must be a heading'), [])))
    : isRecord(raw)
      ? Object.entries(raw)
      : (diag('`sections` must be a mapping from heading to declaration'), []);
  const out: SectionSchema[] = [];
  for (const [heading, v] of entries) {
    const d: Diag = (m, c) => diag(st`Section '${st.section(heading)}': ${m}`, c);
    const decl: Record<string, unknown> = typeof v === 'string' ? { description: v } : isRecord(v) ? v : {};
    if (out.some((s) => s.heading.toLowerCase() === heading.toLowerCase())) continue;
    out.push({ heading, description: readString(decl.description, '`description`', d), required: decl.required === true });
  }
  return out;
}

/** Read the `id` key: a kind, a mapping, or a list of mappings that each name their property. */
// @tg: implements:: [[openspec:typed-note-creation#Id rules]]
function readIds(raw: unknown, diag: Diag): IdRule[] {
  if (raw === undefined || raw === null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const rules: IdRule[] = [];
  for (const item of list) {
    const spec: Record<string, unknown> = isRecord(item) ? item : { kind: item };
    const kind = typeof spec.kind === 'string' ? (spec.kind.toLowerCase() as IdKind) : null;
    if (!kind || !ID_KINDS.includes(kind)) {
      diag(st`\`id\` kind '${st.propValue(String(spec.kind))}' is not one of: ${st.join(ID_KINDS.map(st.propValue))}; ignored`);
      continue;
    }
    for (const k of Object.keys(spec)) if (!['kind', 'property', 'auto', 'filename'].includes(k)) diag(st`Unknown key '${st.prop(k)}' in \`id\``);
    if (Array.isArray(raw) && typeof spec.property !== 'string') {
      diag('Each `id` in a list must name its `property`; ignored');
      continue;
    }
    const property = typeof spec.property === 'string' && spec.property.trim() ? spec.property.trim() : 'id';
    if (rules.some((r) => r.property === property)) {
      diag(st`\`id\` property '${st.prop(property)}' is declared twice; the first wins`);
      continue;
    }
    rules.push({ kind, property, auto: typeof spec.auto === 'boolean' ? spec.auto : kind !== 'luhmann', filename: spec.filename === true });
  }
  return rules;
}

// @tg: implements:: [[openspec:schema-notes#Edge type declarations]]
function readEdgeTypeBlock(type: string, path: string, decl: Record<string, unknown>, diag: Diag, strict: boolean): EdgeTypeSchema {
  if (strict) for (const k of Object.keys(decl)) if (!EDGE_TYPE_KEYS.has(k)) diag(st`Unknown key '${st.prop(k)}' (newer TGS version?)`, 'unknown-key');
  const vis = decl.visualization ?? decl.style;
  if (vis !== undefined && !isRecord(vis)) diag('`visualization` must be a mapping');
  return {
    type,
    path,
    from: readNames(decl.from, '`from`', diag),
    to: readNames(decl.to, '`to`', diag),
    properties: readProperties(decl.properties, diag),
    uri: readString(decl.uri, '`uri`', diag),
    style: isRecord(vis) ? vis : null,
    ...described(readString(decl.description, '`description`', diag)),
    ...inverseOf(decl.inverseEdge, type, diag, strict),
  };
}

/**
 * A name of TGS's own vocabulary: `tgs:` and a plain name, such as `tgs:SchemaType`. Ontologies keep the plain names for
 * themselves, so the schema graph's are marked instead, and declaring one is not reported.
 */
// @tg: implements:: [[openspec:schema-notes#Reserved names]]
const isReservedName = (name: string): boolean => name.startsWith('tgs:') && isPlainName(name.slice(4));

/**
 * Why `name` is not an edge type name, as `invalid-name` diagnostics say it: only edge lines restrict
 * names, so the message says where else the name works, including Cypher's backtick form of it.
 */
const nameRule = (name: string): StyledText =>
  st`edge lines cannot carry this name (they take a letter, digit or _, then letters, digits, _, -, /, spaces or emoji); edge notes and frontmatter edges can, and Cypher queries write it in backticks as ${st.edge(quoteName(name))}`;

/**
 * True when a note can carry `name` as a label: labels are read from `type` and `types` with surrounding
 * whitespace trimmed and empty names dropped, so only such a name can ever match.
 */
export function isTypeName(name: string): boolean {
  return name !== '' && name === name.trim();
}

const PLAIN_NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/** True when a Cypher query can write `name` bare: a letter or `_`, then letters, digits or `_` (TGS 0.8 plain name). */
export function isPlainName(name: string): boolean {
  return PLAIN_NAME.test(name);
}

/**
 * Why a type name is reported as `invalid-name`, or null when it is a plain name: no note can carry a
 * name that is empty or padded with whitespace, and Cypher needs any other name in backticks.
 */
// @tg: implements:: [[openspec:schema-notes#Type names]]
function typeNameProblem(name: string): StyledText | null {
  if (!isTypeName(name)) return 'no note can have this type, because type names in notes are trimmed and empty ones dropped; use a name without leading or trailing whitespace';
  if (isPlainName(name) || isReservedName(name)) return null;
  return st`Cypher queries must write this name in backticks, as ${st.type(quoteName(name))}; a plain name (a letter or _, then letters, digits or _) needs none`;
}

/** Keys of the mapping form of `inverseEdge`. */
const INVERSE_KEYS = new Set(['name', 'uri', 'visualization', 'style', 'description']);

/**
 * `{inverseEdge}` from the name form (`inverseEdge: has_employee`) or the mapping form
 * (`inverseEdge: {name: has_employee, uri: "schema:employee", visualization: {...}, description: ...}`),
 * else nothing, so edge types without one read exactly as before TGS 0.7. A symmetric edge type's inverse
 * is the edge type itself, so `uri`, `visualization` and `description` there are reported and ignored.
 */
// @tg: implements:: [[openspec:schema-notes#Inverse edge declarations]]
function inverseOf(raw: unknown, type: string, diag: Diag, strict: boolean): { inverseEdge?: InverseEdgeSchema } {
  if (raw === undefined || raw === null) return {};
  // A name edge lines cannot carry is reported, and still read like any other.
  const checkName = (n: string) => {
    if (!isEdgeTypeName(n) && !isReservedName(n)) diag(st`\`inverseEdge\` '${st.edge(n)}': ${nameRule(n)}`, 'invalid-name');
  };
  if (typeof raw === 'string' && raw.trim()) {
    checkName(raw.trim());
    return { inverseEdge: { name: raw.trim(), uri: null, style: null } };
  }
  if (!isRecord(raw) || typeof raw.name !== 'string' || !raw.name.trim()) {
    diag('`inverseEdge` must be an edge type name or a mapping with a `name`');
    return {};
  }
  const name = raw.name.trim();
  checkName(name);
  const d: Diag = (m, c) => diag(st`\`inverseEdge\`: ${m}`, c);
  if (strict) for (const k of Object.keys(raw)) if (!INVERSE_KEYS.has(k)) d(st`Unknown key '${st.prop(k)}' (newer TGS version?)`, 'unknown-key');
  const vis = raw.visualization ?? raw.style;
  if (vis !== undefined && !isRecord(vis)) d('`visualization` must be a mapping');
  const inverse: InverseEdgeSchema = {
    name,
    uri: readString(raw.uri, '`uri`', d),
    style: isRecord(vis) ? vis : null,
    ...described(readString(raw.description, '`description`', d)),
  };
  const extra = inverse.uri !== null || inverse.style !== null || inverse.description !== undefined;
  if (extra && name === type) {
    d('a symmetric edge type is its own inverse, so `uri`, `visualization` and `description` belong on the edge type; ignored');
    return { inverseEdge: { name, uri: null, style: null } };
  }
  return { inverseEdge: inverse };
}

// @tg: implements:: [[openspec:schema-notes#Property declarations]]
function readProperties(props: unknown, diag: Diag): PropertySchema[] {
  const properties: PropertySchema[] = [];
  const add = (name: string, spec: unknown) => {
    const s = isRecord(spec) ? spec : { kind: spec ?? undefined };
    let kind = typeof s.kind === 'string' ? (s.kind.toLowerCase() as PropertyKind) : s.kind === undefined ? 'text' : (String(s.kind) as PropertyKind);
    if (!PROPERTY_KINDS.includes(kind)) {
      diag(st`Property '${st.prop(name)}' has unknown kind '${st.propType(String(s.kind))}'; treated as ${st.propType('text')}`, 'unknown-kind');
      kind = 'text';
    }
    if (properties.some((p) => p.name === name)) return;
    let values: unknown[] | null = null;
    if (Array.isArray(s.values)) values = s.values;
    else if (s.values !== undefined) diag(st`Property '${st.prop(name)}': \`values\` must be a list`);
    properties.push({
      name,
      kind,
      default: s.default ?? null,
      required: s.required === true,
      many: kind === 'list' || s.many === true,
      values,
      uri: readString(s.uri, st`Property '${st.prop(name)}': \`uri\``, diag),
      ...described(readString(s.description, st`Property '${st.prop(name)}': \`description\``, diag)),
    });
  };
  if (Array.isArray(props)) {
    for (const p of props) {
      if (typeof p === 'string') add(p, 'text');
      else if (isRecord(p) && typeof p.name === 'string') add(p.name, p);
      else diag('Each entry in `properties` needs a `name`');
    }
  } else if (isRecord(props)) {
    for (const [name, spec] of Object.entries(props)) add(name, spec);
  } else if (props !== undefined && props !== null) {
    diag('`properties` must be a mapping or a list');
  }
  return properties;
}

// @tg: implements:: [[openspec:schema-notes#Allowed edge types]]
function readEdges(raw: unknown, diag: Diag): EdgeRule[] | null {
  if (raw === undefined || raw === null) return null;
  if (Array.isArray(raw)) return raw.map((t) => ({ type: String(t), targets: null, many: true, required: false }));
  if (!isRecord(raw)) {
    diag('`edges` must be a list or a mapping of edge types');
    return null;
  }
  return Object.entries(raw).map(([type, v]) => {
    const d: Diag = (m, c) => diag(st`Edge '${st.edge(type)}': ${m}`, c);
    if (isRecord(v)) return { type, targets: readNames(v.target, '`target`', d), many: v.many !== false, required: v.required === true, ...described(readString(v.description, '`description`', d)) };
    return { type, targets: readNames(v, 'target', d), many: true, required: false };
  });
}

// @tg: implements:: [[openspec:schema-notes#Edge type declarations]]
function readNames(raw: unknown, what: StyledText, diag: Diag): string[] | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string') return [raw];
  if (Array.isArray(raw) && raw.every((x) => typeof x === 'string')) return raw;
  diag(st`${what} must be a type name or a list of type names`);
  return null;
}

function readString(raw: unknown, what: StyledText, diag: Diag): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  diag(st`${what} must be a non-empty string`);
  return null;
}

/**
 * Expand an IRI or CURIE. A known prefix wins over an IRI scheme of the same
 * name; `scheme://` and well-known schemes such as `urn:` are kept as written.
 */
// @tg: implements:: [[openspec:schema-notes#Identifiers]]
export function expandIri(value: string, prefixes: Record<string, string>): { iri: string } | { error: string } {
  const m = /^([A-Za-z][\w.-]*):(.*)$/s.exec(value);
  if (!m) return { error: `'${value}' is not an IRI or CURIE` };
  const [, prefix, local] = m as unknown as [string, string, string];
  if (local.startsWith('//')) return { iri: value };
  if (Object.hasOwn(prefixes, prefix)) return { iri: prefixes[prefix] + local };
  if (IRI_SCHEMES.has(prefix.toLowerCase())) return { iri: value };
  return { error: `unknown prefix '${prefix}'` };
}

/** IRI of a declaration: its `uri` expanded, or the base IRI plus its encoded name. */
export function iriOf(decl: { uri: string | null }, name: string, base: string, prefixes: Record<string, string>): string {
  if (decl.uri) {
    const r = expandIri(decl.uri, prefixes);
    if ('iri' in r) return r.iri;
  }
  return base + encodeURIComponent(name);
}

/** Collect schemas from every note in the schema folder; the first declaration by path wins. */
export function schemasFromGraph(graph: Graph, folder: string): SchemaSet {
  const notes: SchemaNote[] = [];
  for (const n of graph.nodes()) {
    if (n.stub || !isSchemaPath(n.id, folder)) continue;
    notes.push(readSchemaNote(n.id, n.props));
  }
  return schemaSetFromNotes(notes);
}

/**
 * Keep a vault graph's type aliases in step with its schema notes: applied
 * now, and again whenever a note in the schema folder changes. `refresh`
 * re-reads them, e.g. after the schema folder setting changes. For hosts
 * that do not apply the type hierarchy themselves.
 */
// @tg: implements:: [[openspec:graph-model#Type aliases resolve to the primary name]]
export function trackTypeAliases(graph: Graph, folder: () => string): { refresh: () => void; dispose: () => void } {
  const refresh = () => graph.setTypeAliases(schemasFromGraph(graph, folder()).aliases);
  const dispose = graph.onChange((paths) => {
    const f = folder();
    if (paths.some((p) => isSchemaPath(p, f))) refresh();
  });
  refresh();
  return { refresh, dispose };
}

/**
 * Merge schema notes into one set, reporting duplicates and bad identifiers.
 * Type names and aliases share one namespace, in which declared type names
 * win: an alias that names a declared type is dropped, wherever either is
 * declared, and of two equal aliases the first by note path (then by order in
 * the note) wins. Type references inside declarations that use an alias are
 * resolved to the primary name and reported.
 */
// @tg: implements:: [[openspec:schema-notes#Duplicate type declarations]]
// @tg: implements:: [[openspec:schema-notes#Type alias conflicts]]
export function schemaSetFromNotes(notes: SchemaNote[]): SchemaSet {
  const set: SchemaSet = { schemas: new Map(), declared: new Map(), supertypes: new Map(), aliases: new Map(), edgeTypes: new Map(), prefixes: { ...BUILTIN_PREFIXES }, diagnostics: [] };
  const userPrefix = new Map<string, string>();
  const dup = (what: string, name: StyledText, first: string, path: string) =>
    set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(st`${what} '${name}' is declared in both ${st.loc(first)} and ${st.loc(path)}; using ${st.loc(first)}`), code: 'duplicate-declaration' });
  const sorted = [...notes].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const note of sorted) {
    set.diagnostics.push(...note.diagnostics);
    for (const t of note.types) {
      const prev = set.schemas.get(t.type);
      if (prev) dup('Type', st.type(t.type), prev.path, note.path);
      else set.schemas.set(t.type, t);
    }
    for (const e of note.edgeTypes) {
      const prev = set.edgeTypes.get(e.type);
      if (prev) dup('Edge type', st.edge(e.type), prev.path, note.path);
      else set.edgeTypes.set(e.type, e);
    }
    for (const [p, iri] of Object.entries(note.prefixes)) {
      const first = userPrefix.get(p);
      if (first !== undefined) {
        if (set.prefixes[p] !== iri) dup('Prefix', p, first, note.path);
        continue;
      }
      userPrefix.set(p, note.path);
      set.prefixes[p] = iri;
    }
  }
  // Aliases after every type is known, so a declared type name wins over an alias wherever it is declared.
  // @tg: implements:: [[architecture#^types-win]] {since: "0.33.0", reviewed: "fp:8c45652c4dff"}
  const clash = (alias: string, type: string, prev: StyledText, prevPath: string, path: string) =>
    set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(st`Alias '${st.type(alias)}' of type '${st.type(type)}' clashes with the ${prev} in ${st.loc(prevPath)}; using ${prevPath === path ? 'the first declaration' : st.loc(prevPath)}`), code: 'duplicate-declaration' });
  for (const note of sorted) {
    for (const t of note.types) {
      if (!t.aliases || set.schemas.get(t.type) !== t) continue;
      const kept: string[] = [];
      for (const a of t.aliases) {
        const type = set.schemas.get(a);
        const primary = set.aliases.get(a);
        if (type) clash(a, t.type, st`type '${st.type(a)}'`, type.path, note.path);
        else if (primary) clash(a, t.type, st`alias of '${st.type(primary)}'`, set.schemas.get(primary)!.path, note.path);
        else {
          set.aliases.set(a, t.type);
          kept.push(a);
        }
      }
      if (kept.length !== t.aliases.length) set.schemas.set(t.type, kept.length ? { ...t, aliases: kept } : withoutAliases(t));
    }
  }
  resolveAliasReferences(set);
  const check = (uri: string | null, subject: StyledText, path: string) => {
    if (!uri) return;
    const r = expandIri(uri, set.prefixes);
    if ('error' in r) set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(st`${subject} has uri '${st.propValue(uri)}': ${r.error}`), code: r.error.startsWith('unknown prefix') ? 'unknown-prefix' : 'invalid-declaration' });
  };
  for (const t of set.schemas.values()) {
    check(t.uri, st`Type '${st.type(t.type)}'`, t.path);
    for (const p of t.properties) check(p.uri, st`Property '${st.prop(p.name)}' of type '${st.type(t.type)}'`, t.path);
  }
  for (const e of set.edgeTypes.values()) {
    check(e.uri, st`Edge type '${st.edge(e.type)}'`, e.path);
    if (e.inverseEdge) check(e.inverseEdge.uri, st`Inverse '${st.edge(e.inverseEdge.name)}' of edge type '${st.edge(e.type)}'`, e.path);
    for (const p of e.properties) check(p.uri, st`Property '${st.prop(p.name)}' of edge type '${st.edge(e.type)}'`, e.path);
  }
  resolveInheritance(set);
  checkInverses(set);
  checkTypeNames(set);
  return set;
}

function withoutAliases(t: TypeSchema): TypeSchema {
  const { aliases: _, ...rest } = t;
  return rest;
}

/** The primary name of a type: itself, or the type an alias names. */
// @tg: implements:: [[openspec:schema-notes#Type aliases]]
export function primaryType(name: string, aliases: ReadonlyMap<string, string> | null | undefined): string {
  return aliases?.get(name) ?? name;
}

/** Type names with each alias replaced by its primary name, without repeats, in order. */
export function primaryTypes(names: readonly string[], aliases: ReadonlyMap<string, string> | null | undefined): string[] {
  if (!aliases?.size) return [...names];
  return [...new Set(names.map((n) => aliases.get(n) ?? n))];
}

/**
 * Replace aliases used where declarations name types (`is`, edge targets,
 * edge type endpoints, element types) with the primary name, warning at each
 * use. Runs before inheritance is resolved, so supertypes are primary names.
 */
// @tg: implements:: [[openspec:schema-notes#Aliases in type references]]
function resolveAliasReferences(set: SchemaSet): void {
  if (!set.aliases.size) return;
  const fix = (names: string[] | null, where: StyledText, path: string): string[] | null => {
    if (!names?.some((n) => set.aliases.has(n))) return names;
    for (const n of names) {
      const p = set.aliases.get(n);
      if (p) set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(st`${where} names '${st.type(n)}', an alias of '${st.type(p)}'; use the primary name '${st.type(p)}'`), code: 'type-alias' });
    }
    return primaryTypes(names, set.aliases);
  };
  const fixElements = (list: ElementSchema[], where: StyledText, path: string): ElementSchema[] =>
    list.map((e) => {
      const w = st`${where}, element '${st.element(e.tag)}'`;
      const types = fix(e.types, st`${w}: \`type\``, path) ?? [];
      const elements = fixElements(e.elements, w, path);
      return types === e.types && elements.every((x, i) => x === e.elements[i]) ? e : { ...e, types, elements };
    });
  for (const [name, t] of set.schemas) {
    const where = st`Type '${st.type(name)}'`;
    const fixedIs = t.is && fix(t.is, st`${where}: \`is\``, t.path);
    // `is` naming the type through one of its own aliases is a self-reference.
    if (fixedIs && fixedIs.includes(name)) set.diagnostics.push({ path: t.path, line: 0, column: 0, ...styledMessage(st`${where}: \`is\` names the type itself`), code: 'inheritance-cycle' });
    const is = fixedIs?.filter((n) => n !== name);
    const edges = t.edges?.map((r) => {
      const targets = fix(r.targets, st`${where}: edge '${st.edge(r.type)}'`, t.path);
      return targets === r.targets ? r : { ...r, targets };
    }) ?? null;
    const elements = t.elements && fixElements(t.elements, where, t.path);
    if ((t.is && fixedIs !== t.is) || (edges && edges.some((r, i) => r !== t.edges![i])) || (elements && elements.some((e, i) => e !== t.elements![i]))) {
      const { is: _, ...rest } = t;
      set.schemas.set(name, { ...rest, edges, ...(elements ? { elements } : {}), ...(is?.length ? { is } : {}) });
    }
  }
  for (const [name, e] of set.edgeTypes) {
    const from = fix(e.from, st`Edge type '${st.edge(name)}': \`from\``, e.path);
    const to = fix(e.to, st`Edge type '${st.edge(name)}': \`to\``, e.path);
    if (from !== e.from || to !== e.to) set.edgeTypes.set(name, { ...e, from, to });
  }
}

/**
 * Labels Typed Graph gives the nodes it makes itself: lat.md sections, derived code files and
 * symbols, and element nodes (`ELEMENT_LABEL`, written out here to avoid an import cycle). They count as declared types, so edge types and notes may name them without a schema.
 */
// @tg: implements:: [[openspec:schema-notes#Unknown type names]]
export const BUILTIN_TYPES: ReadonlySet<string> = new Set(['Section', 'CodeFile', 'CodeSymbol', 'Element']);

/** True when a schema note declares `name`, or it is one of the {@link BUILTIN_TYPES}. */
export function isKnownType(name: string, set: Pick<SchemaSet, 'declared'>): boolean {
  return set.declared.has(name) || BUILTIN_TYPES.has(name);
}

/**
 * Report every type name a declaration uses that no schema declares (TGS 0.8): an edge type's
 * `from` and `to`, a type's edge rule targets and an element's `type`; the built-in types count as
 * declared. The name is kept, so an endpoint that names only unknown types still rejects every
 * typed node. Nothing is reported when no type is declared, as in an ontology of edge types only.
 */
// @tg: implements:: [[openspec:schema-notes#Unknown type names]]
function checkTypeNames(set: SchemaSet): void {
  if (set.declared.size === 0) return;
  const check = (names: readonly string[] | null | undefined, path: string, where: StyledText) => {
    for (const n of names ?? []) if (!isKnownType(n, set)) set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(st`${where} names '${st.type(n)}', which is not a declared type`), code: 'unknown-type' });
  };
  const elements = (list: readonly ElementSchema[] | undefined, path: string, owner: StyledText) => {
    for (const el of list ?? []) {
      check(el.types, path, st`Element ${st.element(`<${el.tag}>`)} of ${owner}: \`type\``);
      elements(el.elements, path, owner);
    }
  };
  for (const t of set.declared.values()) {
    for (const r of t.edges ?? []) check(r.targets, t.path, st`Type '${st.type(t.type)}': edge '${st.edge(r.type)}'`);
    elements(t.elements, t.path, st`type '${st.type(t.type)}'`);
  }
  for (const e of set.edgeTypes.values()) {
    check(e.from, e.path, st`Edge type '${st.edge(e.type)}': \`from\``);
    check(e.to, e.path, st`Edge type '${st.edge(e.type)}': \`to\``);
  }
}

/**
 * Resolve `is` declarations (TGS 0.7): check that every supertype exists and
 * is not part of a cycle; record each type's supertypes; and
 * replace each type in `schemas` by its effective declaration, which adds
 * what it inherits after what it declares itself.
 */
// @tg: implements:: [[openspec:schema-notes#Type inheritance]]
// @tg: implements:: [[openspec:schema-notes#Inheritance diagnostics]]
function resolveInheritance(set: SchemaSet): void {
  for (const [name, t] of set.schemas) set.declared.set(name, t);
  const report = (t: TypeSchema, code: string, message: StyledText) => set.diagnostics.push({ path: t.path, line: 0, column: 0, ...styledMessage(st`Type '${st.type(t.type)}': ${message}`), code });
  // Direct supertypes that may be used: declared and not the type itself. Abstract or not, any type can be a supertype.
  const bases = new Map<string, string[]>();
  for (const t of set.declared.values()) {
    const ok: string[] = [];
    for (const b of t.is ?? []) {
      const base = set.declared.get(b);
      if (!base) report(t, 'unknown-base-type', st`\`is\` names '${st.type(b)}', which is not a declared type; ignored`);
      else ok.push(b);
    }
    bases.set(t.type, ok);
  }
  // Break cycles: a supertype reached again on the current path is dropped and reported once per type.
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (name: string) => {
    if (state.get(name) === 'done') return;
    state.set(name, 'visiting');
    const kept: string[] = [];
    for (const b of bases.get(name) ?? []) {
      if (state.get(b) === 'visiting') {
        report(set.declared.get(name)!, 'inheritance-cycle', st`\`is\` names '${st.type(b)}', which inherits from '${st.type(name)}'; ignored`);
        continue;
      }
      visit(b);
      kept.push(b);
    }
    bases.set(name, kept);
    state.set(name, 'done');
  };
  for (const name of set.declared.keys()) visit(name);

  const effective = new Map<string, TypeSchema>();
  const resolve = (name: string): TypeSchema => {
    const done = effective.get(name);
    if (done) return done;
    const own = set.declared.get(name)!;
    const direct = bases.get(name) ?? [];
    if (direct.length === 0) {
      effective.set(name, own);
      return own;
    }
    const supers: string[] = [];
    const parents = direct.map((b) => {
      const p = resolve(b);
      for (const s of [b, ...(set.supertypes.get(b) ?? [])]) if (!supers.includes(s)) supers.push(s);
      return p;
    });
    set.supertypes.set(name, supers);
    // Properties: the type's own first, then each parent's in `is` order; the same name with another kind is a conflict.
    const properties = [...own.properties];
    const origin = new Map(own.properties.map((p) => [p.name, name]));
    for (const [i, parent] of parents.entries()) {
      for (const p of parent.properties) {
        const prev = properties.find((q) => q.name === p.name);
        if (!prev) {
          properties.push(p);
          origin.set(p.name, direct[i]!);
          continue;
        }
        if (prev.kind === p.kind) continue;
        const first = origin.get(p.name)!;
        report(
          own,
          'property-conflict',
          first === name
            ? st`property '${st.prop(p.name)}' is declared as ${st.propType(prev.kind)} but inherited from '${st.type(direct[i]!)}' as ${st.propType(p.kind)}`
            : st`property '${st.prop(p.name)}' is inherited as ${st.propType(prev.kind)} from '${st.type(first)}' and as ${st.propType(p.kind)} from '${st.type(direct[i]!)}'`,
        );
      }
    }
    const merged = mergeSchemas([name, ...direct], new Map([[name, own], ...parents.map((p, i): [string, TypeSchema] => [direct[i]!, p])]))!;
    const style = [own, ...parents].reduceRight<Record<string, unknown> | null>((acc, s) => (s.style ? { ...(acc ?? {}), ...s.style } : acc), null);
    const withTemplate = own.template || own.bodyIsTemplate ? null : (parents.find((p) => p.template || p.bodyIsTemplate) ?? null);
    const out: TypeSchema = {
      ...own,
      properties,
      edges: merged.edges,
      style,
      ids: own.ids.length ? own.ids : (parents.find((p) => p.ids.length)?.ids ?? []),
      ...(merged.elements ? { elements: merged.elements } : {}),
      ...(merged.sections ? { sections: merged.sections } : {}),
      ...(withTemplate ? { template: withTemplate.template, bodyIsTemplate: withTemplate.bodyIsTemplate, templateNote: withTemplate.templateNote ?? withTemplate.path } : {}),
    };
    effective.set(name, out);
    return out;
  };
  for (const name of set.declared.keys()) set.schemas.set(name, resolve(name));
}

/** A node's labels followed by every supertype of each, without duplicates. */
export function withSupertypes(labels: readonly string[], set: Pick<SchemaSet, 'supertypes'>): string[] {
  const out = [...labels];
  for (const l of labels) for (const s of set.supertypes.get(l) ?? []) if (!out.includes(s)) out.push(s);
  return out;
}

/** Every type that inherits from `type`, directly or not. */
export function subtypesOf(type: string, set: Pick<SchemaSet, 'supertypes'>): string[] {
  return [...set.supertypes].filter(([, s]) => s.includes(type)).map(([t]) => t);
}

/** Types a note may be created as: every type that is not abstract. */
export function concreteTypes(set: Pick<SchemaSet, 'schemas'>): TypeSchema[] {
  return [...set.schemas.values()].filter((t) => !t.abstract);
}

/**
 * An inverse name is another name of the declaring edge type. When it is also declared as an edge type
 * that says the same, reversed (swapped `from` and `to`, the same properties, and no other inverse),
 * that declaration repeats the first: it is reported as `inverse-duplicate` and dropped. Any other
 * declaration of the name, or a name two edge types claim, is an `inverse-conflict`, and the
 * `inverseEdge` that names it is dropped, so that edge type reads as having no inverse.
 */
// @tg: implements:: [[openspec:schema-notes#Inverse edge declarations]]
function checkInverses(set: SchemaSet): void {
  const claimed = new Map<string, EdgeTypeSchema>();
  const report = (path: string, message: StyledText, code: string) => set.diagnostics.push({ path, line: 0, column: 0, ...styledMessage(message), code });
  const drop = (e: EdgeTypeSchema, message: StyledText) => {
    report(e.path, st`Edge type '${st.edge(e.type)}': ${message}; inverseEdge ignored`, 'inverse-conflict');
    const copy: EdgeTypeSchema = { ...e };
    delete copy.inverseEdge;
    set.edgeTypes.set(e.type, copy);
  };
  for (const e0 of [...set.edgeTypes.values()]) {
    // Dropped as a duplicate by an earlier edge type, or rewritten by drop().
    if (set.edgeTypes.get(e0.type) !== e0) continue;
    const e = e0;
    const inv = e.inverseEdge?.name;
    if (inv === undefined || inv === e.type) continue;
    const other = set.edgeTypes.get(inv);
    if (other && repeatsInverse(e, other)) {
      report(other.path, st`Edge type '${st.edge(inv)}' repeats '${st.edge(e.type)}' read from its target (${st.loc(e.path)}), with the same properties; declare one direction only; this declaration is ignored`, 'inverse-duplicate');
      set.edgeTypes.delete(inv);
      claimed.set(inv, e);
    } else if (other) drop(e, st`inverse '${st.edge(inv)}' is also declared as an edge type in ${st.loc(other.path)}, and the two declarations differ; declare one direction only`);
    else if (claimed.has(inv)) drop(e, st`inverse '${st.edge(inv)}' is already the inverse of '${st.edge(claimed.get(inv)!.type)}' (${st.loc(claimed.get(inv)!.path)})`);
    else claimed.set(inv, e);
  }
}

/** True when `other` declares `e` read from its target: ends swapped, the same properties, and no other inverse. */
function repeatsInverse(e: EdgeTypeSchema, other: EdgeTypeSchema): boolean {
  const names = (l: string[] | null) => (l ? [...l].sort().join('\u0000') : null);
  if (other.inverseEdge !== undefined && other.inverseEdge.name !== e.type) return false;
  if (names(other.from) !== names(e.to) || names(other.to) !== names(e.from)) return false;
  const props = (x: EdgeTypeSchema) => JSON.stringify(Object.entries(compactProperties(x.properties)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return props(e) === props(other);
}

/** Names of the allowed edge types, or null when unrestricted. */
export function edgeNames(schema: { edges: EdgeRule[] | null }): string[] | null {
  return schema.edges ? schema.edges.map((r) => r.type) : null;
}

/**
 * Merge the schemas of a multi-label node in label order: the first
 * declaration of a property wins; allowed edges are the union of the rules
 * declared (targets unioned, any target if one rule allows any), or
 * unrestricted when no schema declares edges.
 */
export function mergeSchemas(labels: string[], schemas: Map<string, TypeSchema>, aliases?: ReadonlyMap<string, string> | null): TypeSchema | null {
  const found = primaryTypes(labels, aliases).map((l) => schemas.get(l)).filter((s): s is TypeSchema => !!s);
  if (found.length === 0) return null;
  const properties: PropertySchema[] = [];
  for (const s of found) for (const p of s.properties) if (!properties.some((q) => q.name === p.name)) properties.push(p);
  let edges: EdgeRule[] | null = null;
  for (const s of found) {
    if (!s.edges) continue;
    edges ??= [];
    for (const r of s.edges) {
      const prev = edges.find((e) => e.type === r.type);
      if (!prev) edges.push({ ...r, targets: r.targets && [...r.targets] });
      else {
        prev.targets = prev.targets && r.targets ? [...new Set([...prev.targets, ...r.targets])] : null;
        prev.many ||= r.many;
        prev.required ||= r.required;
      }
    }
  }
  const elements: ElementSchema[] = [];
  const sections: SectionSchema[] = [];
  for (const s of found) {
    for (const e of s.elements ?? []) if (!elements.some((x) => x.tag.toLowerCase() === e.tag.toLowerCase())) elements.push(e);
    for (const h of s.sections ?? []) if (!sections.some((x) => x.heading.toLowerCase() === h.heading.toLowerCase())) sections.push(h);
  }
  const first = found[0]!;
  return { ...first, type: found.map((s) => s.type).join('+'), properties, edges, ...(elements.length ? { elements } : {}), ...(sections.length ? { sections } : {}) };
}

const present = (v: unknown) => v !== undefined && v !== null && v !== '';
const inValues = (values: unknown[], x: unknown) => values.some((a) => a === x || String(a) === String(x));
const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * Advisory validation: required and enum properties, list values, allowed,
 * required and single edges, edge endpoints and edge properties. Never
 * removes anything from the graph.
 */
// @lat: [[graph-model#Schema notes]]
// @tg: implements:: [[openspec:schema-notes#Allowed edge types]]
// @tg: implements:: [[openspec:schema-notes#Edge endpoint validation]]
// @tg: implements:: [[openspec:schema-notes#Edge property validation]]
// @tg: implements:: [[openspec:schema-notes#Required property validation]]
// @tg: implements:: [[openspec:schema-notes#Value and cardinality validation]]
// @tg: implements:: [[openspec:schema-notes#Abstract types]]
// @tg: implements:: [[openspec:schema-notes#Base type queries]]
// @tg: implements:: [[openspec:schema-notes#Inverse edge validation]]
// @tg: implements:: [[openspec:schema-notes#Unknown type names]]
export function validateSchemas(graph: Graph, set: SchemaSet): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (set.schemas.size === 0 && set.edgeTypes.size === 0) return out;
  const at = (path: string, line: number, code: string, message: StyledText) => out.push({ path, line, column: 0, ...styledMessage(message), code });
  const types = (names: readonly string[], separator?: string) => st.join(names.map(st.type), separator);
  const sem = edgeSemantics(set);
  // Endpoints, properties and counts are checked on the canonical edges; which names a note may write, on the edges as written.
  const view = isPlain(sem) ? null : canonicalView(graph, set);
  if (view) out.push(...view.diagnostics, ...loneEnds(view));
  // A node's labels by primary name with the supertypes of each, so checks are right whether or not the graph has the aliases and hierarchy applied.
  const full = (node: GraphNode) => withSupertypes(primaryTypes(node.labels, set.aliases), set);
  const writtenOf = (node: GraphNode) => primaryTypes(graph.writtenLabels(node.id), set.aliases);
  const shown = (node: GraphNode) => types(writtenOf(node));
  for (const n of graph.nodes()) {
    if (n.stub) continue;
    const written = writtenOf(n);
    const labels = types(written);
    // A written type that no schema declares (TGS 0.8); the note is still read with its other labels.
    if (set.declared.size > 0) for (const l of written) if (!isKnownType(l, set)) at(n.id, 0, 'unknown-type', st`Type '${st.type(l)}' is not a declared type`);
    for (const l of written) if (set.schemas.get(l)?.abstract) at(n.id, 0, 'abstract-type', st`Type '${st.type(l)}' is abstract; use one of its subtypes${subtypesOf(l, set).length ? st` (${types(subtypesOf(l, set))})` : ''}`);
    const schema = mergeSchemas(full(n), set.schemas);
    if (!schema) continue;
    for (const p of schema.properties) {
      const v = n.props[p.name];
      if (!present(v)) {
        if (p.required) at(n.id, 0, 'missing-property', st`Missing required property '${st.prop(p.name)}' for type ${labels}`);
        continue;
      }
      if (!p.many && Array.isArray(v)) at(n.id, 0, 'unexpected-list', st`Property '${st.prop(p.name)}' holds a list but is not declared many for type ${labels}`);
      if (p.values) for (const x of Array.isArray(v) ? v : [v]) if (!inValues(p.values, x)) at(n.id, 0, 'value-not-allowed', st`Property '${st.prop(p.name)}' value '${st.propValue(show(x))}' is not one of: ${st.join(p.values.map((v) => st.propValue(show(v))))}`);
    }
    if (!schema.edges) continue;
    const names = schema.edges.map((r) => r.type);
    for (const e of graph.outEdges(n.id)) {
      if (!names.includes(e.type)) at(e.file ?? n.id, e.line, 'edge-not-allowed', st`Edge type '${st.edge(e.type)}' is not allowed for ${labels} (allowed: ${names.length ? st.join(names.map(st.edge)) : 'none'})`);
    }
    const sides = view ? edgesFrom(view, n.id, sem) : graph.outEdges(n.id).map((e) => ({ name: e.type, edge: e }));
    for (const r of schema.edges) {
      const own = sides.filter((x) => x.name === r.type).map((x) => x.edge);
      if (r.required && own.length === 0) at(n.id, 0, 'missing-edge', st`Missing required edge '${st.edge(r.type)}' for type ${labels}`);
      if (!r.many && own.length > 1) at(writtenAt(own[1]!), own[1]!.line, 'too-many-edges', st`Edge type '${st.edge(r.type)}' allows one edge for ${labels}, found ${own.length}`);
    }
  }
  for (const e of (view ?? graph).edges()) {
    const where = writtenAt(e);
    if (graph.node(e.written?.reversed ? e.target : e.source)?.stub) continue;
    const src = graph.node(e.source);
    const tgt = graph.node(e.target);
    const et = set.edgeTypes.get(e.type);
    const rules = (node: GraphNode | undefined) => (node && !node.stub ? mergeSchemas(full(node), set.schemas)?.edges : null) ?? null;
    const typed = (node: GraphNode | undefined): node is GraphNode => !!node && !node.stub && node.labels.length > 0;
    const targets = rules(src)?.find((r) => r.type === e.type)?.targets ?? et?.to ?? null;
    if (targets && typed(tgt) && !full(tgt).some((l) => targets.includes(l))) {
      at(where, e.line, 'wrong-target-type', st`Edge '${st.edge(e.type)}' expects target type ${types(targets, ' or ')}, found ${shown(tgt)}`);
    }
    // A type's rule for the inverse name constrains the other end, read from that type.
    const inv = sem.inverseName.get(e.type);
    const back = inv ? rules(tgt)?.find((r) => r.type === inv)?.targets : null;
    if (inv && back && typed(src) && !full(src).some((l) => back.includes(l))) {
      at(where, e.line, 'wrong-target-type', st`Edge '${st.edge(inv)}' expects target type ${types(back, ' or ')}, found ${shown(src)}`);
    }
    if (!et) continue;
    if (et.from && typed(src) && !full(src).some((l) => et.from!.includes(l))) {
      at(where, e.line, 'wrong-source-type', st`Edge '${st.edge(e.type)}' expects source type ${types(et.from, ' or ')}, found ${shown(src)}`);
    }
    for (const p of et.properties) {
      const v = e.props[p.name];
      if (!present(v)) {
        if (p.required) at(where, e.line, 'missing-edge-property', st`Missing required property '${st.prop(p.name)}' on edge '${st.edge(e.type)}'`);
        continue;
      }
      if (p.values) for (const x of Array.isArray(v) ? v : [v]) if (!inValues(p.values, x)) at(where, e.line, 'edge-value-not-allowed', st`Edge property '${st.prop(p.name)}' value '${st.propValue(show(x))}' is not one of: ${st.join(p.values.map((v) => st.propValue(show(v))))}`);
    }
  }
  return out;
}

/**
 * Resolve a `template` link to a vault path: a wikilink through `resolve`, a
 * markdown link relative to the schema note, otherwise a vault-relative path.
 */
// @tg: implements:: [[openspec:tgs-spec#Host independence]]
export function templatePath(link: string, fromPath: string, resolve: (link: string, from: string) => string | null): string | null {
  const s = link.trim();
  const wiki = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(s);
  if (wiki) return resolve(wiki[1]!.trim(), fromPath);
  const md = /^\[[^\]]*\]\(([^)]+)\)$/.exec(s);
  if (md) return markdownTarget(md[1]!, fromPath)?.target ?? null;
  const p = s.replace(/^\/+/, '');
  if (!p) return null;
  return /\.[^/]+$/.test(p) ? p : `${p}.md`;
}

/** Template body generated from a schema: a notes heading and one placeholder line per declared edge. */
export function generateTemplateBody(schema: TypeSchema): string {
  const lines = ['## Notes', ''];
  if (schema.edges?.length) lines.push('## Relations', '', ...schema.edges.map((r) => `- ${r.type}::`), '');
  return lines.join('\n');
}

/**
 * Pick the template body for a new note: the linked template note, else the
 * body of a `schema:` note, else one generated from the schema.
 */
export function chooseTemplate(schema: TypeSchema, sources: { linkedBody: string | null; schemaBody: string }): { body: string; generated: boolean } {
  if (sources.linkedBody !== null) return { body: sources.linkedBody, generated: false };
  if (schema.bodyIsTemplate && sources.schemaBody.trim()) return { body: sources.schemaBody, generated: false };
  return { body: generateTemplateBody(schema), generated: true };
}

/** The properties a new note of a type starts with: `type`, generated ids, defaults and, with `placeholders`, an empty key for each declared property. */
export function newNoteProperties(schema: TypeSchema, opts: { placeholders?: boolean; ids?: Record<string, string> } = {}): Record<string, unknown> {
  const fm: Record<string, unknown> = { type: schema.type, ...opts.ids };
  for (const p of schema.properties) {
    if (p.name in fm) continue;
    if (p.default !== null && p.default !== undefined) fm[p.name] = p.default;
    else if (opts.placeholders) fm[p.name] = p.many ? [] : null;
  }
  return fm;
}

/**
 * Content for a new note created from a type: `type`, defaults, then the
 * template body. With `placeholders`, every declared property gets a key.
 */
// @lat: [[graph-model#Schema notes]]
export function renderNoteFromType(schema: TypeSchema, templateBody: string, opts: { placeholders?: boolean; ids?: Record<string, string> } = {}): string {
  const fm = newNoteProperties(schema, opts);
  const body = templateBody.trim();
  return `---\n${toYaml(fm, { emptyNull: true })}\n---\n${body ? `\n${body}\n` : ''}`;
}

/** Scaffold for a new schema note. */
// @tg: implements:: [[openspec:tgs-spec#Machine-readable schema]]
export function scaffoldSchemaNote(): string {
  return [
    '---',
    'schema:',
    '  properties:',
    '    status: {kind: text, default: active}',
    '  # edges: {knows: Person, worksAt: Company}',
    '---',
    '',
    '## Notes',
    '',
  ].join('\n');
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
