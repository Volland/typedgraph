import { capabilityOf, kindOfPath, parseAt } from '../links.js';
import type { Doc, Index, QuotePart, Requirement, RequirementItem, SectionLink, Source, WordUse } from '../types.js';
import { get } from './api.svelte.js';
import { viewAt } from './site.js';
import { capital, codeParts, linkedFacts, plural } from './text.js';

/** The links that have a preview, and the names of capabilities in the list. Not those of an entry that says as much. */
export const PREVIEWED = '.panes a[href]:not([target], .hash, .told, .copy-after), .group[data-capability]';

/** What a link leads to, in a few words. */
export interface Preview {
  /** What it is and where, such as `Decision in lat.md/cli.md`, or what it is and its name, such as `Capability · tg-check`. */
  kind: string;
  text: QuotePart[];
  facts: string;
}

/** Longer texts are cut at a word. */
const MAX = 320;

const quotes = new WeakMap<Element, Pick<Preview, 'kind' | 'text'>>();
/** The text around the link that a list row stands for. Its preview shows that instead of what the link leads to. */
export const quoted = (row: Element, s: SectionLink, quote: QuotePart[]): void => {
  if (quote.length) quotes.set(row, { kind: kindOfSection(s), text: quote });
  else quotes.delete(row);
};

function cut(parts: QuotePart[]): QuotePart[] {
  const out: QuotePart[] = [];
  let left = MAX;
  for (const p of parts) {
    if (p.text.length > left) return [...out, { ...p, text: `${p.text.slice(0, left).replace(/\s+\S*$/, '')}…` }];
    left -= p.text.length;
    out.push(p);
  }
  return out;
}
/** Text with `code` in backticks. */
const plain = (text: string): QuotePart[] => cut(codeParts(text));

/** The words of rendered text, with its code marked; of a whole text only the first paragraph. */
function words(html: string, whole = false): QuotePart[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const out: QuotePart[] = [];
  const read = (node: Node): void => {
    for (const n of node.childNodes) {
      if (n.nodeName === 'CODE') out.push({ text: n.textContent ?? '', as: 'code' });
      else if (n.nodeType === Node.TEXT_NODE) out.push({ text: (n.textContent ?? '').replace(/\s+/g, ' '), as: 'text' });
      else if (n.nodeName.toLowerCase() !== 'svg') read(n);
    }
  };
  read(whole ? body : (body.querySelector('p:not(.raw)') ?? body));
  return out;
}

const text = (t: string): QuotePart => ({ text: t, as: 'text' });

async function ask<T>(url: string): Promise<T | null> {
  const r = await get<T>(url);
  return 'data' in r ? r.data : null;
}

async function requirement(id: string, change: string | null): Promise<Preview | null> {
  const q = await ask<Requirement>(`/api/requirement?id=${encodeURIComponent(id)}${change ? `&change=${encodeURIComponent(change)}` : ''}`);
  if (!q) return null;
  const s = id.split('#').length > 2 ? q.scenarios.find((x) => x.id.toLowerCase() === id.toLowerCase()) : undefined;
  if (s) {
    const steps = s.steps?.flatMap((x, i) => [text(`${i ? ' ' : ''}${x.word} `), ...words(x.html, true)]);
    return { kind: `Scenario in ${q.name}`, text: cut(steps ?? words(s.html)), facts: s.testCount === null ? '' : s.testCount ? plural(s.testCount, 'test') : 'No test' };
  }
  const tested = q.testCount === null ? null : q.scenarios.filter((x) => x.testCount).length;
  return { kind: `Requirement in ${q.capability}${q.change ? `, pending in ${q.change}` : ''}`, text: cut(words(q.html)), facts: linkedFacts({ places: q.codeCount, scenarios: q.scenarios.length, testedScenarios: tested }) };
}

const kindOfSection = (s: Pick<SectionLink, 'types' | 'file'>): string => `${s.types[0] ?? 'Section'} in ${s.file}`;

async function section(id: string, index: Index): Promise<Preview | null> {
  const d = await ask<Doc>(`/api/doc?id=${encodeURIComponent(id)}`);
  if (!d) return null;
  const s = d.section;
  const title = index.docs.some((f) => f.id === s.id);
  return { kind: title ? `Design doc · ${s.file}` : kindOfSection(s), text: cut(words(d.html)), facts: '' };
}

async function source(at: string, index: Index): Promise<Preview | null> {
  const s = await ask<Source>(`/api/source?at=${encodeURIComponent(at)}`);
  if (!s) return null;
  const { file, line } = parseAt(at);
  if (s.declares) return { kind: `${capital(s.declares.kind)} in ${file}`, text: plain(s.declares.about), facts: '' };
  // A card for a section opens its lines, which say less than the section does.
  const name = line === null ? null : index.docs.find((d) => d.file === file) && sectionAt(index, file, s.title);
  return name ? section(name, index) : { kind: `${kindOfPath(file)} · ${file}`, text: [], facts: '' };
}
const sectionAt = (index: Index, file: string, title: string): string | undefined => {
  const d = index.docs.find((x) => x.file === file)!;
  return d.title === title ? d.id : d.sections.find((s) => s.title === title)?.id;
};

async function word(name: string): Promise<Preview | null> {
  const w = await ask<WordUse>(`/api/word?word=${encodeURIComponent(name)}`);
  return w && { kind: 'Word in this project', text: plain(w.explained?.summary ?? ''), facts: `Used in ${plural(w.requirements.length, 'requirement')}` };
}

function capability(name: string, index: Index): Preview | null {
  const c = index.capabilities.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!c) return null;
  const known = index.show.code !== 'off' || index.show.test !== 'off';
  const { requirements: n } = c.totals;
  const text = plain(c.purpose);
  if (!n) return { kind: `Pending capability · ${c.name}`, text, facts: plural(c.items.length, 'pending requirement') };
  return { kind: `Capability · ${c.name}`, text, facts: known ? `${c.totals.complete} of ${plural(n, 'requirement')} ${c.totals.complete === 1 ? 'is' : 'are'} complete` : plural(n, 'requirement') };
}

function change(name: string, index: Index): Preview | null {
  const c = index.changes.find((x) => x.name === name);
  if (!c) return null;
  const names = (list: RequirementItem[]): string => list.slice(0, 3).map((r) => r.name).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  const lines = [c.added.length && `Adds ${names(c.added)}.`, c.modified.length && `Changes ${names(c.modified)}.`, c.removed.length && `Removes or renames ${names(c.removed)}.`].filter(Boolean);
  return { kind: `Pending change · ${c.name}`, text: cut([text(lines.join(' '))]), facts: plural(c.added.length + c.modified.length + c.removed.length, 'requirement') };
}

/** What to show for a link of the page; null for one that needs no more words, such as the way back. */
export async function previewOf(link: HTMLElement, index: Index): Promise<Preview | null> {
  const row = link.closest('li');
  const quote = row && quotes.get(row);
  if (quote) return { ...quote, facts: '' };
  const { capability: of, change: pending } = link.dataset;
  if (of) return capability(of, index);
  if (pending) return change(pending, index);
  if (link.closest('.back, .back-links')) return null;
  const to = new URL((link as HTMLAnchorElement).href);
  const view = to.origin === location.origin ? viewAt(to.pathname) : null;
  const p = to.searchParams;
  const beside = { word: p.get('word'), src: p.get('src') };
  if (view === null) return null;
  if (beside.word) return word(beside.word);
  if (beside.src) return source(beside.src, index);
  const id = p.get('id');
  const whole = capabilityOf(id ?? '');
  if (view === '/requirements') return whole ? capability(whole, index) : id ? requirement(id, p.get('change')) : null;
  if (view === '/docs') return id ? section(id, index) : null;
  return view === '/source' && p.get('at') ? source(p.get('at')!, index) : null;
}
