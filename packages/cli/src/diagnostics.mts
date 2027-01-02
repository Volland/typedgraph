import { MAX_LEADING_LENGTH, type FindingKind, type OkfFindingKind } from '@typedgraph/core';
import type { OntologyFinding } from './commands/ontology.mjs';
import { DRIFT_RULES, type DriftCode } from './drift.mjs';
import type { RoleFindingKind } from './roles.mjs';
import type { ReviewCode } from './review.mjs';
import { st, type StyledText } from './cli/styling.mjs';

/**
 * The finding codes of every command that reports findings, each with what it means. Each table is typed by the
 * command's own code type, so a new code without a description does not compile; `tg help diagnostics` lists them
 * all, and SARIF output takes its rule descriptions from here.
 */

/** `tg check`: the `kind` of each finding in `--json` output. */
export const CHECK_DIAGNOSTICS: Record<FindingKind, StyledText> = {
  link: st`A wiki link in a lat.md file, or an entry of a frontmatter list, reaches no section, element, file or spec; or ${st.loc('.tg/config.json')} is broken`,
  'code-ref': 'An @lat comment reaches no section, or a section that requires a code mention has none',
  annotation: 'An @tg comment reaches no section, element, requirement or code symbol',
  index: st`A folder of ${st.loc('lat.md/')} lacks its index file, the index misses entries or lists files that do not exist, or a file is not markdown`,
  section: `A section has no leading paragraph, or one longer than ${MAX_LEADING_LENGTH} characters`,
  element: 'An element id is used twice in one file, so links reach only the first',
  evidence: st`A ${st.value('session:')} link outside a ${st.value('<!-- tg:evidence -->')} block, an evidence line that is not a session anchor, or one whose quote is missing or longer than 200 characters`,
};

/** `tg ontology check`: the `kind` of each finding in `--json` output. */
export const ONTOLOGY_DIAGNOSTICS: Record<OntologyFinding['kind'] | RoleFindingKind | 'missing-ontology', string> = {
  'missing-ontology': 'No ontology declared: the schema folder is missing or holds no schema notes',
  'abstract-type': 'A document is typed with an abstract type, which is only for inheritance',
  'unknown-type': 'A document, or a schema declaration, names a type the ontology does not declare',
  'unknown-edge': 'A typed edge uses an edge type the ontology does not declare',
  'inverse-mismatch': 'The two ends of one inverse or symmetric edge are both written, and disagree',
  'wrong-source': 'A typed edge starts at a type its edge type does not allow',
  'wrong-target': 'A typed edge ends at a type its edge type does not allow',
  'undeclared-property': 'A typed edge carries a property its edge type does not declare',
  'value-not-allowed': 'An edge property has a value its edge type does not allow',
  'missing-element': 'A section has no element of a kind its type requires',
  'too-many-elements': 'A section has more than one element of a kind its type allows once',
  'missing-attribute': 'An element lacks an attribute its declaration requires',
  'attribute-value-not-allowed': 'An element attribute has a value its declaration does not allow',
  'unclosed-element': 'An element is never closed, so it holds no text',
  'missing-section': 'A document has no heading its type requires',
  'role-invalid': 'A role of the config has an unknown or invalid key, or a query that fails or returns something other than nodes',
  'role-unknown-name': 'A role names a type or edge type that neither the ontology nor the graph has',
  'role-empty': 'A role sees no section, requirement or scenario, though the project has some of every type its queries name',
};

/** `tg okf check` and `tg export --format okf`: the `kind` of each finding in `--json` output. */
export const OKF_DIAGNOSTICS: Record<OkfFindingKind, StyledText> = {
  'missing-frontmatter': 'A concept has no YAML frontmatter block',
  'invalid-frontmatter': 'The frontmatter of a concept is not valid YAML, or not a mapping of keys',
  'missing-type': 'The frontmatter has no non-empty type',
  'type-not-string': 'The type is a list instead of a single string',
  'index-frontmatter': st`An index.md below the bundle root has frontmatter, or the root one declares more than ${st.value('okf_version')}`,
  'log-date': 'A date heading of a log is not YYYY-MM-DD',
  'broken-link': 'A markdown link does not resolve in the bundle (warning)',
  wikilink: st`A ${st.link('[[wiki link]]')}, which OKF consumers do not follow (warning)`,
  'missing-description': 'A concept has no description, which index files and search snippets use (warning)',
  'legacy-timestamp': 'A concept records timestamp, which is OKF v0.1, without generated (warning)',
};

/**
 * `tg validate`: the code of each finding, as text and SARIF output show it and `--only` and `--ignore` take it; the
 * descriptions start with the TGS specification's diagnostics table, and SARIF rules use them.
 */
export const VALIDATE_DIAGNOSTICS: Record<string, string> = {
  'invalid-declaration': 'A schema key has a value of the wrong shape',
  'invalid-name': 'A type name that is not a plain name, or an edge type or inverse name that edge lines cannot carry',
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
  'frontmatter-yaml': 'The frontmatter of a Markdown note or the leading comment block of an AsciiDoc note is not a valid YAML mapping',
  'missing-ontology': 'No ontology declared: the schema folder is missing or holds no schema notes',
  'invalid-config': 'The .tg/config.json of the vault is not valid JSON or has an invalid key, so defaults were used in its place',
  // Beyond the TGS table: type inheritance, type names, edge notes, annotations and the document structure of a type.
  'unknown-base-type': 'A type\'s is names a type that is not declared; ignored',
  'inheritance-cycle': 'A type\'s is names the type itself, or a type that inherits from it; ignored',
  'property-conflict': 'A property is declared or inherited with two different kinds',
  'abstract-type': 'A note is typed with an abstract type; use one of its subtypes',
  'unknown-type': 'A declaration names a type that is not declared',
  'type-alias': 'A declaration names a type by an alias instead of its primary name',
  'edge-note': 'An edge note lacks a key it needs and declares no edge, or a link points at an edge note',
  annotation: 'An @tg annotation is not followed by a declaration, so it attaches to the file',
  'missing-element': ONTOLOGY_DIAGNOSTICS['missing-element'],
  'too-many-elements': ONTOLOGY_DIAGNOSTICS['too-many-elements'],
  'missing-attribute': ONTOLOGY_DIAGNOSTICS['missing-attribute'],
  'attribute-value-not-allowed': ONTOLOGY_DIAGNOSTICS['attribute-value-not-allowed'],
  'unclosed-element': ONTOLOGY_DIAGNOSTICS['unclosed-element'],
  'missing-section': ONTOLOGY_DIAGNOSTICS['missing-section'],
};

/** `tg drift`: the code of each finding, as text, JSON and SARIF output show it. */
export const DRIFT_DIAGNOSTICS: Record<DriftCode, string> = DRIFT_RULES;

/** `tg review`: the codes it adds to those of `tg drift`, whose findings it also reports. */
export const REVIEW_DIAGNOSTICS: Record<Exclude<ReviewCode, DriftCode>, StyledText> = {
  'decided-by-unapproved': st`A ${st.edge('decided_by')} edge the diff adds names a person who has not approved the change (an error with ${st.flag('--approvers')}, else a warning)`,
  'decided-by-no-handle': st`A ${st.edge('decided_by')} edge the diff adds names a person whose section gives no @login to check an approval against (warning)`,
  'coverage-lost': 'The diff removes the last implements edge of a requirement (error) or of a decision or other section (warning)',
};

/** `tg record` and `tg link`: the kinds they add to those of `tg check` and `tg ontology check` on the files they write. */
export const WRITE_DIAGNOSTICS: Record<'unknown-type' | 'duplicate-title' | 'stale-base', string> = {
  'unknown-type': 'The type to record is not in the ontology',
  'duplicate-title': 'The file already has a section with the title to record',
  'stale-base': 'A file changed since the dry run that planned the write; run it again',
};

/**
 * Every command's finding codes, as `tg help diagnostics` lists them: the commands that report them, how the codes
 * show, and the codes.
 */
export const DIAGNOSTICS: readonly { title: string; codes: Record<string, StyledText> }[] = [
  { title: 'tg check', codes: CHECK_DIAGNOSTICS },
  { title: 'tg ontology check (usable with --only and --ignore)', codes: ONTOLOGY_DIAGNOSTICS },
  { title: 'tg okf check and tg export --format okf', codes: OKF_DIAGNOSTICS },
  { title: 'tg validate (usable with --only and --ignore)', codes: VALIDATE_DIAGNOSTICS },
  { title: 'tg drift', codes: DRIFT_DIAGNOSTICS },
  { title: 'tg review (plus the codes of tg drift)', codes: REVIEW_DIAGNOSTICS },
  { title: 'tg record, tg link and tg unlink (plus the kinds of tg check and tg ontology check)', codes: WRITE_DIAGNOSTICS },
];
