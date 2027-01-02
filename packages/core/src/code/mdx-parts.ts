import { parseMarkdown } from '../latmd/markdown.js';
import { mdxParts } from '../mdx.js';
import type { CodeSymbol, ScanResult } from './symbols.js';

const PAGE = 'page.mdx';

/**
 * The parts of an MDX page as symbols: its sections (`Login#Sign in`, as in section ids), the JSX elements with an
 * `id` (`^form`, as in element ids) and what its `export` blocks declare, read by `scanScript`. A section reaches to the
 * next heading of its level, as a class holds its members. Of two parts with one path the first counts.
 */
// @tg: implements:: [[openspec:symbol-provider#MDX page parts]]
export function scanMdx(text: string, scanScript: (text: string) => ScanResult): ScanResult {
  const { markdown, esm, elements } = mdxParts(text);
  const lines = text.split(/\r?\n/);
  const signature = (line: number) => (lines[line - 1] ?? '').trim().slice(0, 160);
  const lastLine = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;

  const { flat } = parseMarkdown(PAGE, markdown);
  const sections = flat.map((s, i): CodeSymbol => {
    const next = flat.slice(i + 1).find((x) => x.depth <= s.depth);
    const path = s.id.slice(PAGE.length + 1);
    const parent = path.slice(0, -s.heading.length - 1);
    return { name: s.heading, kind: 'section', parent: parent || null, startLine: s.startLine, endLine: next ? next.startLine - 1 : lastLine, signature: signature(s.startLine) };
  });
  const tagged = elements.map((e): CodeSymbol => ({ name: `^${e.id}`, kind: 'element', parent: null, startLine: e.startLine, endLine: e.endLine, signature: signature(e.startLine) }));

  const inEsm = new Set(esm.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
  const script = inEsm.size ? scanScript(lines.map((l, i) => (inEsm.has(i + 1) ? l : '')).join('\n')) : { symbols: [], reliable: true };

  const seen = new Set<string>();
  const symbols = [...sections, ...tagged, ...script.symbols].filter((s) => {
    const path = s.parent ? `${s.parent}#${s.name}` : s.name;
    return s.name !== '' && !seen.has(path) && seen.add(path);
  });
  return { symbols: symbols.sort((a, b) => a.startLine - b.startLine), reliable: script.reliable };
}
