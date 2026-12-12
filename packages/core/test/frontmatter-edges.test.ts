import { describe, expect, it } from 'vitest';
import { frontmatterEdges, Graph, validateVault, type Diagnostic, type NoteInput } from '../src/index.js';

const vault = (notes: NoteInput[], options?: { frontmatterEdges?: boolean }) => {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((link) => (paths.has(`${link}.md`) ? `${link}.md` : null), undefined, options);
  for (const n of notes) graph.upsertNote(n);
  return graph;
};

const note = (path: string, frontmatter: Record<string, unknown> | null = null, text = ''): NoteInput => ({ path, text, frontmatter });

describe('frontmatter edges', () => {
  // @tg: verifies:: [[tests/frontmatter-edges#Links become typed edges]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Links become typed edges]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Single and list values]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Alias, subpath and markdown links]]
  it('turns wikilinks in property values into edges typed by the property name', () => {
    const edges = frontmatterEdges(
      {
        requirement: '[[Login]]',
        topics: ['[[Security|sec]]', '[[Auth#Flow]]', '[Docs](docs/Guide.md)'],
        nested: [['[[Deep]]']],
      },
      'Tasks/T1.md',
    );
    expect(edges.map((e) => [e.type, e.target, e.subpath, e.alias])).toEqual([
      ['requirement', 'Login', null, null],
      ['topics', 'Security', null, 'sec'],
      ['topics', 'Auth', 'Flow', null],
      ['topics', 'Tasks/docs/Guide.md', null, 'Docs'],
      ['nested', 'Deep', null, null],
    ]);
    expect(edges.every((e) => e.sign === 1 && e.line === 0 && e.heading === null && Object.keys(e.props).length === 0)).toBe(true);
  });

  // @tg: verifies:: [[tests/frontmatter-edges#Only links count]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Only links count]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Values without links and skipped properties]]
  it('ignores text, numbers, empty placeholders and Obsidian-owned properties', () => {
    expect(
      frontmatterEdges({
        owner: 'bob',
        estimate: 3,
        done: false,
        feature: '[[]]',
        none: null,
        tags: ['[[tag]]'],
        aliases: ['[[alias]]'],
        cssclasses: '[[css]]',
        type: '[[Task]]',
        types: ['[[Task]]'],
      }),
    ).toEqual([]);
    expect(frontmatterEdges(null)).toEqual([]);
    expect(frontmatterEdges(undefined)).toEqual([]);
  });

  // @tg: verifies:: [[tests/frontmatter-edges#Off unless enabled]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Off unless enabled]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Off by default]]
  it('adds graph edges only when the option is on', () => {
    const notes = [note('Login.md'), note('Task.md', { type: 'Task', requirement: '[[Login]]' })];
    expect([...vault(notes).edges()]).toEqual([]);
    expect([...vault(notes, { frontmatterEdges: true }).edges()]).toEqual([
      { id: 'Task.md#requirement#Login.md#0', type: 'requirement', sign: 1, source: 'Task.md', target: 'Login.md', props: {}, heading: null, line: 0 },
    ]);
  });

  // @tg: verifies:: [[tests/frontmatter-edges#Alongside body edges]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Alongside body edges]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Alongside body edges]]
  it('keeps body edges and gives repeated links distinct ids', () => {
    const g = vault([note('A.md'), note('B.md', { related: ['[[A]]', '[[A]]'] }, 'related:: [[A]]')], { frontmatterEdges: true });
    expect([...g.edges()].map((e) => e.id)).toEqual(['B.md#related#A.md#0', 'B.md#related#A.md#1', 'B.md#related#A.md#2']);
  });

  // @tg: verifies:: [[tests/frontmatter-edges#Follows edits and unresolved links]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Follows edits and unresolved links]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Follows note edits]]
  it('updates edges when the note changes and stubs unresolved targets', () => {
    const g = vault([note('Task.md', { requirement: '[[Ghost]]' })], { frontmatterEdges: true });
    expect(g.node('Ghost')).toMatchObject({ stub: true });
    g.upsertNote(note('Task.md', { requirement: '[[Other]]' }));
    expect([...g.edges()].map((e) => e.target)).toEqual(['Other']);
    expect(g.node('Ghost')).toBeUndefined();
    g.upsertNote(note('Task.md', { owner: 'bob' }));
    expect([...g.edges()]).toEqual([]);
  });

  // @tg: verifies:: [[tests/frontmatter-edges#Schemas check frontmatter edges]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/frontmatter-edges#Schemas check frontmatter edges]]
  // @tg: verifies:: [[openspec:edge-parsing#Frontmatter link edges#Schema checks apply]]
  it('lets edge type declarations check frontmatter links', () => {
    const notes = [
      { path: 'Types/Edges.md', text: '', frontmatter: { edgeTypes: { requirement: { from: ['Task'], to: ['Requirement'] } } } },
      note('Login.md', { type: 'Requirement' }),
      note('Bug1.md', { type: 'Bug' }),
      note('Good.md', { type: 'Task', requirement: '[[Login]]' }),
      note('Bad.md', { type: 'Task', requirement: '[[Bug1]]' }),
    ];
    expect(validateVault(notes).map((f) => f.code)).toEqual([]);
    const found = validateVault(notes, { frontmatterEdges: true });
    expect(found.map((f) => [f.code, f.path])).toEqual([['wrong-target-type', 'Bad.md']]);
  });

  describe('with edge properties', () => {
    const summary = (edges: ReturnType<typeof frontmatterEdges>) => edges.map((e) => [e.type, e.target, e.props]);

    // @tg: verifies:: [[tests/frontmatter-edges#Mappings carry edge properties]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Mappings carry edge properties]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#List of edge mappings]]
    it('reads each mapping in a list as an edge whose other keys are its properties', () => {
      const edges = frontmatterEdges({
        extends: [
          { adds: ['[[Graph Databases]]', '[[Information Retrieval]]'], extends: '[[Typed Links in Practice]]' },
          { extends: '[[Property Graphs 101]]', section: 2, peer_reviewed: true, note: null },
          '[[Plain Link]]',
        ],
      });
      expect(summary(edges)).toEqual([
        ['extends', 'Typed Links in Practice', { adds: ['[[Graph Databases]]', '[[Information Retrieval]]'] }],
        ['extends', 'Property Graphs 101', { section: 2, peer_reviewed: true, note: null }],
        ['extends', 'Plain Link', {}],
      ]);
      expect(edges.every((e) => e.sign === 1 && e.line === 0 && e.heading === null)).toBe(true);
    });

    // @tg: verifies:: [[tests/frontmatter-edges#Underscore names the target]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Underscore names the target]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#Underscore target key]]
    it('takes the target from `_`, leaving a key named like the edge type as a property', () => {
      const edges = frontmatterEdges({
        works_at: [
          { _: '[[Acme]]', role: 'engineer' },
          { _: '[[Initech]]', works_at: 'remote' },
        ],
      });
      expect(summary(edges)).toEqual([
        ['works_at', 'Acme', { role: 'engineer' }],
        ['works_at', 'Initech', { works_at: 'remote' }],
      ]);
    });

    // @tg: verifies:: [[tests/frontmatter-edges#Single mapping shorthand]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Single mapping shorthand]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#Single mapping shorthand]]
    it('accepts a single mapping in place of a list', () => {
      const edges = frontmatterEdges({ extends: { adds: ['[[Graph Databases]]'], extends: '[[Typed Links in Practice]]' } });
      expect(summary(edges)).toEqual([['extends', 'Typed Links in Practice', { adds: ['[[Graph Databases]]'] }]]);
    });

    // @tg: verifies:: [[tests/frontmatter-edges#Several targets share properties]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Several targets share properties]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#Several targets]]
    it('gives one edge per target link, each with its own copy of the properties', () => {
      const edges = frontmatterEdges({ works_at: { works_at: ['[[Acme]]', '[[Initech|IT]]'], role: 'engineer', since: 2020 } });
      expect(edges.map((e) => [e.target, e.alias, e.props])).toEqual([
        ['Acme', null, { role: 'engineer', since: 2020 }],
        ['Initech', 'IT', { role: 'engineer', since: 2020 }],
      ]);
      expect(edges[0]!.props).not.toBe(edges[1]!.props);
    });

    // @tg: verifies:: [[tests/frontmatter-edges#Malformed mappings are reported]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Malformed mappings are reported]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#Malformed mappings]]
    it('ignores mappings without a target key, reports targets without a link and drops mapping-valued properties', () => {
      const diagnostics: Diagnostic[] = [];
      const edges = frontmatterEdges(
        {
          works_at: [{ role: 'engineer' }, { works_at: 'Acme', role: 'engineer' }, { _: '[[Acme]]', role: { title: 'engineer' }, since: 2020 }],
        },
        'People/Bob.md',
        diagnostics,
      );
      expect(summary(edges)).toEqual([['works_at', 'Acme', { since: 2020 }]]);
      expect(diagnostics.map((d) => [d.path, d.line, d.code, d.message])).toEqual([
        ['People/Bob.md', 0, 'edge-syntax', "Frontmatter edge 'works_at' has no link in `works_at`; it declares no edge"],
        ['People/Bob.md', 0, 'edge-syntax', "Frontmatter edge 'works_at' property 'role' is a mapping; edge properties hold text, numbers, booleans and lists, so it is dropped"],
      ]);
    });

    // @tg: verifies:: [[tests/frontmatter-edges#Graph edges with properties]] {since: "2026-11-30", level: unit}
    // @lat: [[tests/frontmatter-edges#Graph edges with properties]]
    // @tg: verifies:: [[openspec:edge-parsing#Frontmatter edge properties#Same as the inline form]]
    it('builds the same graph edges as the inline form, pinned ids and findings included', () => {
      const inline = vault([note('Acme.md'), note('Bob.md', null, 'works_at:: [[Acme]] {role: engineer, since: 2020, id: "bob-acme"}')]);
      const fm = vault([note('Acme.md'), note('Bob.md', { works_at: [{ works_at: '[[Acme]]', role: 'engineer', since: 2020, id: 'bob-acme' }, { _: 'none' }] })], { frontmatterEdges: true });
      expect([...fm.edges()]).toEqual([...inline.edges()]);
      expect(fm.diagnostics().map((d) => d.code)).toEqual(['edge-syntax']);
      // The vault has no schema notes, so validateVault also reports missing-ontology on Types; only the edge finding matters here.
      expect(validateVault([note('Bob.md', { works_at: { _: 'Acme' } })], { frontmatterEdges: true }).filter((f) => f.code !== 'missing-ontology').map((f) => [f.code, f.path])).toEqual([['edge-syntax', 'Bob.md']]);
    });
  });
});
