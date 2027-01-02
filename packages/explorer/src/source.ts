import { levenshtein } from '../../core/src/latmd/levenshtein.js';
import type { Answer, FileView, MarkdownFile, Source, SourceLine } from './types.js';

// What the server and a static build answer alike. No Node here: the browser runs it too.

/** Lines shown around a linked place. */
const EXCERPT_LINES = 60;

const numbered = (lines: string[], from: number, to: number): SourceLine[] => lines.slice(from - 1, to).map((html, i) => ({ line: from + i, html }));

/** The source around a line, or the whole file. */
// @tg: implements:: [[openspec:explorer#Source view]] {confidence: partial, reviewed: "fp:8c269a802331"}
export function excerpt(v: FileView, line: number | null, whole: boolean): Source {
  const count = v.lines.length;
  const at = Math.min(Math.max(line ?? 1, 1), count);
  const place = v.places.find((p) => p.lines.includes(at));
  const section = v.sections.filter((s) => s.from <= at).pop();
  let from = 1;
  let to = count;
  if (!whole) {
    from = place ? Math.max(1, place.lines[0]! - 2) : section ? section.from : Math.max(1, at - 10);
    const end = place ? Math.max(place.end, at + 20) : section ? section.to : count;
    to = Math.min(count, end, from + EXCERPT_LINES);
  }
  return {
    file: v.file,
    line: at,
    title: place?.title ?? section?.title ?? v.file.split('/').pop()!,
    what: place?.what ?? section?.what ?? { kind: 'file', of: null },
    lines: numbered(v.lines, from, to),
    more: from > 1 || to < count,
    prose: v.prose,
    marked: whole ? v.places.flatMap((p) => p.lines) : line === null ? [] : [at],
    links: whole ? v.links : ((place ?? section)?.links ?? []),
    declares: line === null ? null : place ? place.declares : (v.symbols[at] ?? null),
  };
}

/** A Markdown file as written, with the lines of the block that starts at `line`. */
export function markdownAt(v: FileView, line: number): Answer<MarkdownFile> {
  if (!v.blocks) return noMarkdown(v.file);
  const from = Math.min(Math.max(line, 1), v.lines.length);
  return { ok: { file: v.file, from, to: v.blocks[from] ?? from, lines: numbered(v.lines, 1, v.lines.length) } };
}

type Suggestion = { id: string; title: string } | null;
type Missing = { missing: { error: string; suggestion?: Suggestion } };

export const notShown = (file: string): Missing => ({ missing: { error: `The explorer does not show ${file}. It shows specs, and the docs and source files that tg reads and this project's settings do not leave out.` } });
/** The same for every id, so that it does not tell which sections there are. */
export const docsNotShown = (): Missing => ({ missing: { error: 'The design docs are not shown here.' } });
export const noMarkdown = (file: string): Missing => ({ missing: { error: `There is no Markdown file ${file}.` } });
export const noSection = (id: string, suggestion: Suggestion): Missing => ({ missing: { error: `There is no section ${id}.`, suggestion } });
export const noWord = (word: string): Missing => ({ missing: { error: `${word} is not one of the linked words.` } });
/** `change` is given when the requirement exists, but not in that change. */
export const noRequirement = (id: string, change: string | null, suggestion: Suggestion): Missing => ({
  missing: { error: change ? `The change ${change} has no requirement ${suggestion?.id ?? id}. It may have been archived.` : `There is no requirement ${id}.`, suggestion },
});

export const noCapability = (name: string, suggestion: Suggestion): Missing => ({ missing: { error: `There is no capability ${name}.`, suggestion } });

/** A requirement's id without the part that names a scenario. */
export const requirementPart = (id: string): string => id.split('#').slice(0, 2).join('#');

/** The requirement whose id is most like `id`. */
export function closest<T extends { id: string }>(requirements: T[], id: string): T | null {
  const bare = (s: string): string => requirementPart(s.replace(/^openspec:/, '').toLowerCase());
  const wanted = bare(id);
  let best: { r: T; d: number } | null = null;
  for (const r of requirements) {
    const d = levenshtein(bare(r.id), wanted);
    if (!best || d < best.d) best = { r, d };
  }
  return best?.r ?? null;
}
