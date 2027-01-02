import type { Formatter, StyleOptions } from './colors.mjs';
import type { Review, ReviewFinding } from './review.mjs';

/** The first line of every review comment, so a bot can find and update its own comment. */
export const REVIEW_MARKER = '<!-- tg:review v1 -->';
export const DEFAULT_MAX_BYTES = 60_000;
export const MIN_MAX_BYTES = 1_000;

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const bytes = (s: string): number => Buffer.byteLength(s, 'utf8');
const short = (sha: string | null) => (sha ? sha.slice(0, 7) : '');

/** Text from docs and specs, made inert in a comment: no HTML, no mentions, no stray emphasis or links. */
export const mdText = (s: string): string =>
  s
    .replace(/([\\`*_[\]|~])/g, '\\$1')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/@/g, '&#64;')
    .replace(/\s+/g, ' ')
    .trim();

/** A code span that holds any text: fenced with more backticks than it contains. */
const code = (s: string): string => {
  const t = s.replace(/\s+/g, ' ');
  const run = Math.max(0, ...[...t.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(run + 1);
  return run ? `${fence} ${t} ${fence}` : `${fence}${t}${fence}`;
};

export interface MarkdownOptions {
  /** The ref the report was made against, for the command that shows a cut part locally. */
  since: string;
  repoUrl?: string;
  maxBytes?: number;
}

interface Part {
  title: string;
  count: number;
  lines: string[];
}

/**
 * The review as a pull request comment: marker, verdict, blocking findings, then each part in a collapsed
 * `<details>` block. Parts are cut from the lowest rank up until the text fits `maxBytes`; the verdict and the
 * blocking findings stay, unless they alone exceed it.
 */
// @tg: implements:: [[openspec:tg-review#Markdown comment]]
// @tg: implements:: [[openspec:tg-review#Size limit]]
export function reviewMarkdown(r: Review, o: MarkdownOptions): string {
  const max = o.maxBytes ?? DEFAULT_MAX_BYTES;
  const repo = o.repoUrl?.replace(/\/+$/, '');
  const at = (file: string | null, line: number | null): string => {
    if (!file) return '';
    const label = code(`${file}${line ? `:${line}` : ''}`);
    if (!repo || !r.head) return label;
    return `[${label}](${repo}/blob/${r.head}/${file.split('/').map(encodeURIComponent).join('/')}${line ? `#L${line}` : ''})`;
  };
  const findingLine = (f: ReviewFinding) => `- ${code(f.code)} ${mdText(f.message)}${f.file ? ` (${at(f.file, f.line)})` : ''}`;
  const errors = r.findings.filter((f) => f.severity === 'error');
  const warnings = r.findings.filter((f) => f.severity === 'warning');

  const verdict = r.blocking ? `### Typed Graph review: ❌ ${plural(errors.length, 'blocking finding')}` : '### Typed Graph review: ✅ nothing blocks';
  const scope = [
    `${plural(warnings.length, 'warning')}`,
    `base ${code(short(r.base))}`,
    `deadlines as of ${r.asOf}`,
    r.approvers ? (r.approvers.length ? `approved by ${r.approvers.map((a) => mdText(`@${a}`)).join(', ')}` : 'no approvals yet') : 'approvals not checked',
  ].join(' · ');
  const head = [REVIEW_MARKER, verdict, '', scope];
  const blocking = errors.length ? ['', '**Blocking**', '', ...errors.map(findingLine)] : [];

  // Parts from the highest rank to the lowest; cutting starts at the end.
  const parts: Part[] = [
    {
      title: 'Requirements and decisions touched',
      count: r.touched.length,
      lines: r.touched.map((t) => `- **${mdText(t.kind)}** ${mdText(t.title)} ${at(t.file, t.line)}${t.via === 'doc' ? ', its text changed' : ''}${t.tests.length ? ` · tests: ${t.tests.map(code).join(', ')}` : ' · no tests'}`),
    },
    {
      title: 'Binding constraints',
      count: r.constraints.length,
      lines: r.constraints.map((c) => `- ${mdText(c.title)} ${at(c.file, c.line)} binds ${c.binds.map(code).join(', ')}`),
    },
    {
      title: 'Coverage the diff removes',
      count: r.lost.length,
      lines: r.lost.map((l) => `- ${code(l.type)} ${code(l.target)} from ${at(l.file, l.line)}${l.nowUncovered ? ' — **nothing else covers it**' : ''}`),
    },
    { title: 'Tests to run', count: r.tests.length, lines: r.tests.map((t) => `- ${code(t)}`) },
    {
      title: 'Doc edges',
      count: r.docEdges.added.length + r.docEdges.removed.length + r.proposed.length,
      lines: [
        ...r.docEdges.added.map((e) => `- added ${code(`${e.sign < 0 ? '-' : ''}${e.type}`)} ${code(e.source)} → ${code(e.target)} ${at(e.file, e.line)}`),
        ...r.docEdges.removed.map((e) => `- removed ${code(`${e.sign < 0 ? '-' : ''}${e.type}`)} ${code(e.source)} → ${code(e.target)} (${code(`${e.file}:${e.line}`)} at the base)`),
        ...r.proposed.map((p) => `- proposed, not decided: ${mdText(p.title)} ${at(p.file, p.line)} by ${p.proposedBy.map(code).join(', ')}`),
      ],
    },
    { title: 'Warnings', count: warnings.length, lines: warnings.map(findingLine) },
    {
      title: 'Trace gaps',
      count: r.traceGaps.length,
      lines: [
        ...r.traceGaps.map((g) => `- ${mdText(g.name)} ${at(g.file, g.line)}: ${[...g.gaps, ...g.scenarios.map((s) => `scenario “${mdText(s)}” unverified`)].join(', ')}`),
      ],
    },
  ];

  const render = (kept: number, blockingLines: string[]): string => {
    const out = [...head, ...blockingLines];
    for (const p of parts.slice(0, kept)) {
      if (!p.count) continue;
      out.push('', `<details><summary>${p.title} (${p.count})</summary>`, '', ...p.lines, '', '</details>');
    }
    out.push('', `${plural(r.projectGaps, 'requirement')} with gaps in the whole project.`);
    const cut = parts.slice(kept).filter((p) => p.count);
    if (cut.length) out.push('', `Cut to fit this comment: ${cut.map((p) => `${p.title.toLowerCase()} (${p.count})`).join(', ')}. Run ${code(`tg review --since ${o.since}`)} to see them.`);
    if (r.skipped) out.push('', `${plural(r.skipped, 'edge')} skipped: the clone is shallow.`);
    return `${out.join('\n')}\n`;
  };

  for (let kept = parts.length; kept >= 0; kept--) {
    const text = render(kept, blocking);
    if (bytes(text) <= max) return text;
  }
  // The blocking findings alone exceed the limit: keep as many as fit and count the rest.
  for (let n = errors.length - 1; n >= 0; n--) {
    const lines = ['', '**Blocking**', '', ...errors.slice(0, n).map(findingLine), `- …and ${plural(errors.length - n, 'more blocking finding')}`];
    const text = render(0, lines);
    if (bytes(text) <= max) return text;
  }
  return `${REVIEW_MARKER}\n${verdict}\n`;
}

/** Plain text for a terminal; colors only wrap pieces, so the text is the same without them. */
export function reviewText(fmt: Formatter<StyleOptions>, r: Review): string {
  const lines: string[] = [];
  const loc = (file: string | null, line: number | null) => (file ? fmt.location(`${file}${line ? `:${line}` : ''}`) : '');
  for (const f of r.findings) lines.push(`${f.file ? `${loc(f.file, f.line)}  ` : ''}${f.severity === 'error' ? fmt.error('error') : fmt.warning('warning')} ${f.code}  ${f.message}`);
  const section = (title: string, rows: string[]) => {
    if (rows.length) lines.push('', fmt.heading(title), ...rows.map((x) => `  ${x}`));
  };
  section('Touched', r.touched.map((t) => `${t.kind} ${t.title}  ${loc(t.file, t.line)}${t.via === 'doc' ? '  (text changed)' : ''}${t.tests.length ? `  tests: ${t.tests.join(', ')}` : ''}`));
  section('Constraints', r.constraints.map((c) => `${c.title}  ${loc(c.file, c.line)}  binds ${c.binds.join(', ')}`));
  section('Lost coverage', r.lost.map((l) => `${l.type} ${l.target}  ${loc(l.file, l.line)}${l.nowUncovered ? '  nothing else covers it' : ''}`));
  section('Tests to run', r.tests);
  section('Doc edges', [
    ...r.docEdges.added.map((e) => `+ ${e.sign < 0 ? '-' : ''}${e.type}  ${e.source} → ${e.target}  ${loc(e.file, e.line)}`),
    ...r.docEdges.removed.map((e) => `- ${e.sign < 0 ? '-' : ''}${e.type}  ${e.source} → ${e.target}`),
    ...r.proposed.map((p) => `proposed, not decided: ${p.title}  ${loc(p.file, p.line)}  by ${p.proposedBy.join(', ')}`),
  ]);
  section('Trace gaps', r.traceGaps.map((g) => `${g.name}  ${loc(g.file, g.line)}  ${[...g.gaps, ...g.scenarios.map((s) => `scenario "${s}" unverified`)].join(', ')}`));
  lines.push('');
  if (r.skipped) lines.push(fmt.muted(`${plural(r.skipped, 'edge')} skipped: this clone is shallow; fetch full history (fetch-depth: 0) to check them for drift.`));
  const verdict = r.blocking ? fmt.error(`Blocking: ${plural(r.counts.error, 'error')}`) : fmt.success('Nothing blocks');
  lines.push(`${verdict}, ${plural(r.counts.warning, 'warning')} since ${short(r.base)}; ${plural(r.projectGaps, 'requirement')} with gaps in the project.`);
  return `${lines.join('\n').replace(/^\n/, '')}\n`;
}
