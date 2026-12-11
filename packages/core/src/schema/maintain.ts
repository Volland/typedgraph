import type { YamlParser } from '../asciidoc/meta.js';
import { frontmatterEdges } from '../edges/parse.js';
import { parseProps, type Props, type PropValue } from '../edges/props.js';
import { titleOf, type Graph } from '../graph/graph.js';
import { canonicalType, canonicalView, edgeSemantics, isPlain, nameFrom } from './inverse.js';
import type { SchemaSet } from './schema.js';

/** Where a missing inverse side is written in the other note. */
export type InversePlacement = 'heading' | 'end' | 'frontmatter';
/** Which end is the source of truth: the end written with the declared name, or the end in the more recently modified note. */
export type SourceOfTruth = 'declared' | 'last-edited';
/**
 * How a lone end (an edge written at one end only) is treated: `keep` always completes it; `declared`
 * and `last-edited` mirror deletions, judging by that source of truth whether it is new or left over.
 */
export type DeletionPolicy = 'keep' | SourceOfTruth;

export interface InverseSyncOptions {
  /** Default `heading`. */
  placement?: InversePlacement;
  /** Heading the `heading` placement writes under, created at the end of the note when missing; default `Relations`. */
  heading?: string;
  /** Whose properties are kept when the two ends of one edge differ; default `declared`. */
  propertyWinner?: SourceOfTruth;
  /**
   * Default `keep`: lone ends are always completed and nothing is removed. `declared` or `last-edited`
   * mirror deletions: that source of truth decides whether a lone end is new (its other end is added)
   * or left over from a deleted edge (it is removed).
   */
  deletionWinner?: DeletionPolicy;
  /** Modification time of a note, for `last-edited`; null when unknown. */
  mtime?: (path: string) => number | null;
  /** Only act on edges written in these notes (and on maintainer lines that mirror them), e.g. the note just saved. */
  only?: ReadonlySet<string>;
}

export const DEFAULT_INVERSE_HEADING = 'Relations';

/** One edit to a note, made on the text it was planned from. */
export type InverseEdit =
  | { op: 'replace'; line: number; expect: string; text: string }
  | { op: 'remove'; line: number; expect: string }
  /**
   * Rewrite entry `index` of the frontmatter property `key` (see `frontmatterEntries`) as an edge to
   * `link` with `props`, provided its YAML is still `expect`. Entries keep their count, so several
   * rewrites of one property apply in the same run.
   */
  | { op: 'rewrite'; key: string; index: number; expect: string; link: string; props: Props }
  | { op: 'append'; placement: 'heading' | 'end'; heading: string; text: string }
  /** Add the edge to the frontmatter property `key`: a plain link without properties, otherwise a mapping (see `frontmatterItem`). */
  | { op: 'frontmatter'; key: string; link: string; props: Props };

/** What a sync does, or would do, for people to read. */
export interface InverseAction {
  kind: 'add' | 'update' | 'remove' | 'skip';
  /** The note that changes, or that would. */
  path: string;
  /** 0-based line in `path` for `update` and `remove`. */
  line: number | null;
  /** The line written, or the reason for a skip. */
  text: string;
  /** The edge that causes it: where it is written, 0-based line. */
  cause: { path: string; line: number };
}

export interface InversePlan {
  actions: InverseAction[];
  /** Edits per note path, to apply with {@link applyInverseEdits}. */
  edits: Map<string, InverseEdit[]>;
}

const isNotePath = (p: string) => p.endsWith('.md') && !p.includes('#');

/**
 * Plan how to keep both ends of inverse and symmetric edges written (TGS 0.7): add the missing end of
 * each edge to the note at its other end and rewrite the properties of the end that loses a mismatch.
 * With `deletionWinner` other than `keep`, a lone end that rule finds left over is removed instead: under
 * `declared`, an end written with the inverse name (its declared end was deleted); under `last-edited`,
 * an end whose other note changed after its own. Only Markdown notes take part; edge notes, sections,
 * stubs and AsciiDoc notes are skipped. Nothing is written here.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]]
export function planInverseSync(graph: Graph, set: SchemaSet, text: (path: string) => string | null, opts: InverseSyncOptions = {}): InversePlan {
  const plan: InversePlan = { actions: [], edits: new Map() };
  const sem = edgeSemantics(set);
  if (isPlain(sem)) return plan;
  const placement = opts.placement ?? 'heading';
  const heading = opts.heading?.trim() || DEFAULT_INVERSE_HEADING;
  const propertyWinner = opts.propertyWinner ?? 'declared';
  const deletionWinner = opts.deletionWinner ?? 'keep';
  const inScope = (p: string) => !opts.only || opts.only.has(p);
  const edit = (path: string, e: InverseEdit) => (plan.edits.get(path) ?? plan.edits.set(path, []).get(path)!).push(e);
  const act = (a: InverseAction) => plan.actions.push(a);

  const lines = new Map<string, string[]>();
  const lineOf = (path: string, n: number): string | null => {
    if (!lines.has(path)) lines.set(path, text(path)?.split(/\r?\n/) ?? []);
    return lines.get(path)![n] ?? null;
  };

  // The two written ends of each merged edge.
  const view = canonicalView(graph, set);
  const partner = new Map<string, string>();
  const declaredSide = new Set<string>();
  for (const v of view.edges()) {
    const other = v.merged?.[0];
    if (!other) continue;
    partner.set(v.id, other);
    partner.set(other, v.id);
    declaredSide.add(v.id);
  }

  const titles = new Map<string, number>();
  for (const n of graph.nodes()) if (!n.stub) titles.set(titleOf(n.id).toLowerCase(), (titles.get(titleOf(n.id).toLowerCase()) ?? 0) + 1);
  const linkTo = (path: string) => (titles.get(titleOf(path).toLowerCase()) === 1 ? titleOf(path) : path.replace(/\.md$/, ''));

  for (const w of graph.edges()) {
    if (w.file || !isNotePath(w.source)) continue;
    const { type, reversed } = canonicalType(w.type, sem);
    if (!sem.symmetric.has(type) && !sem.inverseName.has(type)) continue;
    const written = lineOf(w.source, w.line);
    if (written === null) continue;
    const inFrontmatter = (e: { line: number }, l: string | null) => e.line === 0 && l?.trim() === '---';
    const cause = { path: w.source, line: w.line };
    const other = partner.get(w.id);

    if (other) {
      // A mismatch is fixed once per pair, from its declared side.
      if (!declaredSide.has(w.id)) continue;
      const o = graph.edge(other)!;
      if (samePropsBut(w.props, o.props)) continue;
      if (!inScope(w.source) && !inScope(o.source)) continue;
      let [win, lose] = [w, o];
      if (propertyWinner === 'last-edited') {
        const tw = opts.mtime?.(w.source) ?? null;
        const to = opts.mtime?.(o.source) ?? null;
        if (tw !== null && to !== null && to > tw) [win, lose] = [o, w];
      }
      const was = lineOf(lose.source, lose.line);
      const props = { ...stripId(win.props), ...(lose.props.id !== undefined ? { id: lose.props.id } : {}) };
      if (inFrontmatter(lose, was)) {
        // The losing end is an entry of a frontmatter property: that entry is rewritten in place.
        const fix = rewriteFrontmatterEdge(graph, text(lose.source)?.split(/\r?\n/) ?? [], lose, props);
        if (typeof fix === 'string') act({ kind: 'skip', path: lose.source, line: null, text: `properties differ, but ${fix}`, cause: { path: win.source, line: win.line } });
        else {
          edit(lose.source, { op: 'rewrite', key: lose.type, index: fix.index, expect: fix.expect, link: fix.link, props });
          act({ kind: 'update', path: lose.source, line: fix.line, text: fix.shown, cause: { path: win.source, line: win.line } });
        }
        continue;
      }
      const next = was === null ? null : withProps(was, props);
      if (next === null) act({ kind: 'skip', path: lose.source, line: lose.line, text: 'properties differ, but the losing end is not a single-link edge line', cause: { path: win.source, line: win.line } });
      else {
        edit(lose.source, { op: 'replace', line: lose.line, expect: was!, text: next });
        act({ kind: 'update', path: lose.source, line: lose.line, text: next, cause: { path: win.source, line: win.line } });
      }
      continue;
    }

    const target = graph.node(w.target);
    if (deletionWinner !== 'keep' && target && !target.stub && isNotePath(w.target) && w.target !== w.source && leftOver(w, reversed, sem.symmetric.has(type), deletionWinner, opts.mtime)) {
      if (!inScope(w.source) && !inScope(w.target)) continue;
      if (inFrontmatter(w, written) || linkCount(written) !== 1) act({ kind: 'skip', path: w.source, line: w.line, text: 'the other end was deleted, but this end is not a single-link edge line', cause });
      else {
        edit(w.source, { op: 'remove', line: w.line, expect: written });
        act({ kind: 'remove', path: w.source, line: w.line, text: written, cause });
      }
      continue;
    }

    if (!inScope(w.source)) continue;
    if (!target || target.stub || !isNotePath(w.target) || w.target === w.source) {
      if (target && !target.stub && w.target !== w.source) act({ kind: 'skip', path: w.target, line: null, text: 'the other end is not a Markdown note', cause });
      continue;
    }
    const name = nameFrom(w, w.target, sem);
    const link = `[[${linkTo(w.source)}]]`;
    if (placement === 'frontmatter') {
      if (w.sign < 0) {
        act({ kind: 'skip', path: w.target, line: null, text: 'a denied edge cannot be written in frontmatter', cause });
        continue;
      }
      if (!canAddFrontmatterEdge(text(w.target)?.split(/\r?\n/) ?? [], name)) {
        act({ kind: 'skip', path: w.target, line: null, text: `its frontmatter property ${name} is a flow collection over several lines`, cause });
        continue;
      }
      const props = stripId(w.props);
      edit(w.target, { op: 'frontmatter', key: name, link, props });
      act({ kind: 'add', path: w.target, line: null, text: `${yamlKey(name)}: ${frontmatterItem(name, link, props).flow}`, cause });
      continue;
    }
    const props = formatProps(stripId(w.props));
    const line = `- ${w.sign < 0 ? '-' : ''}${name}:: ${link}${props ? ` ${props}` : ''}`;
    edit(w.target, { op: 'append', placement, heading, text: line });
    act({ kind: 'add', path: w.target, line: null, text: line, cause });
  }
  return plan;
}

/**
 * Apply planned edits to the text they were planned from. An edit whose line no longer holds the
 * expected text is left out and counted in `stale`, so a note changed in between is never damaged.
 * Frontmatter rewrites find their entry again by position, so several in one property all apply.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]]
export function applyInverseEdits(text: string, edits: readonly InverseEdit[]): { text: string; stale: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines: (string | null)[] = text.split(/\r?\n/);
  let stale = 0;
  for (const e of edits) {
    if (e.op !== 'replace' && e.op !== 'remove') continue;
    if (lines[e.line] !== e.expect) {
      stale++;
      continue;
    }
    lines[e.line] = e.op === 'replace' ? e.text : null;
  }
  let out = lines.filter((l): l is string => l !== null);
  // Frontmatter entries are found again before each rewrite, since an earlier one may have moved lines.
  for (const e of edits) {
    if (e.op !== 'rewrite') continue;
    const entry = frontmatterEntries(out, e.key)[e.index];
    if (entry?.yaml !== e.expect) {
      stale++;
      continue;
    }
    out = [...out.slice(0, entry.line), ...entry.write(frontmatterItem(e.key, e.link, e.props)), ...out.slice(entry.line + entry.expect.length)];
  }
  for (const e of edits) if (e.op === 'append') out = e.placement === 'end' ? appendAtEnd(out, e.text) : appendUnderHeading(out, e.heading, e.text);
  for (const e of edits) if (e.op === 'frontmatter') out = addFrontmatterEdge(out, e.key, frontmatterItem(e.key, e.link, e.props));
  return { text: out.join(eol), stale };
}

/**
 * Whether a lone end is left over from a deleted edge rather than new. Under `declared`, an end written
 * with the inverse name is left over (a symmetric type has no declared end, so never). Under
 * `last-edited`, it is left over when the note at its other end changed after the note holding it.
 */
function leftOver(w: { source: string; target: string }, reversed: boolean, symmetric: boolean, winner: SourceOfTruth, mtime?: (path: string) => number | null): boolean {
  if (winner === 'declared') return reversed && !symmetric;
  const own = mtime?.(w.source) ?? null;
  const other = mtime?.(w.target) ?? null;
  return own !== null && other !== null && other > own;
}

function stripId(p: Props): Props {
  const { id: _id, ...rest } = p;
  return rest;
}

function samePropsBut(a: Props, b: Props): boolean {
  const x = stripId(a);
  const y = stripId(b);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) return false;
  return true;
}

const BARE = /^[A-Za-z_][\w]*$/;
function formatValue(v: PropValue): string {
  if (Array.isArray(v)) return `[${v.map(formatValue).join(', ')}]`;
  if (typeof v === 'string') return BARE.test(v) && !['true', 'false', 'null'].includes(v) ? v : JSON.stringify(v);
  return String(v);
}

/** A property block in edge syntax, `{role: engineer, since: "2020-01"}`, or '' for no properties. */
export function formatProps(p: Props): string {
  const entries = Object.entries(p);
  if (!entries.length) return '';
  return `{${entries.map(([k, v]) => `${BARE.test(k) ? k : JSON.stringify(k)}: ${formatValue(v)}`).join(', ')}}`;
}

/** Where the link of an edge line ends, and whether more links follow; null when the line is not a single edge line. */
function linkEnd(line: string): { end: number; more: boolean } | null {
  const m = /^\s*(?:[-*+]\s+)?[+-]?[^\s:{}[\]]+::\s*/.exec(line);
  if (!m) return null;
  let i = m[0].length;
  if (line.startsWith('[[', i)) {
    const j = line.indexOf(']]', i);
    if (j < 0) return null;
    i = j + 2;
  } else if (line[i] === '[') {
    const j = line.indexOf('](', i);
    const k = j < 0 ? -1 : line.indexOf(')', j);
    if (k < 0) return null;
    i = k + 1;
  } else return null;
  return { end: i, more: /^\s*,/.test(line.slice(i)) };
}

function linkCount(line: string): number {
  const l = linkEnd(line);
  return !l ? 0 : l.more ? 2 : 1;
}

/** The edge line with its property block replaced; null when it is not a single-link edge line. */
function withProps(line: string, props: Props): string | null {
  const l = linkEnd(line);
  if (!l || l.more) return null;
  let rest = line.slice(l.end);
  const lead = rest.length - rest.trimStart().length;
  if (rest.trimStart().startsWith('{')) {
    try {
      const { end } = parseProps(rest, lead);
      rest = rest.slice(end);
    } catch {
      return null;
    }
  }
  const block = formatProps(props);
  return `${line.slice(0, l.end)}${block ? ` ${block}` : ''}${rest}`;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^\s*[-*+]\s/;

function appendAtEnd(lines: string[], item: string): string[] {
  const out = [...lines];
  while (out.length && out[out.length - 1] === '') out.pop();
  if (out.length && !ITEM.test(out[out.length - 1]!)) out.push('');
  out.push(item, '');
  return out;
}

function appendUnderHeading(lines: string[], heading: string, item: string): string[] {
  const want = heading.toLowerCase();
  let fence = false;
  let at = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i]!)) fence = !fence;
    if (fence) continue;
    const h = HEADING.exec(lines[i]!);
    if (h && h[2]!.toLowerCase() === want) {
      at = i;
      level = h[1]!.length;
      break;
    }
  }
  if (at < 0) {
    const out = [...lines];
    while (out.length && out[out.length - 1] === '') out.pop();
    return [...out, ...(out.length ? [''] : []), `## ${heading}`, '', item, ''];
  }
  let end = lines.length;
  fence = false;
  for (let i = at + 1; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i]!)) fence = !fence;
    const h = !fence && HEADING.exec(lines[i]!);
    if (h && h[1]!.length <= level) {
      end = i;
      break;
    }
  }
  let last = end - 1;
  while (last > at && lines[last]!.trim() === '') last--;
  const out = [...lines];
  if (last === at) out.splice(at + 1, 0, '', item, ...(end < lines.length && lines[at + 1]?.trim() !== '' ? [''] : []));
  else out.splice(last + 1, 0, ...(ITEM.test(lines[last]!) ? [] : ['']), item);
  return out;
}

/** YAML for an edge property value: bare words where YAML reads them back as text, otherwise JSON, which YAML reads too. */
function yamlValue(v: PropValue): string {
  if (Array.isArray(v)) return `[${v.map(yamlValue).join(', ')}]`;
  if (typeof v === 'string') return BARE.test(v) && !YAML_WORDS.test(v) ? v : JSON.stringify(v);
  return String(v);
}
const YAML_WORDS = /^(?:true|false|null|yes|no|on|off|y|n)$/i;
const yamlKey = (k: string) => (BARE.test(k) && !YAML_WORDS.test(k) ? k : JSON.stringify(k));

/** One frontmatter edge as a list item: block lines (the first follows `- `) and the same item in flow style. */
interface FrontmatterItem {
  block: string[];
  flow: string;
  /** The item as a mapping even without properties, `key: "[[X]]"` and its properties: how a single mapping is written. */
  pairs: string[];
}

/**
 * A frontmatter edge to `link`: the quoted link alone without properties, otherwise a mapping with
 * the target under the edge type's own key, or under `_` when a property has that name.
 */
function frontmatterItem(key: string, link: string, props: Props): FrontmatterItem {
  const target = JSON.stringify(link);
  const entries = Object.entries(props);
  const pairs = [[key in props ? '_' : yamlKey(key), target] as const, ...entries.map(([k, v]) => [yamlKey(k), yamlValue(v)] as const)];
  const lines = pairs.map(([k, v]) => `${k}: ${v}`);
  if (!entries.length) return { block: [target], flow: target, pairs: lines };
  return { block: lines, flow: `{${lines.join(', ')}}`, pairs: lines };
}

/** A line split into its content and a trailing YAML comment (with the blanks before it), outside quotes. */
function splitComment(line: string): [string, string] {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      const at = line.slice(0, i).trimEnd().length;
      return [line.slice(0, at), line.slice(at)];
    }
  }
  return [line, ''];
}

const isCommentLine = (l: string) => /^\s*#/.test(l);
const isBlank = (l: string) => l.trim() === '';
const indentOf = (l: string) => l.length - l.trimStart().length;
/** A comment line moved to `indent`. */
const commentAt = (l: string, indent: string) => `${indent}${l.trim()}`;

/** Where the frontmatter property `key` is and how its value is written, comments set apart. */
interface FrontmatterProperty {
  /** The key line, the key as written, the value after it and the comment after that. */
  line: number;
  written: string;
  value: string;
  comment: string;
  /** One past the last line of the block value; trailing comments and blank lines are not part of it. */
  end: number;
  /** The first content line of the block value, or `end` when it has none. */
  first: number;
}

/** The frontmatter of `lines`: null without one, otherwise its closing line and the property `key`, if any. */
function frontmatterProperty(lines: string[], key: string): { close: number; prop: FrontmatterProperty | null } | null {
  if (lines[0] !== '---') return null;
  const close = lines.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(l));
  if (close < 0) return null;
  const keyLine = new RegExp(`^(${escape(key)}|${escape(JSON.stringify(key))}|'${escape(key)}'):(.*)$`);
  const i = lines.findIndex((l, n) => n > 0 && n < close && keyLine.test(l));
  if (i < 0) return { close, prop: null };
  const [, written, after] = keyLine.exec(lines[i]!)!;
  const [value, comment] = splitComment(after!);
  // The block value: indented lines and list items at column 0, with comment and blank lines between them.
  let end = i + 1;
  let first = -1;
  for (let j = i + 1; j < close; j++) {
    const l = lines[j]!;
    if (isBlank(l) || isCommentLine(l)) continue;
    if (!/^[ \t]+\S/.test(l) && !/^-(?:\s|$)/.test(l)) break;
    if (first < 0) first = j;
    end = j + 1;
  }
  return { close, prop: { line: i, written: written!, value: value.trim(), comment, end, first: first < 0 ? end : first } };
}

/** Whether a frontmatter value is a flow collection left open on its line, which these edits do not take apart. */
const openFlow = (value: string) => (value.startsWith('[') && !value.endsWith(']')) || (value.startsWith('{') && !value.endsWith('}'));

/** Whether the frontmatter property `key` has a shape an edge can be added to (any but a flow collection over several lines). */
function canAddFrontmatterEdge(lines: string[], key: string): boolean {
  const prop = frontmatterProperty(lines, key)?.prop;
  return !prop || !openFlow(prop.value);
}

/**
 * Add an edge to the frontmatter property `key`: a new key (a scalar link, or a one-item list for a
 * mapping), a scalar or single mapping turned into a list, one more block list item, or one more
 * flow list item. Comments stay where they are.
 */
function addFrontmatterEdge(lines: string[], key: string, item: FrontmatterItem): string[] {
  const k = yamlKey(key);
  const fresh = item.block.length === 1 ? [`${k}: ${item.flow}`] : [`${k}:`, ...listItem(item.block, '  ')];
  const found = frontmatterProperty(lines, key);
  if (!found) return ['---', ...fresh, '---', ...lines];
  const out = [...lines];
  const { close, prop } = found;
  if (!prop) {
    out.splice(close, 0, ...fresh);
    return out;
  }
  const { line: i, written, value, comment, end, first } = prop;
  if (openFlow(value)) return out;
  if (value === '') {
    if (first === end) {
      out.splice(end, 0, ...listItem(item.block, '  '));
      return out;
    }
    const indent = /^\s*/.exec(out[first]!)![0];
    if (!/^\s*-(?:\s|$)/.test(out[first]!)) {
      // A single mapping (`key:` then `key: "[[X]]"` and its properties) becomes the first list item.
      const moved = out.slice(first, end).map((l, n) => (isBlank(l) ? l : isCommentLine(l) ? commentAt(l, '    ') : `  ${n ? '  ' : '- '}${l.slice(Math.min(indent.length, indentOf(l)))}`));
      out.splice(first, end - first, ...moved, ...listItem(item.block, '  '));
      return out;
    }
    out.splice(end, 0, ...listItem(item.block, indent));
  } else if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    out[i] = `${written}: [${inner ? `${inner}, ` : ''}${item.flow}]${comment}`;
  } else {
    // A scalar or a flow mapping: the first item of a new list.
    out.splice(i, 1, `${written}:${comment}`, `  - ${value}`, ...listItem(item.block, '  '));
  }
  return out;
}

/** One entry of a frontmatter property: its lines, its YAML on its own, and how it is written back. */
interface FrontmatterEntry {
  /** First line of the entry and the lines it covers, as they are now. */
  line: number;
  expect: string[];
  /** The entry's YAML without its comments. */
  yaml: string;
  /** The replacement lines for an entry written as `item`, with its comments kept. */
  write(item: FrontmatterItem): string[];
}

/**
 * The entries of the frontmatter property `key`: a scalar or flow mapping after the key, each item of a
 * one-line flow list, a single block mapping, or each block list item. Empty when the key is missing
 * or its value has another shape, such as a flow list over several lines. Comment lines before an
 * entry or after its last line are not part of it.
 */
function frontmatterEntries(lines: string[], key: string): FrontmatterEntry[] {
  const prop = frontmatterProperty(lines, key)?.prop;
  if (!prop) return [];
  const { line: i, written, value, comment, end, first } = prop;
  const whole = lines[i]!;
  if (value.startsWith('[') && value.endsWith(']')) {
    const items = splitFlow(value.slice(1, -1));
    return items.map((yaml, n) => ({
      line: i,
      expect: [whole],
      yaml,
      write: (item) => [`${written}: [${items.map((it, m) => (m === n ? item.flow : it)).join(', ')}]${comment}`],
    }));
  }
  if (openFlow(value)) return [];
  if (value !== '') return [{ line: i, expect: [whole], yaml: value, write: (item) => [`${written}: ${item.flow}${comment}`] }];
  if (first === end) return [];
  const indent = /^\s*/.exec(lines[first]!)![0];
  const yamlOf = (own: string[], cut: number) => own.filter((l) => !isBlank(l) && !isCommentLine(l)).map((l) => splitComment(l.slice(Math.min(cut, indentOf(l))))[0]).join('\n');
  if (!/^\s*-(?:\s|$)/.test(lines[first]!)) {
    // A single mapping, written back under the same key line.
    const own = lines.slice(first, end);
    return [{ line: first, expect: own, yaml: yamlOf(own, indent.length), write: (item) => rewriteBlock(own, indent, indent, item.pairs) }];
  }
  const out: FrontmatterEntry[] = [];
  const itemStart = new RegExp(`^${escape(indent)}-(?:\\s|$)`);
  for (let a = first; a < end; ) {
    let b = a + 1;
    while (b < end && !itemStart.test(lines[b]!)) b++;
    // Comment and blank lines before the next item belong to neither.
    let last = b;
    while (last > a + 1 && (isBlank(lines[last - 1]!) || isCommentLine(lines[last - 1]!))) last--;
    const own = lines.slice(a, last);
    const body = [own[0]!.replace(/^(\s*)-(?:\s|$)/, (_m, s: string) => `${s}  `), ...own.slice(1)];
    out.push({ line: a, expect: own, yaml: yamlOf(body, indent.length + 2), write: (item) => rewriteBlock(body, `${indent}  `, `${indent}- `, item.block) });
    a = b;
  }
  return out;
}

/**
 * The lines of a block entry rewritten as `block` (a frontmatter item's lines), keeping its comments: a key's trailing comment and
 * the comment lines above it go with that key (the target key with the new target), and comments of
 * keys that are gone, or of lines inside a value, follow as comment lines. `own` is the entry with its
 * list marker turned into blanks; `at` indents its keys, and `lead` replaces `at` on the first line.
 */
function rewriteBlock(own: string[], at: string, lead: string, block: string[]): string[] {
  const TARGET = '\u0000target';
  const keyOf = (content: string): string => {
    const m = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s:#'"][^:#]*?)\s*:(?:\s|$)/.exec(content);
    if (!m) return TARGET;
    const k = m[1]!;
    return k.startsWith('"') ? (JSON.parse(k) as string) : k.startsWith("'") ? k.slice(1, -1) : k;
  };
  const slots = new Map<string, { above: string[]; trail: string }>();
  const loose: string[] = [];
  let above: string[] = [];
  let keys: string[] = [];
  for (const l of own) {
    if (isBlank(l)) continue;
    if (isCommentLine(l)) {
      above.push(l);
      continue;
    }
    const [content, trail] = splitComment(l);
    if (indentOf(l) > at.length) {
      // A line inside a value (a block list of a property, say): its comments are kept as lines.
      loose.push(...above, ...(trail ? [trail] : []));
      above = [];
      continue;
    }
    const k = keyOf(content.slice(at.length));
    keys.push(k);
    slots.set(k, { above, trail });
    above = [];
  }
  loose.push(...above);
  // The old target key is `_` when there is one, otherwise the key named like the edge type, or a bare link.
  const target = slots.has('_') ? '_' : keys.find((k) => k === TARGET) ?? keys.find((k) => block[0]!.startsWith(`${k}:`)) ?? null;
  if (target !== null && target !== TARGET) {
    slots.set(TARGET, slots.get(target)!);
    slots.delete(target);
    keys = keys.map((k) => (k === target ? TARGET : k));
  }
  const out: string[] = [];
  const used = new Set<string>();
  block.forEach((l, n) => {
    const k = n === 0 ? TARGET : keyOf(l);
    const slot = slots.get(k);
    if (slot) used.add(k);
    out.push(...(slot?.above.map((c) => commentAt(c, at)) ?? []), `${n ? at : lead}${l}${slot?.trail ?? ''}`);
  });
  for (const k of keys) if (!used.has(k)) loose.push(...slots.get(k)!.above, ...(slots.get(k)!.trail ? [slots.get(k)!.trail] : []));
  return [...out, ...loose.map((c) => commentAt(c, at))];
}

/** The items of a flow list's inside, split at top-level commas, each trimmed. */
function splitFlow(inner: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let from = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      items.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  const last = inner.slice(from).trim();
  if (last || items.length) items.push(last);
  return items.filter((s) => s !== '');
}

/**
 * Rewrite the frontmatter entry of edge `e` so it carries `props`: the entry whose one link resolves to
 * the edge's target, preferring one with the edge's own properties. Returns why it cannot be done when
 * the host gave the graph no YAML parser, no entry matches, or the entry lists several links.
 */
function rewriteFrontmatterEdge(graph: Graph, lines: string[], e: { source: string; target: string; type: string; props: Props }, props: Props): { line: number; index: number; expect: string; link: string; shown: string } | string {
  const parseYaml = graph.yamlParser;
  if (!parseYaml) return 'the frontmatter end cannot be read without a YAML parser';
  const hits: { entry: FrontmatterEntry; index: number; link: string; same: boolean }[] = [];
  let shared = false;
  for (const [index, entry] of frontmatterEntries(lines, e.type).entries()) {
    let value: unknown;
    try {
      value = parseYaml(entry.yaml);
    } catch {
      continue;
    }
    const edges = frontmatterEdges({ [e.type]: value }, e.source);
    const resolves = (t: { target: string; subpath: string | null }) => {
      const r = graph.resolveLink(t.target, e.source);
      return r === e.target || (r !== null && t.subpath !== null && `${r}#${t.subpath}` === e.target);
    };
    if (!edges.some(resolves)) continue;
    if (edges.length !== 1) {
      shared = true;
      continue;
    }
    const raw = typeof value === 'string' ? value : (value as Record<string, unknown>)['_' in (value as object) ? '_' : e.type];
    if (typeof raw !== 'string') continue;
    hits.push({ entry, index, link: raw.trim(), same: samePropsBut(edges[0]!.props, e.props) && edges[0]!.props.id === e.props.id });
  }
  const hit = hits.find((h) => h.same) ?? hits[0];
  if (!hit) return shared ? 'its frontmatter entry lists other links too; make them agree by hand' : 'its frontmatter entry was not found; make them agree by hand';
  const item = frontmatterItem(e.type, hit.link, props);
  return { line: hit.entry.line, index: hit.index, expect: hit.entry.yaml, link: hit.link, shown: `${yamlKey(e.type)}: ${item.flow}` };
}

/** Block lines as one list item at `indent`: `- ` before the first line, two spaces before the rest. */
const listItem = (block: string[], indent: string) => block.map((l, n) => `${indent}${n ? '  ' : '- '}${l}`);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


