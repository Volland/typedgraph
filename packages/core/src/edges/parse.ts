import type { StyledPart } from '../styling.js';
import { parseProps, PropsSyntaxError, type Props, type PropValue } from './props.js';
import { frontmatterClose } from '../schema/frontmatter.js';

export type Sign = 1 | -1;

export interface ParsedEdge {
  /** Edge type with any sign prefix stripped. */
  type: string;
  sign: Sign;
  /** Link path as written, without `#subpath` or `|alias`. */
  target: string;
  subpath: string | null;
  alias: string | null;
  props: Props;
  /** Zero-based line number in the note. */
  line: number;
  /** Nearest preceding heading text, or null at top level. */
  heading: string | null;
  /** True for an edge read from a `<!-- tg:evidence` block. */
  evidence?: true;
}

export interface Diagnostic {
  path: string | null;
  line: number;
  column: number;
  message: string;
  /** Stable finding code such as `edge-syntax` or a TGS diagnostic name; see `severityOf`. */
  code?: string;
  /** `message` as styled pieces, for colored output; absent for plain messages. Never serialized by the CLI. */
  messageParts?: StyledPart[];
}

export interface ParseResult {
  edges: ParsedEdge[];
  diagnostics: Diagnostic[];
}

export interface ParseOptions {
  /** Also turn plain links in prose into untyped `links_to` edges, as OKF consumers read them. */
  linkEdges?: boolean;
  /**
   * Also turn links in frontmatter property values into edges typed by the property name, so
   * `requirement: "[[Login]]"` reads as `requirement:: [[Login]]`. See `frontmatterEdges`.
   */
  frontmatterEdges?: boolean;
}

/** Edge type given to plain links when link edges are on. */
export const LINK_EDGE_TYPE = 'links_to';

/** An edge type name as an edge line can carry it: a letter or `_`, then letters, digits, `_` or `-`. */
const EDGE_TYPE = '[\\p{L}_][\\p{L}\\p{N}_-]*';
const EDGE_TYPE_NAME = new RegExp(`^${EDGE_TYPE}$`, 'u');
// Optional list marker or blockquote, optional sign, type, `::`, then the value.
const EDGE_LINE = new RegExp(`^\\s*(?:(?:[-*+]|\\d+[.)])\\s+|>\\s*)*([+-]?)(${EDGE_TYPE})::\\s*(.*)$`, 'u');

/** True when an edge line can carry `name` as its type, so `name:: [[X]]` is an edge of that type. */
export function isEdgeTypeName(name: string): boolean {
  return EDGE_TYPE_NAME.test(name);
}
const LINK = /\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/y;
// `[text](dest)` or `[text](<dest with spaces>)`, with an optional title.
const MD_LINK = /\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/y;
const PROSE_LINK = /(!?)(?:\[\[([^\]|#\r\n]*)(?:#([^\]|\r\n]*))?(?:\|([^\]\r\n]*))?\]\]|\[((?:[^[\]\r\n]|\[[^\]\r\n]*\])*)\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
const INLINE_CODE = /(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const COMMENT_OPEN = /^\s*<!--/;
/** The HTML comment whose edge lines tg reads: `<!-- tg:evidence`, which `lat check` and Markdown renderers ignore. */
export const EVIDENCE_OPEN = /^\s*<!--\s*tg:evidence\b/;

/**
 * Extract typed, signed edges from a note body.
 *
 * Recognized form: `[+-]?type:: [[Target]] {props}`; several comma-separated
 * links share the type and props. Lines in fenced code or frontmatter are skipped.
 */
// @lat: [[edge-syntax#Inline edge form]]
// @tg: implements:: [[openspec:edge-parsing#Inline edge form]]
// @tg: implements:: [[openspec:edge-parsing#Links in property values]]
// @tg: implements:: [[openspec:edge-parsing#Malformed property blocks]]
// @tg: implements:: [[openspec:edge-parsing#Markdown link targets]]
// @tg: implements:: [[openspec:edge-parsing#Non-edge text is ignored]]
// @tg: implements:: [[openspec:edge-parsing#Sign prefix]]
// @tg: implements:: [[openspec:edge-parsing#Source heading is recorded]]
// @tg: implements:: [[openspec:edge-parsing#Weight is independent of sign]]
export function parseEdges(text: string, path: string | null = null, options: ParseOptions = {}): ParseResult {
  const edges: ParsedEdge[] = [];
  const diagnostics: Diagnostic[] = [];
  const lines = text.split(/\r?\n/);

  let fence: string | null = null;
  let heading: string | null = null;
  let start = 0;
  // Inside an HTML comment: 'evidence' for a `<!-- tg:evidence` block, whose edge lines are read; 'other' otherwise.
  let comment: 'evidence' | 'other' | null = null;

  // Skip YAML frontmatter.
  const fmClose = frontmatterClose(lines);
  if (fmClose > 0) start = fmClose + 1;

  for (let n = start; n < lines.length; n++) {
    const line = lines[n]!;

    const f = FENCE.exec(line);
    if (f) {
      if (fence === null) fence = f[1]!;
      else if (f[1] === fence) fence = null;
      continue;
    }
    if (fence !== null) continue;

    // Links in HTML comments are ignored, as lat.md ignores them, except the edge lines of an evidence block.
    let body = line;
    if (comment === null && COMMENT_OPEN.test(line)) {
      comment = EVIDENCE_OPEN.test(line) ? 'evidence' : 'other';
      body = line.replace(comment === 'evidence' ? EVIDENCE_OPEN : COMMENT_OPEN, '');
    }
    if (comment !== null) {
      const close = body.indexOf('-->');
      const inside = close === -1 ? body : body.slice(0, close);
      const kind = comment;
      if (close !== -1) comment = null;
      if (kind === 'other') continue;
      const m = EDGE_LINE.exec(inside);
      const links = m ? scanLinks(m[3]!, path) : null;
      if (!m || !links || links.links.length === 0) continue;
      const value = m[3]!;
      let props: Props = {};
      const rest = value.slice(links.end).trimStart();
      if (rest.startsWith('{')) {
        try {
          props = parseProps(rest).props;
        } catch (err) {
          if (!(err instanceof PropsSyntaxError)) throw err;
          diagnostics.push({ path, line: n, column: line.indexOf(rest) + err.offset, message: `Malformed edge property block: ${err.message}`, code: 'edge-syntax' });
        }
      }
      for (const link of links.links) edges.push({ type: m[2]!, sign: m[1] === '-' ? -1 : 1, ...link, props: { ...props }, line: n, heading, evidence: true });
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      heading = h[2]!;
      continue;
    }

    const m = EDGE_LINE.exec(line);
    const links = m ? scanLinks(m[3]!, path) : null;
    if (!m || !links || links.links.length === 0) {
      if (options.linkEdges) edges.push(...proseLinks(line, path, n, heading));
      continue;
    }

    const [, signChar, type, value] = m as unknown as [string, string, string, string];
    const valueStart = line.length - value.length;

    let props: Props = {};
    let rest = value.slice(links.end).trimStart();
    if (rest.startsWith('{')) {
      const restOffset = value.length - rest.length;
      try {
        props = parseProps(rest).props;
      } catch (err) {
        if (!(err instanceof PropsSyntaxError)) throw err;
        diagnostics.push({
          path,
          line: n,
          column: valueStart + restOffset + err.offset,
          message: `Malformed edge property block: ${err.message}`,
          code: 'edge-syntax',
        });
      }
    }

    // @lat: [[edge-syntax#Sign]]
    const sign: Sign = signChar === '-' ? -1 : 1;
    for (const link of links.links) {
      edges.push({ type, sign, ...link, props: { ...props }, line: n, heading });
    }
  }

  return { edges, diagnostics };
}

type LinkParts = Pick<ParsedEdge, 'target' | 'subpath' | 'alias'>;

function scanLinks(value: string, path: string | null): {
  links: LinkParts[];
  end: number;
} {
  const links: LinkParts[] = [];
  let i = 0;
  for (;;) {
    while (value[i] === ' ' || value[i] === '\t') i++;
    LINK.lastIndex = i;
    MD_LINK.lastIndex = i;
    const m = LINK.exec(value);
    if (m) {
      const target = m[1]!.trim();
      if (target) links.push({ target, subpath: m[2]?.trim() || null, alias: m[3]?.trim() || null });
      i = LINK.lastIndex;
    } else {
      const md = MD_LINK.exec(value);
      if (!md) break;
      const link = markdownTarget(md[2]!, path);
      if (link) links.push({ ...link, alias: md[1]!.trim() || null });
      i = MD_LINK.lastIndex;
    }
    let j = i;
    while (value[j] === ' ' || value[j] === '\t') j++;
    if (value[j] !== ',') break;
    i = j + 1;
  }
  return { links, end: i };
}

/** Properties whose links never become edges: Obsidian's own and the note's type. */
export const FRONTMATTER_EDGE_SKIP: ReadonlySet<string> = new Set(['tags', 'aliases', 'cssclasses', 'type', 'types']);

/**
 * Edges for the links in a note's frontmatter: each property whose value is, or lists, a wikilink
 * or markdown link yields one edge per link, typed by the property name and recorded at line 0
 * with no heading. Values without links (text, numbers, `[[]]` placeholders) yield nothing, and
 * so do `tags`, `aliases`, `cssclasses`, `type` and `types`.
 *
 * A mapping in the value, or in its list, is an edge with properties: its `_` key, or failing that
 * the key named like the property, holds the target link or links, and every other key is an edge
 * property. A mapping with neither key is ordinary data and yields nothing. A target that holds no
 * link, and an edge property whose value is a mapping, are reported to `diagnostics` and skipped.
 */
// @lat: [[edge-syntax#Frontmatter edges]]
// @tg: implements:: [[openspec:edge-parsing#Frontmatter link edges]]
export function frontmatterEdges(frontmatter: Record<string, unknown> | null | undefined, path: string | null = null, diagnostics: Diagnostic[] = []): ParsedEdge[] {
  const edges: ParsedEdge[] = [];
  for (const [type, value] of Object.entries(frontmatter ?? {})) {
    if (FRONTMATTER_EDGE_SKIP.has(type)) continue;
    for (const v of Array.isArray(value) ? value.flat(Infinity) : [value]) {
      if (typeof v === 'string') {
        for (const link of scanLinks(v, path).links) edges.push({ type, sign: 1, ...link, props: {}, line: 0, heading: null });
      } else if (isMapping(v)) {
        edges.push(...frontmatterEdgeEntry(type, v, path, diagnostics));
      }
    }
  }
  return edges;
}

const isMapping = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** The edges of one frontmatter mapping such as `{works_at: "[[Acme]]", role: engineer}`, all sharing its properties. */
// @lat: [[edge-syntax#Frontmatter edges#Edge properties in frontmatter]]
// @tg: implements:: [[openspec:edge-parsing#Frontmatter edge properties]]
function frontmatterEdgeEntry(type: string, entry: Record<string, unknown>, path: string | null, diagnostics: Diagnostic[]): ParsedEdge[] {
  const report = (message: string) => diagnostics.push({ path, line: 0, column: 0, message, code: 'edge-syntax' });
  // `_` names the target even when a property shares the edge type's name.
  const targetKey = '_' in entry ? '_' : type in entry ? type : null;
  // Without one it is an ordinary structured property, such as a schema note's `edgeTypes`.
  if (targetKey === null) return [];
  const raw = entry[targetKey];
  const links = (Array.isArray(raw) ? raw.flat(Infinity) : [raw]).flatMap((t) => (typeof t === 'string' ? scanLinks(t, path).links : []));
  if (!links.length) {
    report(`Frontmatter edge '${type}' has no link in \`${targetKey}\`; it declares no edge`);
    return [];
  }
  const props: Props = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key === targetKey || value === undefined) continue;
    const prop = propValue(value);
    if (prop === undefined) report(`Frontmatter edge '${type}' property '${key}' is a mapping; edge properties hold text, numbers, booleans and lists, so it is dropped`);
    else props[key] = prop;
  }
  return links.map((link) => ({ type, sign: 1 as Sign, ...link, props: { ...props }, line: 0, heading: null }));
}

/** A YAML value as an edge property value; undefined for mappings, which edge properties cannot hold. */
function propValue(v: unknown): PropValue | undefined {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString().replace(/T00:00:00\.000Z$/, '');
  if (Array.isArray(v)) {
    const out: PropValue[] = [];
    for (const item of v) {
      const p = propValue(item);
      if (p === undefined) return undefined;
      out.push(p);
    }
    return out;
  }
  return undefined;
}

/**
 * Normalize a markdown link destination to a vault path with `.md`: percent
 * escapes decoded, `#anchor` split off, `./` and `../` resolved against the
 * source note's folder, a leading `/` meaning the vault root. Null for URLs
 * with a scheme, pure anchors and links to files that are not notes.
 */
// @lat: [[edge-syntax#Markdown link targets]]
// @tg: implements:: [[openspec:edge-parsing#Markdown link targets]]
export function markdownTarget(dest: string, sourcePath: string | null): { target: string; subpath: string | null } | null {
  let raw = dest.trim();
  if (raw.startsWith('<') && raw.endsWith('>')) raw = raw.slice(1, -1).trim();
  if (!raw || SCHEME.test(raw)) return null;
  const hash = raw.indexOf('#');
  const pathPart = hash === -1 ? raw : raw.slice(0, hash);
  const anchor = hash === -1 ? null : raw.slice(hash + 1);
  if (!pathPart || pathPart.endsWith('/')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    decoded = pathPart;
  }
  const base = decoded.slice(decoded.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot > 0 && !['.md', '.adoc'].includes(base.slice(dot).toLowerCase())) return null;
  const segments: string[] = [];
  if (!decoded.startsWith('/') && sourcePath?.includes('/')) segments.push(...sourcePath.slice(0, sourcePath.lastIndexOf('/')).split('/'));
  for (const seg of decoded.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') segments.pop();
    else segments.push(seg);
  }
  if (!segments.length) return null;
  const target = segments.join('/');
  let sub: string | null = null;
  if (anchor) {
    try {
      sub = decodeURIComponent(anchor).trim() || null;
    } catch {
      sub = anchor.trim() || null;
    }
  }
  return { target: dot > 0 ? target : `${target}.md`, subpath: sub };
}

/** Plain wikilinks and markdown links to notes in a prose line, as untyped edges; images and code spans are skipped. */
// @lat: [[graph-model#Plain link edges]]
// @tg: implements:: [[openspec:graph-model#Plain link edges]]
function proseLinks(line: string, path: string | null, n: number, heading: string | null): ParsedEdge[] {
  const text = line.replace(INLINE_CODE, (c) => ' '.repeat(c.length));
  const out: ParsedEdge[] = [];
  for (const m of text.matchAll(PROSE_LINK)) {
    if (m[1]) continue;
    let link: LinkParts | null = null;
    if (m[5] === undefined) {
      const target = m[2]?.trim();
      if (target) link = { target, subpath: m[3]?.trim() || null, alias: m[4]?.trim() || null };
    } else {
      const t = markdownTarget(m[6]!, path);
      if (t) link = { ...t, alias: m[5].trim() || null };
    }
    if (link) out.push({ type: LINK_EDGE_TYPE, sign: 1, ...link, props: {}, line: n, heading });
  }
  return out;
}
