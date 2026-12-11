import { describe, expect, it } from 'vitest';
import { applyInverseEdits, Graph, planInverseSync, schemasFromGraph, splitFrontmatter, type InverseSyncOptions } from '../src/index.js';
import { parse as parseYaml } from 'yaml';

const ONTOLOGY = '---\nedgeTypes:\n  worksAt: {from: Person, to: Company, inverseEdge: hasEmployee}\n  friendsWith: {inverseEdge: friendsWith}\n---\n';

/** A vault of note texts; `sync` plans, applies and returns the new texts. */
function vault(files: Record<string, string>, frontmatterEdges = false, yaml = true) {
  const texts = new Map(Object.entries({ 'Types/Edges.md': ONTOLOGY, ...files }));
  const build = () => {
    const paths = [...texts.keys()];
    const graph = new Graph((l) => paths.find((p) => p === `${l}.md` || p.endsWith(`/${l}.md`)) ?? null, undefined, { frontmatterEdges, parseYaml: yaml ? parseYaml : undefined });
    for (const [path, text] of texts) graph.upsertNote({ path, text, frontmatter: (parseYaml(splitFrontmatter(text).yaml ?? '') as Record<string, unknown>) ?? null });
    return graph;
  };
  const sync = (opts: InverseSyncOptions = {}) => {
    const graph = build();
    const plan = planInverseSync(graph, schemasFromGraph(graph, 'Types/'), (p) => texts.get(p) ?? null, opts);
    for (const [path, edits] of plan.edits) texts.set(path, applyInverseEdits(texts.get(path)!, edits).text);
    return plan;
  };
  return { texts, sync };
}

const ada1 = (props: string) => `- worksAt:: [[Acme]]${props ? ` ${props}` : ''}\n`;

describe('maintaining inverse edges', () => {
  // @tg: verifies:: [[tests/inverse-edges#Missing ends are written]] {level: unit}
  // @lat: [[tests/inverse-edges#Missing ends are written]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Missing end written under a heading]]
  it('writes the missing end under a heading, and is idempotent', () => {
    const v = vault({ 'Ada.md': '# Ada\n\n- worksAt:: [[Acme]] {role: engineer}\n- friendsWith:: [[Bob]]\n', 'Acme.md': '# Acme\n\nA company.\n', 'Bob.md': '# Bob\n\n## Relations\n\n- knows:: [[Ada]]\n\n## Notes\n\nText.\n' });
    const plan = v.sync();
    expect(plan.actions.map((a) => [a.kind, a.path])).toEqual([
      ['add', 'Acme.md'],
      ['add', 'Bob.md'],
    ]);
    expect(v.texts.get('Acme.md')).toBe('# Acme\n\nA company.\n\n## Relations\n\n- hasEmployee:: [[Ada]] {role: engineer}\n');
    expect(v.texts.get('Bob.md')).toBe('# Bob\n\n## Relations\n\n- knows:: [[Ada]]\n- friendsWith:: [[Ada]]\n\n## Notes\n\nText.\n');
    expect(v.sync().actions).toEqual([]);
  });

  // @tg: verifies:: [[tests/inverse-edges#Missing ends are written]] {level: unit}
  // @lat: [[tests/inverse-edges#Missing ends are written]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Placement chosen at run time]]
  it('writes at the end of the note or into frontmatter when asked', () => {
    const end = vault({ 'Ada.md': '- worksAt:: [[Acme]]\n', 'Acme.md': 'Text.\n' });
    end.sync({ placement: 'end' });
    expect(end.texts.get('Acme.md')).toBe('Text.\n\n- hasEmployee:: [[Ada]]\n');

    const fm = vault({ 'Ada.md': '- worksAt:: [[Acme]] {role: engineer}\n', 'Cy.md': '- worksAt:: [[Acme]]\n', 'Acme.md': '---\ntype: Company\n---\nText.\n' }, true);
    const plan = fm.sync({ placement: 'frontmatter' });
    expect(fm.texts.get('Acme.md')).toBe('---\ntype: Company\nhasEmployee:\n  - hasEmployee: "[[Ada]]"\n    role: engineer\n  - "[[Cy]]"\n---\nText.\n');
    expect(plan.actions.map((a) => a.text)).toEqual(['hasEmployee: {hasEmployee: "[[Ada]]", role: engineer}', 'hasEmployee: "[[Cy]]"']);
    expect(fm.sync({ placement: 'frontmatter' }).actions).toEqual([]);
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Properties written in frontmatter]]
  it('writes properties into frontmatter for every shape the property can already have, and reads them back', () => {
    const ada = '- worksAt:: [[Acme]] {role: engineer, since: 2020, tags: [core, "on call"], note: "yes", id: ada-acme}\n';
    const ITEM = ['hasEmployee: "[[Ada]]"', 'role: engineer', 'since: 2020', 'tags: [core, "on call"]', 'note: "yes"'];
    const item = (indent: string) => ITEM.map((l, n) => `${indent}${n ? '  ' : '- '}${l}`).join('\n');
    const cases: [string, string][] = [
      ['Text.\n', `---\nhasEmployee:\n${item('  ')}\n---\nText.\n`],
      ['---\ntype: Company\n---\n', `---\ntype: Company\nhasEmployee:\n${item('  ')}\n---\n`],
      ['---\nhasEmployee: "[[Bo]]"\n---\n', `---\nhasEmployee:\n  - "[[Bo]]"\n${item('  ')}\n---\n`],
      ['---\nhasEmployee:\n- "[[Bo]]"\nother: 1\n---\n', `---\nhasEmployee:\n- "[[Bo]]"\n${item('')}\nother: 1\n---\n`],
      ['---\nhasEmployee: ["[[Bo]]"]\n---\n', `---\nhasEmployee: ["[[Bo]]", {hasEmployee: "[[Ada]]", role: engineer, since: 2020, tags: [core, "on call"], note: "yes"}]\n---\n`],
      ['---\nhasEmployee:\n    hasEmployee: "[[Bo]]"\n    role: cto\n---\n', `---\nhasEmployee:\n  - hasEmployee: "[[Bo]]"\n    role: cto\n${item('  ')}\n---\n`],
    ];
    for (const [acme, expected] of cases) {
      const v = vault({ 'Ada.md': ada, 'Bo.md': '', 'Acme.md': acme }, true);
      const plan = v.sync({ placement: 'frontmatter', only: new Set(['Ada.md']) });
      expect(plan.actions.map((a) => [a.kind, a.path, a.text])).toEqual([['add', 'Acme.md', 'hasEmployee: {hasEmployee: "[[Ada]]", role: engineer, since: 2020, tags: [core, "on call"], note: "yes"}']]);
      expect(v.texts.get('Acme.md')).toBe(expected);
      expect(v.sync({ placement: 'frontmatter', only: new Set(['Ada.md']) }).actions).toEqual([]);
    }
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Properties written in frontmatter]]
  it('puts the target under `_` when a property is named like the edge type', () => {
    const v = vault({ 'Ada.md': '- friendsWith:: [[Bob]] {friendsWith: since-school}\n', 'Bob.md': '' }, true);
    v.sync({ placement: 'frontmatter' });
    expect(v.texts.get('Bob.md')).toBe('---\nfriendsWith:\n  - _: "[[Ada]]"\n    friendsWith: "since-school"\n---\n');
    expect(v.sync({ placement: 'frontmatter' }).actions).toEqual([]);
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Frontmatter end rewritten]]
  it('rewrites a frontmatter end that loses a mismatch, in every shape the property can have', () => {
    const ada = '- worksAt:: [[Acme]] {role: engineer}\n';
    const cases: [string, string][] = [
      ['---\nhasEmployee: "[[Ada]]"\n---\n', '---\nhasEmployee: {hasEmployee: "[[Ada]]", role: engineer}\n---\n'],
      ['---\nhasEmployee: {hasEmployee: "[[Ada]]", role: cto}\n---\n', '---\nhasEmployee: {hasEmployee: "[[Ada]]", role: engineer}\n---\n'],
      ['---\nhasEmployee: ["[[Bo]]", "[[Ada]]"]\n---\n', '---\nhasEmployee: ["[[Bo]]", {hasEmployee: "[[Ada]]", role: engineer}]\n---\n'],
      ['---\nhasEmployee:\n  - "[[Bo]]"\n  - hasEmployee: "[[Ada]]"\n    role: cto\n    since: 2019\nother: 1\n---\n', '---\nhasEmployee:\n  - "[[Bo]]"\n  - hasEmployee: "[[Ada]]"\n    role: engineer\nother: 1\n---\n'],
      ['---\nhasEmployee:\n- "[[Ada]]"\n---\n', '---\nhasEmployee:\n- hasEmployee: "[[Ada]]"\n  role: engineer\n---\n'],
      ['---\nhasEmployee:\n  _: "[[Ada]]"\n  role: cto\n---\n', '---\nhasEmployee:\n  hasEmployee: "[[Ada]]"\n  role: engineer\n---\n'],
    ];
    for (const [acme, expected] of cases) {
      const v = vault({ 'Ada.md': ada, 'Bo.md': '', 'Acme.md': acme }, true);
      const plan = v.sync({ placement: 'frontmatter', only: new Set(['Ada.md']) });
      expect(plan.actions.map((a) => [a.kind, a.path, a.text])).toEqual([['update', 'Acme.md', 'hasEmployee: {hasEmployee: "[[Ada]]", role: engineer}']]);
      expect(v.texts.get('Acme.md')).toBe(expected);
      expect(v.sync({ placement: 'frontmatter', only: new Set(['Ada.md']) }).actions).toEqual([]);
    }
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Frontmatter end rewritten]]
  it('keeps a pinned id, writes a plain link when the winner has no properties, and lets a frontmatter end win', () => {
    const pinned = vault({ 'Ada.md': ada1('{role: engineer}'), 'Acme.md': '---\nhasEmployee:\n  - hasEmployee: "[[Ada]]"\n    id: ada-acme\n---\n' }, true);
    pinned.sync({ placement: 'frontmatter' });
    expect(pinned.texts.get('Acme.md')).toBe('---\nhasEmployee:\n  - hasEmployee: "[[Ada]]"\n    role: engineer\n    id: \"ada-acme\"\n---\n');

    const plain = vault({ 'Ada.md': ada1(''), 'Acme.md': '---\nhasEmployee:\n  - hasEmployee: "[[Ada]]"\n    role: cto\n---\n' }, true);
    plain.sync({ placement: 'frontmatter' });
    expect(plain.texts.get('Acme.md')).toBe('---\nhasEmployee:\n  - "[[Ada]]"\n---\n');

    const wins = vault({ 'Ada.md': '---\nworksAt: {worksAt: "[[Acme]]", role: cto}\n---\n', 'Acme.md': '- hasEmployee:: [[Ada]] {role: engineer}\n' }, true);
    wins.sync({ placement: 'frontmatter' });
    expect(wins.texts.get('Acme.md')).toBe('- hasEmployee:: [[Ada]] {role: cto}\n');
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#One run reaches a consistent vault]]
  it('rewrites several entries of one property in the same run, and a second run changes nothing', () => {
    const v = vault(
      {
        'Ada.md': ada1('{role: engineer}'),
        'Bo.md': '- worksAt:: [[Acme]] {role: cto}\n- worksAt:: [[Initech]] {role: cfo}\n',
        'Cy.md': '- worksAt:: [[Acme]] {role: intern, since: 2024}\n- worksAt:: [[Initech]]\n- friendsWith:: [[Di]] {since: 2001}\n',
        'Di.md': '---\nfriendsWith: ["[[Cy]]"]\n---\n',
        'Eve.md': '- worksAt:: [[Initech]] {role: ceo}\n',
        'Acme.md': '---\nhasEmployee: ["[[Ada]]", "[[Bo]]", {hasEmployee: "[[Cy]]", role: cto}]\n---\n',
        'Initech.md': '---\nhasEmployee:\n  - hasEmployee: "[[Bo]]"\n    role: ceo\n    since: 1999\n  - hasEmployee: "[[Cy]]"\n    role: temp\ntype: Company\n---\n',
      },
      true,
    );
    const plan = v.sync({ placement: 'frontmatter' });
    expect(plan.actions.filter((a) => a.kind === 'skip')).toEqual([]);
    expect(v.texts.get('Acme.md')).toBe('---\nhasEmployee: [{hasEmployee: "[[Ada]]", role: engineer}, {hasEmployee: "[[Bo]]", role: cto}, {hasEmployee: "[[Cy]]", role: intern, since: 2024}]\n---\n');
    expect(v.texts.get('Initech.md')).toBe(
      '---\nhasEmployee:\n  - hasEmployee: "[[Bo]]"\n    role: cfo\n  - "[[Cy]]"\n  - hasEmployee: "[[Eve]]"\n    role: ceo\ntype: Company\n---\n',
    );
    expect(v.texts.get('Di.md')).toBe('---\nfriendsWith: [{friendsWith: "[[Cy]]", since: 2001}]\n---\n');
    for (const opts of [{ placement: 'frontmatter' as const }, { placement: 'heading' as const }, { placement: 'frontmatter' as const, propertyWinner: 'last-edited' as const, mtime: () => 0 }]) expect(v.sync(opts).actions).toEqual([]);
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter comments are kept]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter comments are kept]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Comments kept in frontmatter]]
  it('keeps YAML comments when it rewrites or adds frontmatter ends', () => {
    const cases: [string, string][] = [
      ['---\n# top\nhasEmployee: "[[Ada]]"  # Ada note\n---\n', '---\n# top\nhasEmployee:  # Ada note\n  - {hasEmployee: "[[Ada]]", role: engineer}\n  - hasEmployee: "[[Bo]]"\n    role: cto\n---\n'],
      ['---\nhasEmployee: ["[[Ada]]", "[[Bo]]"]  # both\n---\n', '---\nhasEmployee: [{hasEmployee: "[[Ada]]", role: engineer}, {hasEmployee: "[[Bo]]", role: cto}]  # both\n---\n'],
      [
        '---\nhasEmployee:\n  # first\n  - "[[Ada]]"  # inline\n  # between\n  - hasEmployee: "[[Bo]]"  # bo\n    # about the role\n    role: x  # old role\n    gone: 1  # dropped key\n    # inside\n# col0\nother: 1\n---\n',
        '---\nhasEmployee:\n  # first\n  - hasEmployee: "[[Ada]]"  # inline\n    role: engineer\n  # between\n  - hasEmployee: "[[Bo]]"  # bo\n    # about the role\n    role: cto  # old role\n    # dropped key\n    # inside\n# col0\nother: 1\n---\n',
      ],
      ['---\nhasEmployee:\n  - "[[Ada]]"\n# col0 between items\n  - "[[Bo]]"\n---\n', '---\nhasEmployee:\n  - hasEmployee: "[[Ada]]"\n    role: engineer\n# col0 between items\n  - hasEmployee: "[[Bo]]"\n    role: cto\n---\n'],
      ['---\nhasEmployee:  # single mapping\n  hasEmployee: "[[Ada]]"  # target\n  role: x  # r\n---\n', '---\nhasEmployee:  # single mapping\n  - hasEmployee: "[[Ada]]"  # target\n    role: engineer  # r\n  - hasEmployee: "[[Bo]]"\n    role: cto\n---\n'],
    ];
    for (const [acme, expected] of cases) {
      const v = vault({ 'Ada.md': ada1('{role: engineer}'), 'Bo.md': '- worksAt:: [[Acme]] {role: cto}\n', 'Acme.md': acme }, true);
      const plan = v.sync({ placement: 'frontmatter' });
      expect(plan.actions.filter((a) => a.kind === 'skip')).toEqual([]);
      expect(v.texts.get('Acme.md')).toBe(expected);
      expect(v.sync({ placement: 'frontmatter' }).actions).toEqual([]);
    }
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter comments are kept]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter comments are kept]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Comments kept in frontmatter]]
  it('leaves a flow list over several lines alone and reports it', () => {
    const acme = '---\nhasEmployee: [\n  "[[Ada]]",\n]\n---\n';
    const v = vault({ 'Ada.md': ada1('{role: engineer}'), 'Bo.md': '- worksAt:: [[Acme]]\n', 'Acme.md': acme }, true);
    const plan = v.sync({ placement: 'frontmatter' });
    expect(plan.actions.map((a) => [a.kind, a.text])).toEqual([
      ['skip', 'properties differ, but its frontmatter entry was not found; make them agree by hand'],
      ['skip', 'its frontmatter property hasEmployee is a flow collection over several lines'],
    ]);
    expect(v.texts.get('Acme.md')).toBe(acme);
  });

  // @tg: verifies:: [[tests/inverse-edges#Frontmatter ends keep their properties]] {level: unit}
  // @lat: [[tests/inverse-edges#Frontmatter ends keep their properties]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Frontmatter end shared with other links]]
  it('reports a frontmatter end it cannot rewrite on its own, and changes nothing', () => {
    const shared = vault({ 'Ada.md': ada1('{role: engineer}'), 'Bo.md': '- worksAt:: [[Acme]] {role: cto}\n', 'Acme.md': '---\nhasEmployee: {hasEmployee: ["[[Ada]]", "[[Bo]]"], role: cto}\n---\n' }, true);
    const before = new Map(shared.texts);
    const plan = shared.sync({ placement: 'frontmatter' });
    expect(plan.actions.map((a) => [a.kind, a.path, a.text])).toEqual([['skip', 'Acme.md', 'properties differ, but its frontmatter entry lists other links too; make them agree by hand']]);
    expect(shared.texts).toEqual(before);

    const noYaml = vault({ 'Ada.md': ada1('{role: engineer}'), 'Acme.md': '---\nhasEmployee: "[[Ada]]"\n---\n' }, true, false);
    expect(noYaml.sync({ placement: 'frontmatter' }).actions.map((a) => a.kind)).toEqual(['skip']);
  });

  // @tg: verifies:: [[tests/inverse-edges#Mismatches are fixed]] {level: unit}
  // @lat: [[tests/inverse-edges#Mismatches are fixed]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Declared direction wins]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Last edited wins]]
  it('rewrites the properties of the losing end', () => {
    const files = { 'Ada.md': '- worksAt:: [[Acme]] {role: engineer, since: 2020}\n', 'Acme.md': '- hasEmployee:: [[Ada]] {role: manager, id: e1} trailing\n' };
    const declared = vault(files);
    declared.sync();
    expect(declared.texts.get('Acme.md')).toBe('- hasEmployee:: [[Ada]] {role: engineer, since: 2020, id: e1} trailing\n');
    const last = vault(files);
    last.sync({ propertyWinner: 'last-edited', mtime: (p) => (p === 'Acme.md' ? 2 : 1) });
    expect(last.texts.get('Ada.md')).toBe('- worksAt:: [[Acme]] {role: manager}\n');
    expect(last.sync({ propertyWinner: 'last-edited', mtime: (p) => (p === 'Acme.md' ? 2 : 1) }).actions).toEqual([]);
  });

  // @tg: verifies:: [[tests/inverse-edges#Deleted edges are mirrored on request]] {level: unit}
  // @lat: [[tests/inverse-edges#Deleted edges are mirrored on request]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Deletion mirrored]]
  it('removes a lone end only when deletionWinner is not keep, deciding by the declared side or the last edit', () => {
    const files = { 'Ada.md': 'No longer works there.\n', 'Acme.md': '- hasEmployee:: [[Ada]]\n', 'Bob.md': '- worksAt:: [[Acme]]\n' };
    // keep, the default: every lone end is completed.
    const keep = vault(files);
    expect(keep.sync({ placement: 'end' }).actions.map((a) => [a.kind, a.path])).toEqual([
      ['add', 'Ada.md'],
      ['add', 'Acme.md'],
    ]);
    // declared: an end written with the inverse name lost its declared end.
    const declared = vault(files);
    expect(declared.sync({ placement: 'end', deletionWinner: 'declared' }).actions.map((a) => [a.kind, a.path])).toEqual([
      ['remove', 'Acme.md'],
      ['add', 'Acme.md'],
    ]);
    expect(declared.texts.get('Acme.md')).toBe('- hasEmployee:: [[Bob]]\n');
    // last-edited: the end is left over when its other note changed later.
    const times: Record<string, number> = { 'Ada.md': 3, 'Acme.md': 2, 'Bob.md': 1 };
    const last = vault(files);
    const plan = last.sync({ placement: 'end', deletionWinner: 'last-edited', mtime: (p) => times[p] ?? null });
    expect(plan.actions.map((a) => [a.kind, a.path])).toEqual([
      ['remove', 'Acme.md'],
      ['remove', 'Bob.md'],
    ]);
    // Symmetric edges have no declared side, so declared never removes them.
    const sym = vault({ 'Ada.md': '- friendsWith:: [[Bob]]\n', 'Bob.md': '' });
    expect(sym.sync({ deletionWinner: 'declared' }).actions.map((a) => a.kind)).toEqual(['add']);
  });

  // @tg: verifies:: [[tests/inverse-edges#Mismatches are fixed]] {level: unit}
  // @lat: [[tests/inverse-edges#Mismatches are fixed]]
  // @tg: verifies:: [[tests/inverse-edges#Deleted edges are mirrored on request]] {level: unit}
  // @lat: [[tests/inverse-edges#Deleted edges are mirrored on request]]
  // @tg: verifies:: [[openspec:schema-notes#Maintain inverse edges#Sources of truth chosen separately]]
  it('chooses the source of truth for properties and for deletions separately', () => {
    const files = { 'Ada.md': '- worksAt:: [[Acme]] {role: engineer}\n', 'Acme.md': '- hasEmployee:: [[Ada]] {role: manager}\n- hasEmployee:: [[Bob]]\n', 'Bob.md': '' };
    const times: Record<string, number> = { 'Ada.md': 1, 'Acme.md': 2, 'Bob.md': 3 };
    const mtime = (p: string) => times[p] ?? null;
    // Properties from the last-edited note (Acme), deletions by the declared side (Acme's lone hasEmployee is left over).
    const a = vault(files);
    expect(a.sync({ placement: 'end', propertyWinner: 'last-edited', deletionWinner: 'declared', mtime }).actions.map((x) => [x.kind, x.path])).toEqual([
      ['update', 'Ada.md'],
      ['remove', 'Acme.md'],
    ]);
    // Properties from the declared end, deletions by the last edit (Bob changed after Acme, so the lone end is left over too).
    const b = vault(files);
    expect(b.sync({ placement: 'end', propertyWinner: 'declared', deletionWinner: 'last-edited', mtime }).actions.map((x) => [x.kind, x.path])).toEqual([
      ['update', 'Acme.md'],
      ['remove', 'Acme.md'],
    ]);
    expect(b.texts.get('Acme.md')).toBe('- hasEmployee:: [[Ada]] {role: engineer}\n');
  });

  // @tg: verifies:: [[tests/inverse-edges#Missing ends are written]] {level: unit}
  // @lat: [[tests/inverse-edges#Missing ends are written]]
  it('limits a sync to the notes given, and leaves stale edits out', () => {
    const v = vault({ 'Ada.md': '- worksAt:: [[Acme]]\n', 'Bob.md': '- worksAt:: [[Acme]]\n', 'Acme.md': '' });
    const plan = v.sync({ only: new Set(['Bob.md']) });
    expect(plan.actions.map((a) => a.cause.path)).toEqual(['Bob.md']);
    expect(applyInverseEdits('changed\n', [{ op: 'replace', line: 0, expect: 'old', text: 'new' }])).toEqual({ text: 'changed\n', stale: 1 });
  });
});
