import { escapeHtml } from './escape.js';

/** A word of the project's language. The explorer takes the list as given and does not decide which words belong on it. */
export interface Word {
  /** How it is written, such as `annotation` or `tg trace`. */
  word: string;
  /** Other forms to link; the plural with `s` is always linked. */
  forms?: string[];
  /** Id of the docs section that explains it. */
  section?: string;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const written = (w: Word): string[] => [w.word, `${w.word}s`, ...(w.forms ?? [])];

/** Matches any form of the words as a whole word, longest first. */
function matcher(words: Word[], asHtml: boolean, flags: string): RegExp {
  const forms = words.flatMap(written).sort((a, b) => b.length - a.length);
  // The lookarounds keep `trace` out of `trace.ts`, `tg-trace` and `traceRequirements`, and in HTML `lt` out of `&lt;`.
  return new RegExp(`(?<![\\p{L}\\p{N}_./#${asHtml ? '&' : ''}-])(?:${forms.map((f) => escapeRegExp(asHtml ? escapeHtml(f) : f)).join('|')})(?![\\p{L}\\p{N}_/#]|[-.][\\p{L}\\p{N}])`, `iu${flags}`);
}

export const mentions = (word: Word): ((text: string) => boolean) => {
  const re = matcher([word], false, '');
  return (text) => re.test(text);
};

/** The address in rendered text that the page turns into the word's view next to what is shown. */
export const WORD_HREF = '#word:';

/**
 * Make every plain-text occurrence of the words in rendered HTML a link. Text in links, headings, icons and code blocks stays
 * as it is; a word in running code, such as a command, is linked.
 */
// @tg: implements:: [[openspec:explorer#Linked words]] {confidence: partial, reviewed: "fp:fc58d8e6cdb9"}
// @tg: implements:: [[explorer#Words come from outside]] {reviewed: "fp:fc58d8e6cdb9"}
// @lat: [[explorer#Words come from outside]]
export function linkWords(html: string, words: Word[]): string {
  if (!words.length) return html;
  const re = matcher(words, true, 'g');
  const nameOf = new Map(words.flatMap((w) => written(w).map((f) => [escapeHtml(f).toLowerCase(), w.word] as const)));
  let skip = 0;
  // Rendered text has every `<` and `>` of the project escaped, so what looks like a tag is one.
  return html.split(/(<[^>]*>)/).map((part, i) => {
    if (i % 2) {
      if (/^<(a|button|h[1-6]|pre|svg)\b|^<span class="(?:md-head|md-mark|edge(?: against)?|props|out)"/.test(part)) skip++;
      else if (skip && /^<span\b/.test(part)) skip++;
      else if (skip && /^<\/(a|button|h[1-6]|pre|svg|span)>/.test(part)) skip--;
      return part;
    }
    return skip ? part : part.replace(re, (m) => `<a class="word" href="${WORD_HREF}${encodeURIComponent(nameOf.get(m.toLowerCase())!)}">${m}</a>`);
  }).join('');
}
