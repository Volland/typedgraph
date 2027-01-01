import { edgeLine, parseEdges, type ParsedEdge, type Props, type PropValue } from '@typedgraph/core';

/** An edge type in words. The minus sign means disagreement, which `contradicts` says already. */
export const edgeLabel = (sign: number, type: string): string => `${sign < 0 && type !== 'contradicts' ? 'not ' : ''}${type.replace(/_/g, ' ')}`;

/** Properties whose value speaks for itself. */
const BARE = new Set(['weight', 'strength']);
/** Properties that are a sentence, shown without their name. */
const SENTENCE = new Set(['note', 'reason']);
const LONG = 40;

const valueText = (v: PropValue): string => (Array.isArray(v) ? v.map(valueText).join(', ') : v === null ? 'none' : v === true ? 'yes' : v === false ? 'no' : String(v));

/** Properties in words: short facts to stand in one line, and sentences that each need their own. */
export function describeProps(props: Props): { facts: string[]; notes: string[] } {
  const facts: string[] = [];
  const notes: string[] = [];
  for (const [key, value] of Object.entries(props)) {
    const text = valueText(value);
    const name = key.replace(/[_-]/g, ' ');
    if (key === 'quote') notes.push(`“${text}”`);
    else if (SENTENCE.has(key)) notes.push(text);
    else if (text.length > LONG) notes.push(`${capital(name)}: ${text}`);
    else facts.push(BARE.has(key) ? text : `${name} ${text}`);
  }
  return { facts, notes };
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The edges of a line that holds nothing else; null for any other line, whose text must not get lost. */
export function edgesOnly(line: string): ParsedEdge[] | null {
  if (!/^ {0,3}\S/.test(line)) return null;
  const e = edgeLine(line);
  if (!e || !/^(?:[-*+]\s+)?$/.test(e.prefix.trimStart()) || !/^(?:\[\[[^[\]]+\]\]\s*,?\s*)+(?:\{.*\})?\s*$/.test(e.value)) return null;
  const { edges, diagnostics } = parseEdges(line);
  return edges.length && !diagnostics.length ? edges : null;
}

/** How a section links to the one that is shown, such as `Motivated by this section (secondary): one rule for all`. */
export function linkedBy(e: ParsedEdge): string {
  const { facts, notes } = describeProps(e.props);
  return `${capital(edgeLabel(e.sign, e.type))} this section${facts.length ? ` (${facts.join(', ')})` : ''}${notes.length ? `: ${notes.join('; ')}` : ''}`;
}
