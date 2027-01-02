import { describe, expect, it } from 'vitest';
import { edgeLine, isEdgeTypeName, parseEdges } from '../src/index.js';

const one = (text: string) => {
  const { edges, diagnostics } = parseEdges(text, 'Alice.md');
  expect(diagnostics).toEqual([]);
  expect(edges).toHaveLength(1);
  return edges[0]!;
};

describe('edge parsing', () => {
  // @tg: verifies:: [[tests/edge-parsing#Plain Graph Link Types line]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Plain Graph Link Types line]]
  // @tg: verifies:: [[openspec:edge-parsing#Inline edge form#Plain Graph Link Types line]]
  it('parses a plain Graph Link Types line', () => {
    const e = one('knows:: [[Bob]]');
    expect(e).toMatchObject({ type: 'knows', target: 'Bob', sign: 1, props: {} });
  });

  // @tg: verifies:: [[tests/edge-parsing#Line with properties]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Line with properties]]
  // @tg: verifies:: [[openspec:edge-parsing#Inline edge form#Line with properties]]
  it('parses a trailing property block with typed values', () => {
    const e = one('knows:: [[Bob]] {since: 2020, label: "met at conf", ok: true, tags: [a, "b c"],}');
    expect(e.props).toEqual({ since: 2020, label: 'met at conf', ok: true, tags: ['a', 'b c'] });
  });

  // @tg: verifies:: [[tests/edge-parsing#Negative sign prefix]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Negative sign prefix]]
  // @tg: verifies:: [[openspec:edge-parsing#Sign prefix#Negative edge]]
  it('treats a - prefix as sign -1 and strips it from the type', () => {
    const e = one('-distrusts:: [[Eve]]');
    expect(e.type).toBe('distrusts');
    expect(e.sign).toBe(-1);
  });

  // @tg: verifies:: [[tests/edge-parsing#Default positive sign]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Default positive sign]]
  // @tg: verifies:: [[openspec:edge-parsing#Sign prefix#Unsigned edge]]
  it('defaults sign to +1 and accepts an explicit + prefix', () => {
    expect(one('knows:: [[Bob]]').sign).toBe(1);
    const plus = one('+trusts:: [[Bob]]');
    expect(plus).toMatchObject({ type: 'trusts', sign: 1 });
  });

  // @tg: verifies:: [[tests/edge-parsing#Weight independent of sign]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Weight independent of sign]]
  // @tg: verifies:: [[openspec:edge-parsing#Weight is independent of sign#Negative weight on positive edge]]
  it('keeps weight as an ordinary property', () => {
    const e = one('knows:: [[Bob]] {weight: -0.8}');
    expect(e.sign).toBe(1);
    expect(e.props.weight).toBe(-0.8);
  });

  // @tg: verifies:: [[tests/edge-parsing#Source heading recorded]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Source heading recorded]]
  // @tg: verifies:: [[openspec:edge-parsing#Source heading is recorded#Edge under a heading]]
  it('records the nearest preceding heading', () => {
    const { edges } = parseEdges('knows:: [[Zed]]\n# People\n## Colleagues\nknows:: [[Bob]]');
    expect(edges.map((e) => e.heading)).toEqual([null, 'Colleagues']);
  });

  // @tg: verifies:: [[tests/edge-parsing#Malformed property block]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Malformed property block]]
  // @tg: verifies:: [[openspec:edge-parsing#Malformed property blocks#Unclosed block]]
  it('keeps the edge and reports a diagnostic for a malformed block', () => {
    const { edges, diagnostics } = parseEdges('intro\nknows:: [[Bob]] {since: 2020', 'Alice.md');
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ type: 'knows', target: 'Bob', props: {} });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ path: 'Alice.md', line: 1 });
    expect(diagnostics[0]!.message).toMatch(/Malformed edge property block/);
  });

  // @tg: verifies:: [[tests/edge-parsing#Code fences ignored]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#Code fences ignored]]
  // @tg: verifies:: [[openspec:edge-parsing#Non-edge text is ignored#Edge syntax in a code fence]]
  it('ignores fenced code and frontmatter', () => {
    const text = [
      '---',
      'related:: [[NotAnEdge]]',
      '---',
      '```',
      'knows:: [[Bob]]',
      '```',
      '~~~md',
      'knows:: [[Carol]]',
      '~~~',
      'knows:: [[Dave]]',
    ].join('\n');
    expect(parseEdges(text).edges.map((e) => e.target)).toEqual(['Dave']);
    expect(parseEdges('plain text with [[Bob]]\nnot an edge: [[Bob]]').edges).toEqual([]);
  });

  // @lat: [[tests/edge-parsing#Fence inside a longer fence]]
  // @tg: verifies:: [[openspec:edge-parsing#Non-edge text is ignored#Fence inside a longer fence]]
  it('reads no edge from a fence shown in a longer one', () => {
    const shown = ['knows:: [[Bob]]', ['<!-- @', 'tg: knows:: [[Carol]] -->'].join('')];
    const targets = (...lines: string[]) => parseEdges([...lines, 'knows:: [[Dave]]'].join('\n')).edges.map((e) => e.target);
    expect(targets('````md', '```', ...shown, '```', '````')).toEqual(['Dave']);
    expect(targets('````md', '```', ...shown, '````')).toEqual(['Dave']);
    expect(targets('```md', '```ts', ...shown, '```')).toEqual(['Dave']);
    expect(targets('~~~', '```', ...shown, '~~~~')).toEqual(['Dave']);
    expect(targets('1. a', '   - b', '', '     ```', ...shown.map((l) => `     ${l}`), '     ```')).toEqual(['Dave']);
    expect(targets('```inline``` code')).toEqual(['Dave']);
  });

  // @tg: verifies:: [[tests/edge-parsing#Dataview inline field keys]] {since: "2026-12-14", level: unit}
  // @lat: [[tests/edge-parsing#Dataview inline field keys]]
  // @tg: verifies:: [[openspec:edge-parsing#Edge type names on edge lines#Key with spaces and markup]]
  // @tg: verifies:: [[openspec:edge-parsing#Edge type names on edge lines#Key Dataview rejects]]
  it('reads every key Dataview accepts for a full-line inline field as the edge type', () => {
    const typeOf = (line: string) => parseEdges(line, 'A.md').edges.map((e) => [e.type, e.sign]);
    const cases: [string, string, number][] = [
      ['Works for:: [[Acme]]', 'Works for', 1],
      ['**knows**:: [[Bob]]', 'knows', 1],
      ['__bold__:: [[Bob]]', '__bold__', 1],
      ['~~struck~~:: [[Bob]]', 'struck', 1],
      ['`code`:: [[Bob]]', 'code', 1],
      ['> quoted key:: [[Bob]]', 'quoted key', 1],
      ['1. 2nd step:: [[Bob]]', '2nd step', 1],
      ['- a/b:: [[Bob]]', 'a/b', 1],
      ['due 📅:: [[Bob]]', 'due 📅', 1],
      // An emoji before the key is markup to Dataview, which reads `party`.
      ['🎉 party:: [[Bob]]', 'party', 1],
      ['knows :: [[Bob]]', 'knows', 1],
      ['größe:: [[Bob]]', 'größe', 1],
      // A sign right before the key is tg's, not markup.
      ['-distrusts :: [[Eve]]', 'distrusts', -1],
      ['- +likes:: [[Eve]]', 'likes', 1],
    ];
    for (const [line, type, sign] of cases) expect(typeOf(line), line).toEqual([[type, sign]]);
    expect(parseEdges('Works for:: [[Acme]] {since: 2020}', 'A.md').edges[0]!.props).toEqual({ since: 2020 });

    // Keys Dataview rejects, task lines, and lines without a link are not edges.
    for (const line of ['x.y:: [[Bob]]', 'a:b:: [[Bob]]', 'Key with `code`:: [[Bob]]', '**:: [[Bob]]', ':: [[Bob]]', '- [ ] task:: [[Bob]]', '- [x] task:: [[Bob]]', 'Works for:: Acme']) {
      expect(typeOf(line), line).toEqual([]);
    }
    expect(edgeLine('  > - **Works for** :: [[Acme]]')).toEqual({ prefix: '  > - ', sign: '', type: 'Works for', value: '[[Acme]]', valueStart: 23 });

    // A name is an edge type name when an edge line reads it back unchanged.
    for (const name of ['Works for', 'a/b', '2nd', 'due 📅', '__bold__']) expect(isEdgeTypeName(name), name).toBe(true);
    for (const name of ['**knows**', '🎉 party', ' x', 'x ', '-x', '+x', 'x.y', 'a\nb', '']) expect(isEdgeTypeName(name), name).toBe(false);
  });

  // @tg: verifies:: [[tests/edge-parsing#List items and multiple links]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/edge-parsing#List items and multiple links]]
  it('handles list items, multiple links, aliases and subpaths', () => {
    const { edges } = parseEdges('- knows:: [[Bob|Bobby]], [[People/Carol#Work]] {since: 2021}');
    expect(edges).toHaveLength(2);
    expect(edges[0]).toMatchObject({ target: 'Bob', alias: 'Bobby', props: { since: 2021 } });
    expect(edges[1]).toMatchObject({ target: 'People/Carol', subpath: 'Work', props: { since: 2021 } });
    expect(edges[0]!.props).not.toBe(edges[1]!.props);
    expect(parseEdges('- -distrusts:: [[Eve]]').edges[0]).toMatchObject({ type: 'distrusts', sign: -1 });
  });

  // @tg: verifies:: [[tests/edge-parsing#Unquoted link in a property]] {since: "2026-11-26", level: unit}
  // @lat: [[tests/edge-parsing#Unquoted link in a property]]
  // @tg: verifies:: [[openspec:edge-parsing#Links in property values#Unquoted link in a property]]
  it('reads a property value written like a wikilink as that link text', () => {
    const { edges, diagnostics } = parseEdges('met_with:: [[Person A]] {location: [[Location B]], at: [[[Hall]], [[Lobby#Desk|desk]]], q: "[[Q]]"}', 'Alice.md');
    expect(diagnostics).toEqual([]);
    expect(edges[0]!.props).toEqual({ location: '[[Location B]]', at: ['[[Hall]]', '[[Lobby#Desk|desk]]'], q: '[[Q]]' });
  });

  // @tg: verifies:: [[tests/edge-parsing#Nested lists that are not links]] {since: "2026-11-26", level: unit}
  // @lat: [[tests/edge-parsing#Nested lists that are not links]]
  // @tg: verifies:: [[openspec:edge-parsing#Links in property values#Nested lists]]
  it('keeps nested lists that do not look like links', () => {
    const { edges, diagnostics } = parseEdges('knows:: [[Bob]] {b: [[X],], c: [ [X] ], d: [[1, 2], [3]], e: [[X] ], f: [[[X],]]}');
    expect(diagnostics).toEqual([]);
    expect(edges[0]!.props).toEqual({ b: [['X']], c: [['X']], d: [[1, 2], [3]], e: [['X']], f: [[['X']]] });
  });

  // @lat: [[tests/edge-parsing#Edges in tg comments]]
  // @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Hidden edge]]
  // @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Several hidden edges]]
  // @tg: verifies:: [[openspec:edge-parsing#Edges in tg comments#Comments without edges]]
  it('reads edges in tg comments, and in no other comment', () => {
    const TG = '@' + 'tg:';
    const text = [`# A`, `<!-- ${TG} see [[Ann]] -->`, '', `<!-- ${TG} knows:: [[Bob]] {since: 2020} -->`, `<!-- ${TG}`, 'knows:: [[Carol]]', '- -trusts:: [[Eve]]', '-->', '<!-- knows:: [[Dan]] -->', '<!--', 'knows:: [[Fay]]', '-->', '```', `<!-- ${TG} knows:: [[Gus]] -->`, '```'].join('\n');
    const { edges, diagnostics } = parseEdges(text, 'Alice.md');
    expect(diagnostics).toEqual([]);
    expect(edges.map((e) => [e.type, e.sign, e.target, e.line, e.heading, e.props])).toEqual([
      ['knows', 1, 'Bob', 3, 'A', { since: 2020 }],
      ['knows', 1, 'Carol', 5, 'A', {}],
      ['trusts', -1, 'Eve', 6, 'A', {}],
    ]);
  });
});
