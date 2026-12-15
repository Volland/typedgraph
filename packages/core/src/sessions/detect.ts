import type { Episode, SessionMeta, Turn } from './model.js';
import { isEditCall } from './episodes.js';

/** The detectors of `tg harvest`, strongest first: the order candidates are listed in. */
export const DETECTORS = ['rejected', 'correction', 'unapplied-record', 'revert', 'phrase', 'term'] as const;
export type Detector = (typeof DETECTORS)[number];

/** A candidate as a detector finds it, before the CLI adds what binds it and how its code fared. */
export interface Detection {
  detector: Detector;
  /** The guessed type of the intent: Constraint, Decision, Concept, or a `tg_record` call's type. */
  kind: string;
  /** Cited turn numbers, ascending; the first is the one the candidate's id is keyed on. */
  turns: number[];
  /** The turn whose words are quoted: what the person (or the agreed agent) said. */
  quoteTurn: number;
  /** The quoted words, at most 200 characters, taken verbatim from the turn's text. */
  quote: string;
  /** A title from the cited text, at most 80 characters. */
  title: string;
  /** Project files the cited edits touched. */
  files: string[];
  /** The episode the quoted turn is in. */
  episode: number;
  /** The quoted turn's time. */
  at: string;
}

export interface DetectOptions {
  /** Extra phrases per detector (`harvest.phrases`): `correction` openers, `phrase` decision phrases, `term` patterns. */
  phrases?: Record<string, readonly string[]>;
  /** Detectors to run; all when absent. */
  detectors?: readonly string[];
  /** Whether the docs hold a section of this title (or alias), case ignored. */
  hasSection?: (title: string) => boolean;
  /** Whether the docs hold this edge (for `tg_link` dry runs). */
  hasEdge?: (section: string, edgeType: string, target: string) => boolean;
}

const CORRECTION_OPENERS = ['no', 'never', "don't", 'do not', 'stop', 'instead', 'rather', 'not like that', 'wrong'];
const DECISION_PHRASES = ["let's go with", 'we decided', "we'll use", 'instead of', 'rather than', 'the reason is', 'going forward'];
const AGREEMENT = /^\s*(yes|yep|ok|okay|agreed|sounds good|go ahead|do it|let's do (it|that)|right|exactly|correct|perfect|great)\b/i;
const NO_REASON = /^\s*(continue|go on|go ahead|ok|okay|yes|proceed|retry|try again|resume|next|keep going)\W*$/i;
const CONSTRAINT_WORDS = /\b(never|always|must|don't|do not)\b/i;
const QUOTE_MAX = 200;
const TITLE_MAX = 80;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const opener = (phrases: readonly string[]) => new RegExp(`^\\s*(?:${phrases.map(escape).join('|')})\\b`, 'i');
const containsAny = (phrases: readonly string[]) => new RegExp(`(?:^|\\W)(?:${phrases.map(escape).join('|')})(?:\\W|$)`, 'i');

/** Words of a text for matching: lower case, identifiers split at camelCase and `_`, a plural `s` dropped. */
function wordsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? []) out.add(raw.length > 4 && raw.endsWith('s') ? raw.slice(0, -1) : raw);
  return out;
}

/** The first sentence of a text, at most `max` characters, cut at a word. */
function cut(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const head = flat.slice(0, max);
  const space = head.lastIndexOf(' ');
  return (space > max / 2 ? head.slice(0, space) : head).trimEnd();
}

/** A quote from a turn: its first 200 characters cut at a word, a verbatim substring once whitespace is collapsed. */
function quoteOf(t: Turn): string {
  return cut(t.text, QUOTE_MAX);
}

/** A title from cited text: the first sentence, without a leading `no,` or similar, capitalized, at most 80 characters. */
function titleOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const first = /^.*?[.!?](?=\s)/.exec(flat)?.[0] ?? flat;
  const bare = first.replace(/^(no|nope|wrong|stop|instead|rather)[,.:;!]?\s+/i, '').replace(/[.!?]+$/, '');
  const t = cut(bare, TITLE_MAX);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const mainThread = (t: Turn) => !t.sidechain && !t.private;

/**
 * Candidate intent in one cached session, from deterministic detectors only: no model call. Only the main thread's
 * prompts, interrupts, text, tool calls and tool results are read; a summary, a subagent turn or text inside a tool
 * result is never cited.
 */
// @tg: implements:: [[openspec:tg-harvest#Candidate detectors]]
export function detectCandidates(meta: SessionMeta, turns: readonly Turn[], episodes: readonly Episode[], options: DetectOptions = {}): Detection[] {
  const on = (d: Detector) => !options.detectors || options.detectors.includes(d);
  const extra = options.phrases ?? {};
  const main = turns.filter(mainThread);
  const byN = new Map(main.map((t) => [t.n, t]));
  const episodeOf = (n: number) => episodes.find((e) => e.from <= n && n <= e.to)?.n ?? 0;
  const callOf = (result: Turn) => main.find((t) => t.kind === 'tool_call' && t.callId !== undefined && t.callId === result.callId);
  const resultOf = (call: Turn) => main.find((t) => t.kind === 'tool_result' && t.callId !== undefined && t.callId === call.callId);
  const edited = (call: Turn) => isEditCall(call) && !resultOf(call)?.error && !resultOf(call)?.rejected;
  const nextPrompt = (n: number) => main.find((t) => t.n > n && t.kind === 'prompt');
  const out: Detection[] = [];
  const make = (detector: Detector, kind: string, cited: number[], quoteTurn: Turn, files: string[], title?: string): Detection => ({
    detector,
    kind,
    turns: [...new Set(cited)].sort((a, b) => a - b),
    quoteTurn: quoteTurn.n,
    quote: quoteOf(quoteTurn),
    title: title ?? titleOf(quoteTurn.text),
    files: [...new Set(files)].sort(),
    episode: episodeOf(quoteTurn.n),
    at: quoteTurn.at,
  });

  // rejected: a refused tool call or an interrupt, then a prompt that gives the reason. One candidate per prompt.
  if (on('rejected')) {
    const seen = new Set<number>();
    for (const t of main) {
      const refused = (t.kind === 'tool_result' && t.rejected) || t.kind === 'interrupt';
      if (!refused) continue;
      const prompt = nextPrompt(t.n);
      if (!prompt || seen.has(prompt.n) || NO_REASON.test(prompt.text) || wordsOf(prompt.text).size < 3) continue;
      const call = t.kind === 'tool_result' ? callOf(t) : [...main].reverse().find((x) => x.n < t.n && x.kind === 'tool_call');
      // An interrupt right after a refused call is the same refusal.
      if (t.kind === 'interrupt' && main.some((x) => x.n < t.n && x.n > (call?.n ?? 0) && x.kind === 'tool_result' && x.rejected)) continue;
      seen.add(prompt.n);
      out.push(make('rejected', 'Constraint', [call?.n ?? t.n, prompt.n], prompt, call?.files ?? []));
    }
  }

  // correction: a prompt right after an edit, opening with a negation or redirection, naming what the edit touched.
  if (on('correction')) {
    const opens = opener([...CORRECTION_OPENERS, ...(extra.correction ?? [])]);
    for (const p of main) {
      if (p.kind !== 'prompt' || !opens.test(p.text)) continue;
      const prev = main.filter((x) => x.n < p.n && x.kind === 'prompt').at(-1)?.n ?? 0;
      const edit = [...main].reverse().find((x) => x.n < p.n && x.n > prev && x.kind === 'tool_call' && edited(x));
      if (!edit) continue;
      const touched = new Set([...(edit.files ?? []).flatMap((f) => [...wordsOf(f.split('/').at(-1)!.replace(/\.[^.]+$/, ''))]), ...wordsOf(edit.text)]);
      const said = wordsOf(p.text);
      if (![...said].some((w) => touched.has(w))) continue;
      out.push(make('correction', CONSTRAINT_WORDS.test(p.text) ? 'Constraint' : 'Decision', [edit.n, p.n], p, edit.files ?? []));
    }
  }

  // unapplied-record: a tg_record or tg_link dry run never applied later and not in the docs.
  if (on('unapplied-record')) {
    for (const t of main) {
      const r = t.record;
      if (!r || r.apply) continue;
      const same = (x: Turn) => x.record?.apply && x.record.tool === r.tool && (r.tool === 'tg_record' ? x.record.title?.toLowerCase() === r.title?.toLowerCase() : x.record.section === r.section && x.record.edgeType === r.edgeType && x.record.target === r.target);
      if (main.some((x) => x.n > t.n && same(x))) continue;
      if (r.tool === 'tg_record' && (!r.title || options.hasSection?.(r.title))) continue;
      if (r.tool === 'tg_link' && (!r.section || !r.edgeType || !r.target || options.hasEdge?.(r.section, r.edgeType, r.target))) continue;
      const prompt = [...main].reverse().find((x) => x.n < t.n && x.kind === 'prompt') ?? t;
      const title = r.tool === 'tg_record' ? cut(r.title!, TITLE_MAX) : cut(`${r.section} ${r.edgeType} ${r.target}`, TITLE_MAX);
      out.push(make('unapplied-record', r.type ?? 'Decision', [t.n], prompt, t.files ?? [], title));
    }
  }

  // revert: a file restored to its text from before its first edit, then edited differently.
  if (on('revert')) {
    const edits = main.filter((t) => t.kind === 'tool_call' && edited(t));
    const files = [...new Set(edits.flatMap((t) => (t.edit ?? []).map((e) => e.file)))].sort();
    for (const file of files) {
      const mine = edits.filter((t) => t.edit?.some((e) => e.file === file && e.after));
      const first = mine[0];
      const origin = first?.edit?.find((e) => e.file === file)?.before;
      if (!first || !origin) continue;
      const restore = mine.find((t) => t !== first && t.edit!.find((e) => e.file === file)!.after === origin);
      const later = restore && mine.find((t) => t.n > restore.n && t.edit!.find((e) => e.file === file)!.after !== origin);
      if (!restore || !later) continue;
      const said = [...main].reverse().find((x) => x.n < later.n && x.n > restore.n && x.kind === 'prompt') ?? [...main].reverse().find((x) => x.n < later.n && x.kind === 'prompt');
      if (!said) continue;
      out.push(make('revert', 'Decision', [first.n, restore.n, later.n, said.n].filter((n) => n !== said.n || said.n > restore.n), said, [file]));
    }
  }

  // phrase: a decision phrase said in an episode that edited files; an agent's only when agreed or acted on.
  if (on('phrase')) {
    const has = containsAny([...DECISION_PHRASES, ...(extra.phrase ?? [])]);
    for (const t of main) {
      if (!(t.kind === 'prompt' || (t.kind === 'text' && t.role === 'assistant')) || !has.test(t.text)) continue;
      const ep = episodes.find((e) => e.from <= t.n && t.n <= e.to);
      if (!ep || !ep.files.length) continue;
      if (t.role === 'assistant') {
        const agreed = main.some((x) => x.n > t.n && x.n <= ep.to && x.kind === 'prompt' && AGREEMENT.test(x.text));
        const acted = main.some((x) => x.n > t.n && x.n <= ep.to && x.kind === 'tool_call' && edited(x));
        if (!agreed && !acted) continue;
      }
      const files = main.filter((x) => x.n >= ep.from && x.n <= ep.to && x.kind === 'tool_call' && edited(x)).flatMap((x) => x.files ?? []);
      out.push(make('phrase', 'Decision', [t.n], t, files.length ? files : ep.files));
    }
  }

  // term: the person defines a term the docs have no section for.
  if (on('term')) {
    const patterns = [/\bby ["'`]?([\w-]+(?: [\w-]+){0,3}?)["'`]? we mean\b/i, /^\s*["'`]?([A-Z][\w-]*(?: [\w-]+){0,2}?)["'`]? means\b/, /\bcall it ["'`]?([\w-]+(?: [\w-]+){0,2})["'`]?/i, ...(extra.term ?? []).map((p) => new RegExp(p, 'i'))];
    for (const t of main) {
      if (t.kind !== 'prompt') continue;
      for (const re of patterns) {
        const m = re.exec(t.text);
        const term = m?.[1]?.trim();
        if (!term || options.hasSection?.(term)) continue;
        out.push(make('term', 'Concept', [t.n], t, [], cut(term.charAt(0).toUpperCase() + term.slice(1), TITLE_MAX)));
        break;
      }
    }
  }
  void byN;
  return out;
}
