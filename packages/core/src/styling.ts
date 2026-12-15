/**
 * Styled text: text in pieces, each plain or tagged with the style key it is shown in, so output that knows what a
 * word is (a command, a path, an edge type, a property) can color it while its plain text stays the same.
 *
 * Core only names the keys; the CLI maps each key to terminal styles through its themes. Layout and JSON use the
 * plain text (`plain`), and only rendering applies the styles, so colored output strips back to the plain one.
 */

// Style keys, grouped by where they are used; each names a role in the output, and themes give each key its styles.
const GENERIC_STYLE_KEYS = {
  /** Generic: A file path, or a location within a file. */
  location: {},
  /** Generic: A wikilink. */
  wikiLink: {},
  /** Generic: A numeric value that should be highlighted. */
  number: {},
  /** Generic: A block of instructions for the user. */
  instructions: {},
  /** Generic: A summary message, like `Scanned 5 files in 230 ms`. */
  summary: {},
  /** Generic: A diagnostic code. */
  diagnosticCode: {},
  /** Status/Success: A success message, a successful test or similar. */
  success: {},
  /** Status/Error: An error message, a failed test, or similar. */
  error: {},
  /** Status/Warning: A warning message. */
  warning: {},
  /** Status/Muted: A skipped or disabled test. */
  muted: {},
} as const;

const TRACE_STYLE_KEYS = {
  /** Generic: A heading text. */
  heading: {},
} as const;

const ONTOLOGY_STYLE_KEYS = {
  /** Ontology: The `Schema files`, `Types` and `Edge types` headers. */
  header: {},
  /** Ontology: The `properties:`, `elements:` etc. sub-headers. */
  subHeader: {},
  /** Ontology: The description of an element, node type, edge type, property or section. */
  description: {},

  /** Ontology: The `elements:` heading in an ontology. */
  elementHeading: {},
  /** Ontology: The name of an element at its declaration site */
  elementName: {},
  /** Ontology: A reference to an element */
  elementNameRef: {},

  /** Ontology: The `Types` heading in an ontology. */
  nodeTypeHeading: {},
  /** Ontology: The name of a node type at its declaration site */
  nodeType: {},
  /** Ontology: A reference to a node type */
  nodeTypeRef: {},
  /** Ontology: A keyword representing `any` node type. */
  nodeTypeAny: {},

  /** Ontology: The `Edge types` heading in an ontology. */
  edgeTypeHeading: {},
  /** The `edges:` heading in an ontology. */
  edgeHeading: {},
  /** Ontology: The name of an edge type at its declaration site */
  edgeType: {},
  /** Ontology: A reference to an edge type */
  edgeTypeRef: {},

  /** The `properties:` heading in an ontology. */
  propertyHeading: {},
  /** The `attributes:` heading in an ontology. */
  attributeHeading: {},
  /** Ontology: The name of a property. */
  propertyName: {},
  /** Ontology: The type of a property. */
  propertyType: {},
  /** Ontology: A value of a property. */
  propertyValue: {},
  /** Ontology: Keyword marking that a property is required. */
  propertyRequired: {},

  /** Ontology: The `sections:` heading in an ontology. */
  sectionHeading: {},
  /** Ontology: The prefix for a section (i.e. `##`). */
  sectionPrefix: {},
  /** Ontology: The heading for a section. */
  sectionName: {},
} as const;

const DIFF_STYLE_KEYS = {
  /** Diff: The header for a diff */
  diffHeader: {},
  /** Diff: A line added in a diff */
  diffAdded: {},
  /** Diff: The line removed in a diff */
  diffRemoved: {},
  /** Diff: An unchanged context line in a diff; plain unless a theme styles it */
  diffUnchanged: {},
  /** Diff: The header for a diff hunk */
  diffHunk: {}
} as const;

const CLI_STYLE_KEYS = {
  /** Help: A section heading such as `Usage:`, `Options:` or `Commands:`; defaults to `header`. */
  cliHeading: {},
  /** Help: A command or sub-command name, and the `tg ...` path of a usage line. */
  cliCommand: {},
  /** Help: An option name such as `--json` or `-h`. */
  cliFlag: {},
  /** Help: A placeholder that names a value, such as `<path>`, or an argument's name. */
  cliPlaceholder: {},
  /** Help: The default value for an option or argument. */
  cliDefault: {},
  /** Help: A literal value an option or argument takes: each of its choices (`auto|per-type|single`), or a default shown as its value. */
  cliEnum: {},
  /** Help: The name of an additional help topic (`tg help <topic>`) in the lists of `tg help` and `tg help topics`. */
  cliTopic: {},
  /** Help: The `[` and `]` around something optional. */
  cliModifier: {},
  /** Help: The summary of a command, or the description of an option or argument. */
  cliDescription: {},
} as const;

export const STYLE_KEYS = {
  ...GENERIC_STYLE_KEYS,
  ...ONTOLOGY_STYLE_KEYS,
  ...TRACE_STYLE_KEYS,
  ...DIFF_STYLE_KEYS,
  ...CLI_STYLE_KEYS,
} as const;

export type StyleKeys = typeof STYLE_KEYS;

export type StyleKey = keyof typeof STYLE_KEYS;


/** A plain run of text, or a `[style key, text]` pair. */
export type StyledPart = string | readonly [StyleKey, string];

/**
 * Text in pieces: a plain string, or an array of styled parts containing plain text and associated styles. Layout
 * measures the plain text, and only rendering applies the styles, so colored output lines up like plain output and
 * strips back to it.
 */
export type StyledText = string | readonly StyledPart[];

/** Flattens and normalizes a `StyledText` value into an array of styled parts. */
export function parts(text: StyledText): readonly StyledPart[] {
  return Array.isArray(text) ? (text as readonly StyledPart[]) : [text as StyledPart];
}

/** The text of pieces without styles. */
export function plain(pieces: StyledText): string;
export function plain(pieces: StyledText | undefined): string | undefined;
export function plain(pieces: StyledText | undefined): string | undefined {
  return pieces === undefined ? undefined : parts(pieces).map((p) => (typeof p === 'string' ? p : p[1])).join('');
}

/** A value interpolated into `st`: styled text, or a number written as is. */
type Interpolated = StyledText | number;

/**
 * Builds styled text from a template literal: the literal text stays plain, and each interpolated value keeps its
 * styles (`` st`apply it with ${st.flag('--write')}` ``). Without styled values the result is a plain string.
 * The helpers on `st` style one piece each, following the conventions of the CLI output.
 */
function styledTemplate(strings: TemplateStringsArray, ...values: Interpolated[]): StyledText {
  const out: StyledPart[] = [];
  const push = (part: StyledPart) => {
    const last = out[out.length - 1];
    if (typeof part === 'string') {
      if (!part) return;
      if (typeof last === 'string') out[out.length - 1] = last + part;
      else out.push(part);
    } else out.push(part);
  };
  strings.forEach((s, i) => {
    push(s);
    if (i < values.length) {
      const v = values[i]!;
      for (const p of typeof v === 'number' ? [String(v)] : parts(v)) push(p);
    }
  });
  return out.every((p) => typeof p === 'string') ? out.join('') : out;
}

/** Text as one piece in `key`: a one-piece `StyledText`, which a bare `[key, text]` pair is not. */
const piece = (key: StyleKey) => (text: string): StyledPart[] => [[key, text]];

/** Items joined by a separator (`, ` by default), each keeping its styles: a list to interpolate into `st`. */
function join(items: readonly StyledText[], separator: StyledText = ', ', finalSeparator?: StyledText): StyledText {
  return items.flatMap((x, i) => {
    if (i === 0) return [...parts(x)];
    if (i === items.length - 1 && finalSeparator !== undefined) return [...parts(finalSeparator), ...parts(x)];
    return [...parts(separator), ...parts(x)];
  });
}

/**
 * The styled text template tag (`st`) and its helpers, one per convention: a `tg` command, an option (`--write`), a
 * file or folder (`lat.md/`), a wiki link (`[[refs]]`), a literal value or choice (`json`), a default value, a
 * placeholder (`<ref>`), a finding code, an edge type, a type, a help topic, a property, its value and its kind, a document
 * element (`<rule>`) and a section heading. `st.join` joins a list of styled items.
 */
// @tg: implements:: [[openspec:tg-cli#Colored help]]
// @tg: implements:: [[openspec:tg-cli#Colored findings]]
export const st = Object.assign(styledTemplate, {
  cmd: piece('cliCommand'),
  flag: piece('cliFlag'),
  loc: piece('location'),
  link: piece('wikiLink'),
  value: piece('cliEnum'),
  default: piece('cliDefault'),
  placeholder: piece('cliPlaceholder'),
  code: piece('diagnosticCode'),
  edge: piece('edgeTypeRef'),
  type: piece('nodeTypeRef'),
  topic: piece('cliTopic'),
  prop: piece('propertyName'),
  propValue: piece('propertyValue'),
  propType: piece('propertyType'),
  element: piece('elementNameRef'),
  section: piece('sectionName'),
  join,
});

/**
 * A message for a finding or diagnostic: its plain `message`, and its `messageParts` when some piece is styled.
 * Spread it into the finding (`{ code, ...styledMessage(st`…`) }`).
 */
export function styledMessage(text: StyledText): { message: string; messageParts?: StyledPart[] } {
  return typeof text === 'string' ? { message: text } : { message: plain(text), messageParts: [...text] };
}
