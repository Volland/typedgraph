import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { Graph, noteFrontmatter, numberIncludes, pathResolver, type ParsedEdge } from '../src/index.js';

function vault(notes: { path: string; text: string }[]) {
  const paths = notes.map((n) => n.path);
  const graph = new Graph(pathResolver(() => paths), undefined, { parseYaml });
  for (const n of notes) graph.upsertNote({ ...n, frontmatter: noteFrontmatter(n.path, n.text, parseYaml).frontmatter });
  return graph;
}

const book = (lines: string) => `---\ntype: Manuscript\n---\n# Book\n\n${lines}\n`;
const chapter = (title: string) => ({ path: `chapters/${title}.md`, text: `---\ntype: Chapter\n---\n# ${title}\n` });
const order = (g: Graph) => g.outEdges('book.md').filter((e) => e.type === 'includes').map((e) => [e.target, e.props.order]);

describe('Markdown includes edges', () => {
  // @tg: verifies:: [[openspec:asciidoc-notes#Includes become ordered edges]] {level: integration}
  it('take their order from their line position', () => {
    const g = vault([
      { path: 'book.md', text: book('includes:: [[chapters/b]]\nincludes:: [[chapters/a]]\nincludes:: [[chapters/c]]') },
      chapter('a'),
      chapter('b'),
      chapter('c'),
    ]);
    expect(order(g)).toEqual([
      ['chapters/b.md', 1],
      ['chapters/a.md', 2],
      ['chapters/c.md', 3],
    ]);
  });

  it('count list items and comma-separated links in line order, and leave other edges alone', () => {
    const g = vault([
      { path: 'book.md', text: book('- includes:: [[chapters/a]], [[chapters/b]]\n- builds_on:: [[chapters/a]]\n- includes:: [[chapters/c]]') },
      chapter('a'),
      chapter('b'),
      chapter('c'),
    ]);
    expect(order(g)).toEqual([
      ['chapters/a.md', 1],
      ['chapters/b.md', 2],
      ['chapters/c.md', 3],
    ]);
    expect(g.outEdges('book.md').find((e) => e.type === 'builds_on')!.props.order).toBeUndefined();
  });

  it('keep an order written on the line and continue after it', () => {
    const e = (props: Record<string, number>): ParsedEdge => ({ type: 'includes', sign: 1, target: 't', subpath: null, alias: null, props, line: 0, heading: null });
    const edges = [e({}), e({ order: 10 }), e({}), { ...e({}), type: 'cites' }];
    numberIncludes(edges);
    expect(edges.map((x) => x.props.order)).toEqual([1, 10, 11, undefined]);
  });
});
