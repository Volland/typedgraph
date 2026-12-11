import { describe, expect, it } from 'vitest';
import { BuiltinEngine, buildLatGraph, checkDocuments, Graph, LatIndex, mergeSchemas, readSchemaNote, schemasFromGraph, schemaSetFromNotes, trackTypeAliases, validateSchemas, type NoteInput } from '../src/index.js';
import { withoutStyles } from './support/plain.js';

function vault(notes: NoteInput[]) {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((l) => {
    for (const p of paths) if (p === `${l}.md` || p.endsWith(`/${l}.md`)) return p;
    return null;
  });
  for (const n of notes) graph.upsertNote(n);
  return graph;
}

const note = (path: string, frontmatter: Record<string, unknown>, text = ''): NoteInput => ({ path, text, frontmatter });
const codes = (ds: { code?: string }[]) => ds.map((d) => d.code);

describe('type aliases', () => {
  // @tg: verifies:: [[tests/schema-notes#Type aliases#Aliases read]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Aliases read]]
  // @tg: verifies:: [[openspec:schema-notes#Type aliases#List of aliases]]
  // @tg: verifies:: [[openspec:schema-notes#Type aliases#Alias equal to the type's name]]
  it('reads one alias or a list, drops repeats and ignores the type own name', () => {
    const one = readSchemaNote('Types/Decision.md', { schema: { aliases: 'ADR' } });
    expect(one.types[0]!.aliases).toEqual(['ADR']);
    const many = readSchemaNote('Types/All.md', { schemas: { Decision: { aliases: ['ADR', 'Choice', 'ADR', 'Decision'] } } });
    expect(many.types[0]!.aliases).toEqual(['ADR', 'Choice']);
    expect(withoutStyles(many.diagnostics)).toEqual([{ path: 'Types/All.md', line: 0, column: 0, message: "Type 'Decision': Alias 'Decision' is the type's own name; ignored", code: 'invalid-declaration' }]);
    const bad = readSchemaNote('Types/All.md', { schemas: { Decision: { aliases: { x: 1 } } } });
    expect(bad.types[0]!.aliases).toBeUndefined();
    expect(codes(bad.diagnostics)).toEqual(['invalid-declaration']);
    // A type without aliases reads exactly as before.
    expect('aliases' in readSchemaNote('Types/Plain.md', { schema: {} }).types[0]!).toBe(false);
    // `aliases` is a known key, so a strict (newer minor) note does not report it.
    expect(readSchemaNote('Types/S.md', { tgs: '0.8', schema: { aliases: ['X'] } }).diagnostics).toEqual([]);
    const set = schemaSetFromNotes([many]);
    expect([...set.aliases]).toEqual([
      ['ADR', 'Decision'],
      ['Choice', 'Decision'],
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Note typed with an alias validated]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Note typed with an alias validated]]
  // @tg: verifies:: [[openspec:schema-notes#Type aliases#Single alias]]
  it('validates a note typed with an alias against the primary type', () => {
    const notes = [
      note('Types/Decision.md', { schema: { aliases: 'ADR', properties: { status: { required: true } } } }),
      note('Types/Constraint.md', { schema: {} }),
      note('Types/edges.md', { edgeTypes: { constrains: { from: 'Constraint', to: 'Decision' } } }),
      note('adr.md', { type: 'ADR' }),
      note('limit.md', { type: 'Constraint' }, '- constrains:: [[adr]]\n'),
    ];
    // Not relabeled: validation resolves the alias itself.
    const raw = vault(notes);
    const set = schemasFromGraph(raw, 'Types/');
    expect(raw.node('adr.md')!.labels).toEqual(['ADR']);
    expect(withoutStyles(validateSchemas(raw, set))).toEqual([{ path: 'adr.md', line: 0, column: 0, code: 'missing-property', message: "Missing required property 'status' for type Decision" }]);
    expect(mergeSchemas(['ADR'], set.schemas, set.aliases)!.type).toBe('Decision');
    expect(mergeSchemas(['ADR'], set.schemas)).toBeNull();
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Alias conflicts reported]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Alias conflicts reported]]
  // @tg: verifies:: [[openspec:schema-notes#Type alias conflicts#Alias clashes with a type]]
  // @tg: verifies:: [[openspec:schema-notes#Type alias conflicts#Alias declared by two types]]
  it('lets a declared type name win over an alias, and the first of two aliases by path', () => {
    const set = schemaSetFromNotes([
      readSchemaNote('Types/B.md', { schemas: { ADR: {}, Option: { aliases: ['Choice', 'Pick'] } } }),
      readSchemaNote('Types/A.md', { schemas: { Decision: { aliases: ['ADR', 'Choice'] } } }),
    ]);
    // The type ADR wins although Types/A.md sorts first; of the two Choice aliases, the one in Types/A.md wins.
    expect([...set.schemas.keys()]).toEqual(['Decision', 'ADR', 'Option']);
    expect(set.schemas.get('Decision')!.aliases).toEqual(['Choice']);
    expect(set.schemas.get('Option')!.aliases).toEqual(['Pick']);
    expect(Object.fromEntries(set.aliases)).toEqual({ Choice: 'Decision', Pick: 'Option' });
    expect(withoutStyles(set.diagnostics)).toEqual([
      { path: 'Types/A.md', line: 0, column: 0, code: 'duplicate-declaration', message: "Alias 'ADR' of type 'Decision' clashes with the type 'ADR' in Types/B.md; using Types/B.md" },
      { path: 'Types/B.md', line: 0, column: 0, code: 'duplicate-declaration', message: "Alias 'Choice' of type 'Option' clashes with the alias of 'Decision' in Types/A.md; using Types/A.md" },
    ]);
    // An alias that names a type declared later, in the same note: the type still wins.
    const same = schemaSetFromNotes([readSchemaNote('Types/A.md', { schemas: { Agent: { aliases: 'Person' }, Person: {} } })]);
    expect(same.aliases.size).toBe(0);
    expect(same.schemas.get('Agent')!.aliases).toBeUndefined();
    expect(same.diagnostics.map((d) => d.message)).toEqual(["Alias 'Person' of type 'Agent' clashes with the type 'Person' in Types/A.md; using the first declaration"]);
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Aliases in declarations resolved]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Aliases in declarations resolved]]
  // @tg: verifies:: [[openspec:schema-notes#Aliases in type references#Edge target written as an alias]]
  // @tg: verifies:: [[openspec:schema-notes#Aliases in type references#Supertype written as an alias]]
  it('resolves aliases used in declarations and warns', () => {
    const set = schemaSetFromNotes([
      readSchemaNote('Types/code.md', {
        schemas: {
          Decision: { aliases: 'ADR', edges: { supersedes: ['ADR', 'Decision'] }, elements: { option: { type: 'ADR', elements: { why: { type: ['ADR'] } } } } },
          Requirement: { edges: ['refines'] },
        },
        edgeTypes: { motivated_by: { from: 'ADR', to: ['Requirement', 'ADR'] } },
      }),
    ]);
    const d = set.schemas.get('Decision')!;
    expect(d.edges![0]!.targets).toEqual(['Decision']);
    expect(d.elements![0]!.types).toEqual(['Decision']);
    expect(d.elements![0]!.elements[0]!.types).toEqual(['Decision']);
    const mb = set.edgeTypes.get('motivated_by')!;
    expect([mb.from, mb.to]).toEqual([['Decision'], ['Requirement', 'Decision']]);
    expect(set.schemas.get('Requirement')!.edges).toEqual([{ type: 'refines', targets: null, many: true, required: false }]);
    expect(set.diagnostics.map((x) => [x.code, x.message])).toEqual([
      ['type-alias', "Type 'Decision': edge 'supersedes' names 'ADR', an alias of 'Decision'; use the primary name 'Decision'"],
      ['type-alias', "Type 'Decision', element 'option': `type` names 'ADR', an alias of 'Decision'; use the primary name 'Decision'"],
      ['type-alias', "Type 'Decision', element 'option', element 'why': `type` names 'ADR', an alias of 'Decision'; use the primary name 'Decision'"],
      ['type-alias', "Edge type 'motivated_by': `from` names 'ADR', an alias of 'Decision'; use the primary name 'Decision'"],
      ['type-alias', "Edge type 'motivated_by': `to` names 'ADR', an alias of 'Decision'; use the primary name 'Decision'"],
    ]);
    // `is` written with an alias inherits from the primary type; through the type's own alias it is a self-reference.
    const inh = schemaSetFromNotes([
      readSchemaNote('Types/code.md', {
        schemas: {
          Party: { aliases: 'LegalEntity', properties: { name: { type: 'text', required: true } } },
          Person: { is: 'LegalEntity' },
          Robot: { aliases: 'Bot', is: ['Bot', 'Party'] },
        },
      }),
    ]);
    expect(inh.schemas.get('Person')!.is).toEqual(['Party']);
    expect(inh.supertypes.get('Person')).toEqual(['Party']);
    expect(inh.schemas.get('Person')!.properties.map((p) => p.name)).toEqual(['name']);
    expect(inh.schemas.get('Robot')!.is).toEqual(['Party']);
    expect(inh.diagnostics.map((x) => [x.code, x.message])).toEqual([
      ['type-alias', "Type 'Person': `is` names 'LegalEntity', an alias of 'Party'; use the primary name 'Party'"],
      ['type-alias', "Type 'Robot': `is` names 'Bot', an alias of 'Robot'; use the primary name 'Robot'"],
      ['inheritance-cycle', "Type 'Robot': `is` names the type itself"],
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Graph labels use the primary name]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Graph labels use the primary name]]
  // @tg: verifies:: [[openspec:graph-model#Type aliases resolve to the primary name#Note typed with an alias]]
  // @tg: verifies:: [[openspec:graph-model#Type aliases resolve to the primary name#Alias and primary name together]]
  // @tg: verifies:: [[openspec:graph-model#Type aliases resolve to the primary name#Alias added later]]
  it('labels and types nodes by the primary name, and relabels when the aliases change', () => {
    const graph = new Graph(() => null, undefined, { typeAliases: new Map([['ADR', 'Decision']]) });
    graph.upsertNote(note('a.md', { type: 'ADR' }));
    graph.upsertNote(note('b.md', { type: [' ADR', 'Decision'] }));
    graph.upsertNote(note('c.md', { type: 'Choice', types: ['Choice', 'Other'] }));
    graph.upsertNote(note('d.md', { title: 'untyped' }));
    expect(graph.node('a.md')!.labels).toEqual(['Decision']);
    expect(graph.node('a.md')!.props.type).toBe('Decision');
    expect(graph.node('b.md')!.labels).toEqual(['Decision']);
    expect(graph.node('b.md')!.props.type).toEqual(['Decision']);
    expect(new BuiltinEngine(graph).run('MATCH (d:Decision) RETURN d.path ORDER BY d.path').rows.map((r) => r[0])).toEqual(['a.md', 'b.md']);

    const changed: string[][] = [];
    graph.onChange((p) => changed.push(p));
    graph.setTypeAliases(new Map([['ADR', 'Decision']]));
    expect(changed).toEqual([]);
    graph.setTypeAliases(new Map([['Choice', 'Decision']]));
    expect(changed).toEqual([['a.md', 'b.md', 'c.md']]);
    expect(graph.node('a.md')!.labels).toEqual(['ADR']);
    expect(graph.node('a.md')!.props.type).toBe('ADR');
    expect(graph.node('b.md')!.labels).toEqual(['ADR', 'Decision']);
    expect(graph.node('c.md')!.labels).toEqual(['Decision', 'Other']);
    expect(graph.node('c.md')!.props).toMatchObject({ type: 'Decision', types: ['Decision', 'Other'] });
    expect(graph.node('d.md')!.labels).toEqual([]);
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Lattice files typed with an alias]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Lattice files typed with an alias]]
  it('gives lattice sections of a file typed with an alias the primary label and its document rules', () => {
    const set = schemaSetFromNotes([readSchemaNote('Types/code.md', { schemas: { Decision: { aliases: 'ADR', elements: { option: { required: true } } }, Constraint: {} }, edgeTypes: { motivated_by: { from: 'Decision', to: 'Constraint' } } })]);
    const index = new LatIndex([
      { path: 'lat.md/adrs.md', text: '---\ntype: ADR\n---\n# ADRs\n\nRecords.\n\n## Tokens\n\nShort-lived.\n\n- motivated_by:: [[limits#Session]]\n' },
      { path: 'lat.md/limits.md', text: '---\ntype: Constraint\n---\n# Limits\n\nRules.\n\n## Session\n\nFifteen minutes.\n' },
    ]);
    const graph = buildLatGraph(index, { schemas: set }).graph;
    expect(graph.node('lat.md/adrs#ADRs#Tokens')!.labels).toEqual(['Section', 'Decision']);
    expect(validateSchemas(graph, set)).toEqual([]);
    expect(checkDocuments(index, null, set).map((f) => f.kind)).toEqual(['missing-element']);
  });

  // @tg: verifies:: [[tests/schema-notes#Type aliases#Aliases follow the schema folder]] {since: "0.33.0", level: unit}
  // @lat: [[tests/schema-notes#Type aliases#Aliases follow the schema folder]]
  it('follows the schema folder as schema notes change', () => {
    const graph = vault([note('adr.md', { type: 'ADR' }), note('Types/Decision.md', { schema: { aliases: 'ADR' } })]);
    const tracker = trackTypeAliases(graph, () => 'Types/');
    expect(graph.node('adr.md')!.labels).toEqual(['Decision']);
    graph.upsertNote(note('Types/Decision.md', { schema: {} }));
    expect(graph.node('adr.md')!.labels).toEqual(['ADR']);
    graph.upsertNote(note('Types/Decision.md', { schema: { aliases: ['ADR'] } }));
    expect(graph.node('adr.md')!.labels).toEqual(['Decision']);
    tracker.dispose();
    graph.removeNote('Types/Decision.md');
    expect(graph.node('adr.md')!.labels).toEqual(['Decision']);
    tracker.refresh();
    expect(graph.node('adr.md')!.labels).toEqual(['ADR']);
  });
});
