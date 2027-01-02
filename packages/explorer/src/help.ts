import { asked } from './search.js';
import { snippet } from './text.js';
import type { TextPart } from './types.js';

// No Node here: the help is shown and searched in the browser alone, so a static site has it too.

export const HELP_TITLE = 'Search syntax';

interface Operator { operator: string; finds: string }
/** The sections of the help that list operators, as shown. */
export const OPERATORS: readonly { title: string; operators: readonly Operator[] }[] = [
  {
    title: 'Type operators',
    operators: [
      { operator: 'requirement:', finds: 'Requirements' },
      { operator: 'scenario:', finds: 'Scenarios of requirements' },
      { operator: 'decision:', finds: 'Design docs of this type; also concept:, constraint: and every other type' },
      { operator: 'function:', finds: 'Functions; also class:, interface:, const: and other declarations' },
      { operator: 'test:', finds: 'Tests' },
    ],
  },
  {
    title: 'Generic operators',
    operators: [
      { operator: 'design:', finds: 'Everything in the design docs' },
      { operator: 'code:', finds: 'Code files and everything they declare' },
      { operator: 'symbol:', finds: 'Everything that code declares, without the files' },
      { operator: 'file:', finds: 'Files of any kind, by name' },
    ],
  },
];
/** The last section. What can be typed stands between backticks. */
export const NOTES = {
  title: 'Good to know',
  lines: ['The first letters of a kind are enough: `func: trace`.', 'Without words, an operator lists all of its kind: `decision:`', 'Start with `?` to search this help: `?operators`'],
} as const;

const SECTIONS = [
  ...OPERATORS.map((g) => ({ title: g.title, text: g.operators.map((o) => `${o.operator} ${o.finds}`).join(' · ') })),
  { title: NOTES.title, text: NOTES.lines.join(' · ').replaceAll('`', '') },
];

/** A section of the help among the results; `section` is its place in the help. */
export interface HelpHit { kind: 'help'; of: null; title: string; context: string; section: number; text: TextPart[] }

/** The sections of the help for a query that starts with `?`, else null. Words may stand in any order, in the title or the text. */
// @tg: implements:: [[openspec:explorer#Search in the help]]
// @tg: implements:: [[explorer#Help in the search]]
// @lat: [[explorer#Help in the search]]
export function helpFor(query: string): HelpHit[] | null {
  const words = /^\s*\?(.*)$/s.exec(query)?.[1]?.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words) return null;
  const found = SECTIONS.flatMap(({ title, text }, section) => {
    // The help's own title counts for each section: "search operators" means the operators.
    const names = `${title} ${HELP_TITLE}`.toLowerCase();
    if (!words.every((w) => names.includes(w) || text.toLowerCase().includes(w))) return [];
    const hit: HelpHit = { kind: 'help', of: null, title, context: HELP_TITLE, section, text: snippet(text, words.join(' '), words) };
    return [{ hit, inTitle: words.every((w) => names.includes(w)) }];
  });
  return found.sort((a, b) => Number(b.inTitle) - Number(a.inTitle)).map((f) => f.hit);
}

/** The query with this operator instead of the one it has. What was searched in the help is dropped. */
// @tg: implements:: [[openspec:explorer#Operator from the help]] {confidence: partial}
export function withOperator(query: string, operator: string): string {
  const q = query.trim();
  return `${operator} ${q.startsWith('?') ? '' : asked(q).kind === null ? q : q.slice(q.indexOf(':') + 1).trim()}`;
}
