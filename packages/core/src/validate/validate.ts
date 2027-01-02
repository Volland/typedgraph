import type { StyledPart } from '../styling.js';
import type { YamlParser } from '../asciidoc/meta.js';
import type { Diagnostic } from '../edges/parse.js';
import { EmbedIndex } from '../embeds/embeds.js';
import { Graph, type NoteInput } from '../graph/graph.js';
import { pathResolver } from '../graph/resolve.js';
import { DEFAULT_SCHEMA_FOLDER, isSchemaPath, normalizeFolder, readSchemaNote, schemaSetFromNotes, schemasFromGraph, validateSchemas, type SchemaSet } from '../schema/schema.js';
import { splitFrontmatter } from '../schema/frontmatter.js';
import { styleSourcesFromSchemas, type IconCheck } from '../style/style.js';
import { noteDocumentDiagnostics } from '../elements/validate.js';

export type Severity = 'error' | 'warning';

/** A diagnostic with a stable code, a severity and a 1-based line, for `tg validate` and CI. */
export interface VaultFinding {
  code: string;
  severity: Severity;
  /** Vault-relative note path, or null for a finding about plugin settings. */
  path: string | null;
  /** 1-based line, or null for a note-level finding. */
  line: number | null;
  message: string;
  /** `message` as styled pieces, for colored output; absent for plain messages. */
  messageParts?: StyledPart[];
}

/** Declaration problems and a missing ontology make the schema unusable; everything else is advisory. */
const ERROR_CODES = new Set(['invalid-declaration', 'unsupported-version', 'duplicate-declaration', 'unknown-base-type', 'inheritance-cycle', 'property-conflict', 'abstract-type', 'inverse-conflict', 'missing-ontology']);

/** Codes whose line always points into the note body, even line 0. */
const LINE_CODES = new Set(['edge-syntax', 'embed', 'annotation', 'lat-link', 'ambiguous-link', 'adoc-include', 'adoc-visible-edge', 'mdx-edge-props', 'too-many-elements', 'missing-attribute', 'attribute-value-not-allowed', 'unclosed-element']);

/** Severity of a finding code; unknown codes are warnings. */
// @tg: implements:: [[openspec:tg-validate#Finding codes and severities]]
export function severityOf(code: string): Severity {
  return ERROR_CODES.has(code) ? 'error' : 'warning';
}

/** Turn diagnostics into findings sorted by path, line and code. */
// @tg: implements:: [[openspec:tg-validate#Finding codes and severities]]
export function toFindings(diagnostics: readonly Diagnostic[]): VaultFinding[] {
  return diagnostics
    .map((d): VaultFinding => {
      const code = d.code ?? 'invalid-declaration';
      return { code, severity: severityOf(code), path: d.path, line: d.line > 0 || LINE_CODES.has(code) ? d.line + 1 : null, message: d.message, ...(d.messageParts ? { messageParts: d.messageParts } : {}) };
    })
    .sort(
      (a, b) =>
        (a.path ?? '').localeCompare(b.path ?? '') || (a.line ?? 0) - (b.line ?? 0) || a.code.localeCompare(b.code) || a.message.localeCompare(b.message),
    );
}

/** Finding code when the schema folder gives no schema notes, so there is no ontology to validate against. */
export const MISSING_ONTOLOGY = 'missing-ontology';

/** How many notes in the schema folder a "No ontology declared" message names before it says how many more there are. */
const NAMED_NOTES = 3;

/** Why a markdown note in the schema folder is no schema note, as a clause after its name. */
function notSchemaReason(note: Pick<NoteInput, 'text' | 'frontmatterError'>): string {
  if (note.frontmatterError?.startsWith('frontmatter is not valid YAML')) return 'has frontmatter that is not valid YAML';
  if (note.frontmatterError) return 'has frontmatter that is not a YAML mapping';
  return splitFrontmatter(note.text).yaml === null ? 'has no frontmatter' : 'has empty frontmatter';
}

/**
 * The "No ontology declared" message for a schema folder without schema notes.
 * `notes` are the markdown notes directly in the folder, none of them a schema
 * note: without any, the folder is missing, is not a directory or holds no
 * markdown note; with some, the message counts them and says, for the first
 * few, why each is no schema note.
 */
// @tg: implements:: [[openspec:tg-cli#Schema folder required]]
export function noOntologyMessage(folder: string, notes: readonly Pick<NoteInput, 'path' | 'text' | 'frontmatterError'>[] = []): string {
  const name = normalizeFolder(folder) || './';
  if (!notes.length) return `No ontology declared: ${name} has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to ${name}.`;
  const found = notes.length === 1 ? 'has one markdown note, but it is not a schema note' : `has ${notes.length} markdown notes, but none of them is a schema note`;
  const named = notes.slice(0, NAMED_NOTES).map((n) => `${n.path.startsWith(name) ? n.path.slice(name.length) : n.path} ${notSchemaReason(n)}`);
  const more = notes.length > NAMED_NOTES ? `, and ${notes.length - NAMED_NOTES} more` : '';
  return `No ontology declared: ${name} ${found}: ${named.join(', ')}${more}. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.`;
}

/**
 * Whether a note is a schema note of `folder`: a markdown note directly in it
 * whose frontmatter parses as a YAML mapping. The one test every command uses
 * to decide whether there is an ontology at all.
 */
// @tg: implements:: [[openspec:tg-cli#Schema folder required]]
export function isSchemaNote(note: Pick<NoteInput, 'path' | 'frontmatter' | 'frontmatterError'>, folder: string): boolean {
  return isSchemaPath(note.path, folder) && note.frontmatter != null && !note.frontmatterError;
}

/**
 * The `missing-ontology` error on the schema folder when it holds no schema
 * note (`isSchemaNote`): it is missing, is not a directory, or none of its
 * markdown notes has readable frontmatter; null when there is at least one.
 */
// @tg: implements:: [[openspec:tg-validate#Missing ontology]]
// @tg: implements:: [[cli#Code ontology#Schema folder required]] {since: "2026-12-08"}
function missingOntologyFinding(notes: readonly NoteInput[], folder: string): VaultFinding | null {
  if (notes.some((n) => isSchemaNote(n, folder))) return null;
  const markdown = notes.filter((n) => isSchemaPath(n.path, folder));
  return { code: MISSING_ONTOLOGY, severity: severityOf(MISSING_ONTOLOGY), path: normalizeFolder(folder).replace(/\/$/, '') || '.', line: null, message: noOntologyMessage(folder, markdown) };
}

export interface DiagnosticSources {
  graph: Graph;
  schemas: SchemaSet;
  /** Style diagnostics, which the host builds with its own settings and icon check. */
  style: readonly Diagnostic[];
  embeds?: EmbedIndex | null;
}

/**
 * Every vault diagnostic the plugin lists, apart from lat.md links: edge
 * syntax, schema declarations, schema validation, style and edge embeds.
 */
// @tg: implements:: [[openspec:tg-validate#Same findings as the plugin]] {reviewed: "fp:4a1a33be487e"}
export function vaultDiagnostics(src: DiagnosticSources): Diagnostic[] {
  return [...src.graph.diagnostics(), ...src.schemas.diagnostics, ...validateSchemas(src.graph, src.schemas), ...noteDocumentDiagnostics(src.graph, src.schemas), ...src.style, ...(src.embeds?.warnings(src.graph) ?? [])];
}

export interface ValidateOptions {
  /** Schema folder, default `Types/`. */
  schemaFolder?: string;
  /** Also read plain prose links as `links_to` edges. */
  linkEdges?: boolean;
  /** Also read links in frontmatter properties as edges typed by the property name. */
  frontmatterEdges?: boolean;
  /** Check only the schema notes' declarations. */
  schemaOnly?: boolean;
  iconExists?: IconCheck;
  /** YAML parser for AsciiDoc property blocks; without one a small flat reader is used. */
  parseYaml?: YamlParser;
}

/**
 * Validate parsed vault notes against their schema notes; never changes them.
 * Without schema notes the first finding is a `missing-ontology` error on the
 * schema folder, also with `schemaOnly`.
 */
// @tg: implements:: [[openspec:tg-validate#Validate a vault]] {reviewed: "fp:093c7664f3b5"}
// @tg: implements:: [[openspec:tg-validate#Selecting findings]] {reviewed: "fp:093c7664f3b5"}
// @tg: implements:: [[openspec:tg-validate#Missing ontology]]
export function validateVault(notes: readonly NoteInput[], options: ValidateOptions = {}): VaultFinding[] {
  const folder = options.schemaFolder ?? DEFAULT_SCHEMA_FOLDER;
  const missing = missingOntologyFinding(notes, folder);
  return missing ? [missing, ...vaultFindings(notes, folder, options)] : vaultFindings(notes, folder, options);
}

function vaultFindings(notes: readonly NoteInput[], folder: string, options: ValidateOptions): VaultFinding[] {
  if (options.schemaOnly) {
    const schemaNotes = notes.filter((n) => isSchemaPath(n.path, folder)).map((n) => readSchemaNote(n.path, n.frontmatter));
    return toFindings(schemaSetFromNotes(schemaNotes).diagnostics);
  }
  const paths = notes.map((n) => n.path);
  const graph = new Graph(pathResolver(() => paths), undefined, { linkEdges: options.linkEdges ?? false, frontmatterEdges: options.frontmatterEdges ?? false, parseYaml: options.parseYaml });
  const embeds = new EmbedIndex();
  for (const n of notes) {
    embeds.upsert(n.path, n.text);
    graph.upsertNote(n);
  }
  const schemas = schemasFromGraph(graph, folder);
  // Notes typed with an alias are checked as their primary type, and carry its supertypes.
  graph.setTypeAliases(schemas.aliases);
  graph.setTypeHierarchy(schemas.supertypes);
  const style = styleSourcesFromSchemas(schemas.schemas, options.iconExists, schemas.edgeTypes).diagnostics;
  return toFindings(vaultDiagnostics({ graph, schemas, style, embeds }));
}
