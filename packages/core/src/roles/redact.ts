import { sha256Hex } from '../code/fingerprint.js';
import { edgeLine } from '../edges/parse.js';
import { ELEMENT_LABEL } from '../elements/nodes.js';
import type { Graph } from '../graph/graph.js';
import type { Appearance } from './visibility.js';

/** The opaque id a role shows in place of a hidden node: the same in every run, and without its title, file or text. */
// @tg: implements:: [[openspec:tg-roles#Hidden content appearance]]
export function markerOf(role: string, id: string): string {
  return `hidden:${role}/${sha256Hex(`${role}\u0000${id}`).slice(0, 8)}`;
}

/** The role and the hex digits of a written marker, or null when it is not one. */
export function parseMarker(text: string): { role: string; marker: string } | null {
  const m = /^hidden:([a-z][a-z0-9-]*)\/([0-9a-f]{8})$/i.exec(text.trim());
  return m ? { role: m[1]!.toLowerCase(), marker: m[0].toLowerCase() } : null;
}

/** The type a node is shown and counted under: its first type as written, else `Section` or `Note`. */
export function nodeTypeOf(graph: Graph, id: string): string {
  const labels = graph.writtenLabels(id);
  return labels.find((l) => l !== 'Section' && l !== ELEMENT_LABEL) ?? labels[0] ?? 'Note';
}

/** What stands in place of a hidden node: its type and title, its marker and type, or null for nothing. */
// @tg: implements:: [[openspec:tg-roles#Hidden content appearance]]
export function hiddenLabel(graph: Graph, role: string, id: string, appearance: Exclude<Appearance, 'visible'>): string | null {
  if (appearance === 'silent') return null;
  const type = nodeTypeOf(graph, id);
  return appearance === 'title' ? `${type}: ${String(graph.node(id)?.props.title ?? id)}` : `${markerOf(role, id)} (${type})`;
}

/** What {@link redactLinks} needs to know about the links it meets. */
export interface LinkRedaction {
  /**
   * The ids of the nodes a link names: none when it names no node, several when it is ambiguous. `wiki` targets come
   * without their alias, `markdown` ones as the destination is written.
   */
  resolve(target: string, kind: 'wiki' | 'markdown'): readonly string[];
  /** The destination a Markdown reference label stands for in the file the text is from. */
  definition?(label: string): string | undefined;
  /** How the role sees a node. */
  appearance(id: string): Appearance;
  /** The text in place of a link to a node shown as a marker. */
  marker(id: string): string;
}

/** What an inline link to a silently hidden node becomes. */
export const SILENT_LINK = 'another section';

const LINK = /!?\[\[([^\]|\r\n]+)(?:\|[^\]\r\n]*)?\]\]|!?\[(?:[^[\]]|\[[^\]]*\])*\]\(\s*(<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
/** A reference link, `[text][label]`, `[label][]` or `[label]`, whose destination is elsewhere in the file. */
const REFERENCE = /!?\[((?:[^[\]]|\[[^\]]*\])*)\](?:\[([^\]\n]*)\])?(?![[(:])/g;
const DEFINITION = /^ {0,3}\[([^\]\n]+)\]:[ \t]*(<[^>\n]*>|\S+).*$/;
const HTML_LINK = /<([A-Za-z][\w.]*)\b[^>]*?\s(?:href|to)\s*=\s*\{?\s*(?:"([^"]*)"|'([^']*)'|([^\s>{}]+))[^>]*?(?:\/>|>(?:[^]*?<\/\1\s*>)?)/gi;
/** The start of a source comment that carries typed edges, before the edge itself. */
const COMMENT_EDGE = /^\s*(?:\/\/+|\/?\*+|#+|--|;+|<!--)?\s*@tg:\s*/;

const labelOf = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** The reference definitions of a Markdown file, by label; the first of a label counts. */
export function linkDefinitions(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = DEFINITION.exec(line);
    if (m && !out.has(labelOf(m[1]!))) out.set(labelOf(m[1]!), m[2]!);
  }
  return out;
}

/** The appearance and id of the hidden node a link names, or null when the link stays. */
function hiddenTarget(m: RegExpMatchArray, r: LinkRedaction): Hidden | null {
  // In a table the alias separator is escaped (`[[a\|b]]`), which leaves the backslash on the target.
  return m[1] !== undefined ? hiddenAt(m[1].replace(/\\$/, '').trim(), 'wiki', r) : hiddenAt(m[2] ?? '', 'markdown', r);
}

interface Hidden {
  id: string;
  appearance: 'marker' | 'silent';
}

function hiddenAt(target: string, kind: 'wiki' | 'markdown', r: LinkRedaction): Hidden | null {
  const ids = r.resolve(target, kind);
  for (const id of ids) {
    const appearance = r.appearance(id);
    if (appearance === 'marker' || appearance === 'silent') return { id, appearance };
  }
  return null;
}

/** A typed edge line without its silently hidden targets; null when none is left, the line itself when it is no edge line. */
function withoutSilentTargets(line: string, r: LinkRedaction): string | null {
  const comment = COMMENT_EDGE.exec(line)?.[0] ?? '';
  const edge = edgeLine(line.slice(comment.length));
  if (!edge) return line;
  const kept: string[] = [];
  let dropped = false;
  let end = 0;
  for (const m of edge.value.matchAll(LINK)) {
    // Only the comma-separated links at the start are targets; later ones are in the properties or prose.
    if (!(end === 0 ? /^\s*$/ : /^\s*,\s*$/).test(edge.value.slice(end, m.index))) break;
    if (hiddenTarget(m, r)?.appearance === 'silent') dropped = true;
    else kept.push(m[0]);
    end = m.index + m[0].length;
  }
  if (!dropped) return line;
  return kept.length ? line.slice(0, line.length - edge.value.length) + kept.join(', ') + edge.value.slice(end) : null;
}

/**
 * Text a role sees, with every link to a hidden node redacted together with its alias. Links in code spans, fenced code
 * and quoted source comments count too, since they give a title away just the same.
 */
// @tg: implements:: [[openspec:tg-roles#Hidden links in visible text]]
export function redactLinks(text: string, r: LinkRedaction): string {
  const shown = (written: string, hidden: Hidden | null) => (!hidden ? written : hidden.appearance === 'silent' ? SILENT_LINK : r.marker(hidden.id));
  const lines = text.split('\n').flatMap((line) => {
    const definition = DEFINITION.exec(line);
    const hidden = definition && hiddenAt(definition[2]!, 'markdown', r);
    if (hidden) return hidden.appearance === 'silent' ? [] : [r.marker(hidden.id)];
    return withoutSilentTargets(line, r) ?? [];
  });
  return lines
    .join('\n')
    // `replace` passes the match, its two groups, the offset and the text.
    .replace(LINK, (...args) => shown(args[0], hiddenTarget(args.slice(0, 3) as unknown as RegExpMatchArray, r)))
    .replace(HTML_LINK, (all: string, _tag: string, double?: string, single?: string, bare?: string) => shown(all, hiddenAt(double ?? single ?? bare ?? '', 'markdown', r)))
    .replace(REFERENCE, (all: string, words: string, label?: string) => {
      const dest = r.definition?.(labelOf(label || words));
      return dest === undefined ? all : shown(all, hiddenAt(dest, 'markdown', r));
    });
}

/** One line of a source file, 1-based. */
export interface SourceLine {
  line: number;
  text: string;
}

/**
 * The lines of a visible section or requirement without the elements in it that the role excludes: each is replaced by
 * its label, or leaves nothing when that is null.
 */
// @tg: implements:: [[openspec:tg-roles#Role exclusion]]
export function cutElements(lines: readonly SourceLine[], elements: readonly { line: number; endLine: number; label: string | null }[]): SourceLine[] {
  const labelled = new Set<object>();
  return lines.flatMap((l) => {
    // The outermost element around the line, so one nested in another leaves no second label.
    const e = elements.filter((x) => x.line <= l.line && l.line <= x.endLine).sort((a, b) => a.line - b.line || b.endLine - a.endLine)[0];
    if (!e) return [l];
    if (labelled.has(e)) return [];
    labelled.add(e);
    return e.label === null ? [] : [{ line: l.line, text: e.label }];
  });
}
