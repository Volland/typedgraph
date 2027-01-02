/** What the server sends to the pages. Every `html` field is rendered by `markdown.mts`, which escapes raw HTML. */

/** What can be left out besides the OpenSpec files. */
export type Area = 'code' | 'test' | 'docs';
/** `off` leaves everything out, `stats` keeps only counts, `full` shows names and text. */
export type Level = 'off' | 'stats' | 'full';
export type Show = Record<Area, Level>;

/** A place in a source file that carries links: a comment run above a declaration, a test or nothing. */
export interface Place {
  file: string;
  /** 1-based line of the annotation. */
  line: number;
  /** The declaration, the test's name, or the file's name. */
  title: string;
  /** True when `title` is a test's name rather than a symbol. */
  test: boolean;
  /** What is declared, such as `function`; null for a test and for a place without a declaration. */
  kind: string | null;
}

export interface RequirementItem {
  id: string;
  name: string;
  /** Set for a requirement of an unarchived change, also for its new version of an active requirement. */
  change: string | null;
  /** Has implementing code; null when code is left out. */
  code: boolean | null;
  /** Every scenario has a test; null when tests are left out. */
  tested: boolean | null;
  /** Places in code; null when code is left out. */
  places: number | null;
  scenarios: number;
  /** Null when tests are left out. */
  testedScenarios: number | null;
}

export interface Totals {
  requirements: number;
  /** Code linked and every scenario tested. An area that is left out is not asked for. */
  complete: number;
  codeOnly: number;
  testsOnly: number;
  neither: number;
  scenarios: number;
  /** Null when tests are left out. */
  testedScenarios: number | null;
}

export interface Capability {
  name: string;
  /** The first paragraph of its purpose, as plain text; empty when its spec has none. */
  purpose: string;
  /** Active requirements only. */
  totals: Totals;
  /** Active requirements, then pending ones. */
  items: RequirementItem[];
}

/** A requirement in the list of its capability's page. */
export interface ListedRequirement extends RequirementItem {
  /** The first paragraph of its text, plain but for its `code`. */
  about: string;
}

/** What the page of a capability shows: its spec as a whole. */
export interface CapabilityView {
  id: string;
  name: string;
  /** Its spec, or that of a change while it has none of its own. */
  file: string;
  /** Its purpose. */
  html: string;
  /** Active requirements, then those that changes add. */
  requirements: ListedRequirement[];
  /** Docs files that name it and sections that link to one of its requirements, each with how it was found. */
  intent: (SectionLink & { how: string[] })[];
  /** How many `intent` holds, or would hold; null when the docs are left out. */
  explained: number | null;
}

export interface Change {
  name: string;
  added: RequirementItem[];
  modified: RequirementItem[];
  /** Active requirements it removes or renames. */
  removed: RequirementItem[];
}

export interface DocFile {
  file: string;
  /** The first section's id. */
  id: string;
  title: string;
  sections: { id: string; title: string; depth: number }[];
}

export interface Index {
  project: string;
  show: Show;
  docsDir: string;
  /** Changes whenever the files do. */
  stamp: number;
  /** Why the files could not be read last time; the rest is then the last good content. */
  error: string | null;
  totals: Totals;
  capabilities: Capability[];
  changes: Change[];
  /** Empty unless docs are shown in full. */
  docs: DocFile[];
}

export interface Scenario {
  id: string;
  name: string;
  file: string;
  line: number;
  /** WHEN, THEN and AND steps in order; null when it is not written that way. */
  steps: { word: string; html: string }[] | null;
  html: string;
  /** Tests that can be read. */
  tests: Place[];
  /** All tests; null when tests are left out. */
  testCount: number | null;
  /** The change that adds it to an active requirement. */
  change: string | null;
}

export interface SectionLink {
  id: string;
  title: string;
  /** Titles above it, the file's first. */
  path: string[];
  file: string;
  line: number;
  summary: string;
  types: string[];
}

/** A piece of a sentence: plain, the link it is quoted for, or code. */
export interface QuotePart {
  text: string;
  as: 'text' | 'link' | 'code';
}

export interface IntentLink extends SectionLink {
  direct: boolean;
  /** Declarations that implement both, as far as they can be read. */
  through: string[];
}

export interface Requirement {
  id: string;
  name: string;
  capability: string;
  file: string;
  line: number;
  /** The change this version belongs to; null for an active requirement. */
  change: string | null;
  /** True when `change` replaces an active requirement of the same id. */
  replacesActive: boolean;
  html: string;
  scenarios: Scenario[];
  /** Tests that verify the requirement as a whole, as far as they can be read. */
  tests: Place[];
  testCount: number | null;
  /** Code that can be read. */
  code: Place[];
  /** All places in code; null when code is left out. */
  codeCount: number | null;
  other: { type: string; place: Place }[];
  intent: IntentLink[];
  /** Docs files whose frontmatter names it, then those that name only the capability. */
  files: SectionLink[];
  capabilityFiles: SectionLink[];
  /** Sections and files that explain it; null when docs are left out. */
  explained: number | null;
  changedBy: { change: string; kind: 'modifies' | 'removes' }[];
  /** The comment to put above code that implements it; null unless code is shown in full. */
  annotation: string | null;
}

export interface Doc {
  section: SectionLink;
  parents: { id: string; title: string }[];
  html: string;
  children: SectionLink[];
  /** Capabilities the file's frontmatter names, for its first section. */
  capabilities: string[];
  requirements: { id: string; name: string; capability: string; change: string | null; direct: boolean; through: string[] }[];
  code: { type: string; place: Place }[];
  tests: { type: string; place: Place }[];
  /** All places, also those that cannot be read; null when the area is left out. */
  codeCount: number | null;
  testCount: number | null;
  /** `how` says what each link means, such as `Motivated by this section (primary)`; `quote` is the text around the first link. */
  backlinks: (SectionLink & { how: string[]; quote: QuotePart[] })[];
}

export interface SourceLine {
  line: number;
  /** Colored, with everything from the file escaped. */
  html: string;
}

/** A whole Markdown file, and the lines of the requirement or section that is shown. */
export interface MarkdownFile {
  file: string;
  from: number;
  to: number;
  lines: SourceLine[];
}

export interface WordUse {
  word: string;
  /** The section the word list names for it. */
  explained: SectionLink | null;
  /** Other sections with the word in their title. */
  titled: SectionLink[];
  requirements: (RequirementItem & { capability: string })[];
  /** Sections that use it in their text; test specs are left out. */
  sections: SectionLink[];
}

export interface Source {
  file: string;
  line: number;
  title: string;
  /** What the title names, for its icon. */
  what: What;
  /** Lines with their numbers; an excerpt, or the whole file when asked for. */
  lines: SourceLine[];
  /** True when the file has more lines than these. */
  more: boolean;
  /** Prose wraps, code does not. */
  prose: boolean;
  /** Lines that carry links. */
  marked: number[];
  /** What is linked from the same place, or from the whole file when it is shown. */
  links: { type: string; kind: 'requirement' | 'scenario' | 'section'; id: string; title: string; context: string; /** Of a section. */ types: string[] }[];
  /** What is declared at the line, and the comment above it; null for a file and for lines without a declaration. */
  declares: Declared | null;
}

export interface Declared {
  /** Such as `function`, or `test`. */
  kind: string;
  /** The first paragraph of the comment above it, as plain text. */
  about: string;
  /** Its first and last line; null for a test, whose end is not known. */
  lines: [number, number] | null;
}

type SourceLinks = Source['links'];

/** Everything the pages show of a file, from which `source.ts` takes each excerpt. */
export interface FileView {
  file: string;
  prose: boolean;
  /** Every line as HTML. */
  lines: string[];
  /** Comment runs with links: their lines, and the end of the declaration below (0 without one). */
  places: { lines: number[]; end: number; title: string; what: What; links: SourceLinks; declares: Declared | null }[];
  /** Every declaration by its first line. */
  symbols: Record<number, Declared>;
  /** Sections of a docs file, in order. */
  sections: { from: number; to: number; title: string; what: What; links: SourceLinks }[];
  /** What the whole file links to. */
  links: SourceLinks;
  /** Last line of each heading's block in a Markdown or AsciiDoc file; null for other files. */
  blocks: Record<number, number> | null;
}

export type SearchPart = 'Design docs' | 'Requirements' | 'Code' | 'Tests';

/** What something is, as in the search. */
export type What = Pick<SearchHit, 'kind' | 'of'>;

export interface SearchHit {
  part: SearchPart;
  kind: 'requirement' | 'scenario' | 'section' | 'file' | 'symbol' | 'test';
  /** A section's type, or what a symbol declares. */
  of: string | null;
  title: string;
  context: string;
  href: string;
}

/** A piece of a passage; `found` when it is a word of the query. */
export interface TextPart {
  text: string;
  found: boolean;
}

/** Found in the text, with the place around the words. */
export interface TextHit extends SearchHit {
  text: TextPart[];
}

/** The results in the text stand below those by name. */
export const IN_TEXT = 'In the text';

export interface SearchGroup {
  name: SearchPart | typeof IN_TEXT;
  /** How many match; `hits` are the best of them. */
  found: number;
  hits: (SearchHit | TextHit)[];
}

export interface Problem {
  error: string;
  suggestion?: { id: string; title: string } | null;
}

/** An answer, or why there is none. */
export type Answer<T> = { ok: T } | { missing: Problem };
