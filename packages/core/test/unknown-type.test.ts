import { describe, expect, it } from 'vitest';
import { BUILTIN_TYPES, Graph, readSchemaNote, schemaSetFromNotes, severityOf, validateSchemas, validateVault, type NoteInput, type SchemaSet } from '../src/index.js';

const setOf = (notes: Record<string, Record<string, unknown>>): SchemaSet => schemaSetFromNotes(Object.entries(notes).map(([p, fm]) => readSchemaNote(p, fm)));
const unknown = (set: SchemaSet) => set.diagnostics.filter((d) => d.code === 'unknown-type').map((d) => `${d.path}: ${d.message}`);

function vault(notes: NoteInput[]): Graph {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((l) => [...paths].find((p) => p === `${l}.md` || p.endsWith(`/${l}.md`)) ?? null);
  for (const n of notes) graph.upsertNote(n);
  return graph;
}
const note = (path: string, type: string | string[], text = ''): NoteInput => ({ path, text, frontmatter: { type } });

const PEOPLE = {
  tgs: '0.8',
  schemas: {
    Person: {
      edges: { worksAt: ['Company', 'Organisation'], knows: null },
      elements: { role: { type: 'Duty', elements: { scope: { type: ['Company', 'Team'] } } } },
    },
    Company: {},
  },
  edgeTypes: { knows: { from: 'Person', to: ['Person', 'Persn'] }, employs: { from: 'Compnay', to: 'Person' } },
};

describe('unknown-type', () => {
  // @tg: verifies:: [[tests/unknown-type#Declarations name undeclared types]] {level: unit}
  // @lat: [[tests/unknown-type#Declarations name undeclared types]]
  // @tg: verifies:: [[openspec:schema-notes#Unknown type names#Typo in an edge endpoint]]
  it('reports each undeclared name in from, to, edge rule targets and element types, nested ones too', () => {
    const set = setOf({ 'Types/People.md': PEOPLE });
    expect(unknown(set).sort()).toEqual([
      "Types/People.md: Edge type 'employs': `from` names 'Compnay', which is not a declared type",
      "Types/People.md: Edge type 'knows': `to` names 'Persn', which is not a declared type",
      "Types/People.md: Element <role> of type 'Person': `type` names 'Duty', which is not a declared type",
      "Types/People.md: Element <scope> of type 'Person': `type` names 'Team', which is not a declared type",
      "Types/People.md: Type 'Person': edge 'worksAt' names 'Organisation', which is not a declared type",
    ]);
    expect(set.diagnostics.every((d) => d.code === 'unknown-type')).toBe(true);
  });

  // @tg: verifies:: [[tests/unknown-type#Unknown names are kept]] {level: unit}
  // @lat: [[tests/unknown-type#Unknown names are kept]]
  it('keeps the unknown name, so the known ones still work and an endpoint of unknown types accepts no typed node', () => {
    const set = setOf({ 'Types/People.md': PEOPLE });
    expect(set.schemas.get('Person')!.edges!.find((r) => r.type === 'worksAt')!.targets).toEqual(['Company', 'Organisation']);
    expect(set.edgeTypes.get('employs')!.from).toEqual(['Compnay']);
    const graph = vault([
      { path: 'Types/People.md', text: '', frontmatter: PEOPLE },
      note('Ada.md', 'Person', '- worksAt:: [[Acme]]\n'),
      note('Acme.md', 'Company', '- employs:: [[Ada]]\n'),
    ]);
    const codes = validateSchemas(graph, set).map((d) => `${d.path}:${d.code}`);
    expect(codes).toEqual(['Acme.md:wrong-source-type']);
  });

  // @tg: verifies:: [[tests/unknown-type#Notes of undeclared types]] {level: unit}
  // @lat: [[tests/unknown-type#Notes of undeclared types]]
  // @tg: verifies:: [[openspec:schema-notes#Unknown type names#Note of an undeclared type]]
  it('reports each written type of a note that no schema declares, and still applies the declared ones', () => {
    const notes = [{ path: 'Types/People.md', text: '', frontmatter: { schemas: { Person: { properties: { name: { kind: 'text', required: true } } } } } }, note('Bob.md', ['Person', 'Robot']), note('R2.md', 'Robot')];
    const set = setOf({ 'Types/People.md': notes[0]!.frontmatter! });
    const found = validateSchemas(vault(notes), set).map((d) => `${d.path}:${d.code}:${d.message}`);
    expect(found).toEqual([
      "Bob.md:unknown-type:Type 'Robot' is not a declared type",
      "Bob.md:missing-property:Missing required property 'name' for type Person, Robot",
      "R2.md:unknown-type:Type 'Robot' is not a declared type",
    ]);
  });

  // @tg: verifies:: [[tests/unknown-type#Supertypes are declared types]] {level: unit}
  // @lat: [[tests/unknown-type#Supertypes are declared types]]
  it('counts abstract types and supertypes as declared', () => {
    const fm = { tgs: '0.8', schemas: { Entity: { abstract: true }, Person: { is: 'Entity' } }, edgeTypes: { owns: { from: 'Entity', to: 'Entity' } } };
    const set = setOf({ 'Types/T.md': fm });
    expect(set.diagnostics).toEqual([]);
    expect(validateSchemas(vault([{ path: 'Types/T.md', text: '', frontmatter: fm }, note('Ann.md', 'Person')]), set)).toEqual([]);
  });

  // @tg: verifies:: [[tests/unknown-type#Built-in types are declared]] {level: unit}
  // @lat: [[tests/unknown-type#Built-in types are declared]]
  // @tg: verifies:: [[openspec:schema-notes#Unknown type names#Built-in node types]]
  it('counts the built-in Section, CodeFile, CodeSymbol and Element as declared without a schema', () => {
    expect([...BUILTIN_TYPES]).toEqual(['Section', 'CodeFile', 'CodeSymbol', 'Element']);
    const fm = { schemas: { Decision: { edges: { about: 'Section' }, elements: { snippet: { type: 'CodeSymbol' } } } }, edgeTypes: { implements: { from: ['CodeSymbol', 'CodeFile'], to: 'Decision' }, cites: { from: 'Element', to: 'Section' } } };
    const set = setOf({ 'Types/T.md': fm });
    expect(set.diagnostics).toEqual([]);
    const notes = [{ path: 'Types/T.md', text: '', frontmatter: fm }, note('Overview.md', ['Decision', 'Section']), note('store.ts.md', 'CodeFile'), note('opt.md', 'Element')];
    expect(validateSchemas(vault(notes), set)).toEqual([]);
  });

  // @tg: verifies:: [[tests/unknown-type#Edge types alone stay quiet]] {level: unit}
  // @lat: [[tests/unknown-type#Edge types alone stay quiet]]
  // @tg: verifies:: [[openspec:schema-notes#Unknown type names#Edge types only]]
  it('reports nothing when no type is declared, as in an ontology of edge types only', () => {
    const fm = { edgeTypes: { cites: { from: 'Paper', to: 'Paper' } } };
    const set = setOf({ 'Types/core.md': fm });
    expect(set.diagnostics).toEqual([]);
    expect(validateSchemas(vault([{ path: 'Types/core.md', text: '', frontmatter: fm }, note('P1.md', 'Paper', '- cites:: [[P2]]\n'), note('P2.md', 'Paper')]), set)).toEqual([]);
  });

  // @tg: verifies:: [[tests/unknown-type#A warning in tg validate]] {level: unit}
  // @lat: [[tests/unknown-type#A warning in tg validate]]
  it('is a warning in tg validate, also with --schema-only', () => {
    expect(severityOf('unknown-type')).toBe('warning');
    const notes: NoteInput[] = [{ path: 'Types/People.md', text: '', frontmatter: PEOPLE }, note('Bob.md', 'Robot')];
    const all = validateVault(notes).filter((f) => f.code === 'unknown-type');
    expect(all.map((f) => [f.path, f.line, f.severity])).toEqual([['Bob.md', null, 'warning'], ...Array(5).fill(['Types/People.md', null, 'warning'])]);
    expect(validateVault(notes, { schemaOnly: true }).filter((f) => f.code === 'unknown-type')).toHaveLength(5);
  });
});
