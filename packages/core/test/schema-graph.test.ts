import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { BuiltinEngine, Graph, joinSchemaGraph, notePathOf, readSchemaNote, schemaGraph, schemaSetFromNotes, splitFrontmatter, validateSchemas, type GraphView, type SchemaSet } from '../src/index.js';

const GALLERY = join(__dirname, '../../../ontologies');
const META = join(GALLERY, 'schema/Types/schema-types.md');

function setOf(notes: Record<string, string>): SchemaSet {
  return schemaSetFromNotes(Object.entries(notes).map(([path, yaml]) => readSchemaNote(path, parseYaml(yaml) as Record<string, unknown>)));
}

function fileSet(paths: string[]): SchemaSet {
  return schemaSetFromNotes(
    paths.map((p) => {
      const { yaml } = splitFrontmatter(readFileSync(p, 'utf8'));
      return readSchemaNote(p, parseYaml(yaml ?? '') as Record<string, unknown>);
    }),
  );
}

const rows = (g: GraphView, q: string) => new BuiltinEngine(g).run(q).rows;

const SAMPLE = {
  'Types/sample.md': `
schemas:
  Party: {abstract: true, properties: {name: {kind: text, required: true}}}
  Person:
    is: Party
    aliases: [Human]
    description: A human being.
    properties:
      born: date
      status: {values: [active, gone], default: active}
    edges:
      works_at: {target: Company, required: true}
      knows: [Person, Robot]
    elements:
      quote:
        type: Quote
        attributes: {id: text}
        elements: {source: Where it was said.}
    sections:
      Background: {required: true, description: Where they come from.}
  Company: {is: Party, uri: "schema:Organization"}
edgeTypes:
  works_at: {from: Person, to: Company, inverseEdge: employs, properties: {since: date}}
  knows: {from: Person, to: Person, inverseEdge: knows}
`,
};

describe('schema graph', () => {
  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Types, edge types and what they hold]]
  it('makes a node of every type, edge type, property, rule, element and section', () => {
    const g = schemaGraph(setOf(SAMPLE));
    expect(rows(g, 'MATCH (t:`tgs:SchemaType`) WHERE t.declared RETURN t.name ORDER BY t.name')).toEqual([['Company'], ['Party'], ['Person']]);
    expect(rows(g, "MATCH (t:`tgs:SchemaType` {name: 'Person'}) RETURN t.description, t.aliases, t.openEdges, t.abstract, t.note")).toEqual([['A human being.', ['Human'], false, false, 'Types/sample.md']]);
    expect(rows(g, "MATCH (t:`tgs:SchemaType` {name: 'Company'}) RETURN t.iri")).toEqual([['https://schema.org/Organization']]);
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Person'})-[r:`tgs:has_property`]->(p:`tgs:SchemaProperty`) RETURN p.name, p.kind, p.values, p.default, r.order ORDER BY r.order")).toEqual([
      ['born', 'date', null, null, 1],
      ['status', 'text', ['active', 'gone'], 'active', 2],
    ]);
    // Inherited properties are reached through tgs:subtype_of.
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Person'})-[:`tgs:subtype_of`*0..]->()-[:`tgs:has_property`]->(p {required: true}) RETURN p.name")).toEqual([['name']]);
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Person'})-[:`tgs:allows_edge`]->(r:`tgs:SchemaEdgeRule`)-[:`tgs:rule_edge_type`]->(e:`tgs:SchemaEdgeType`) OPTIONAL MATCH (r)-[:`tgs:rule_target`]->(t) RETURN e.name, r.required, t.name ORDER BY e.name, t.name")).toEqual([
      ['knows', false, 'Person'],
      ['knows', false, 'Robot'],
      ['works_at', true, 'Company'],
    ]);
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Person'})-[:`tgs:has_element`]->(q:`tgs:SchemaElement`)-[:`tgs:element_type`]->(t) MATCH (q)-[:`tgs:has_element`]->(s) MATCH (q)-[:`tgs:has_attribute`]->(a) RETURN q.name, t.name, s.name, s.description, a.name")).toEqual([['quote', 'Quote', 'source', 'Where it was said.', 'id']]);
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Person'})-[:`tgs:has_section`]->(s:`tgs:SchemaSection`) RETURN s.name, s.required, s.description")).toEqual([['Background', true, 'Where they come from.']]);
    // Every node but the schema note's is a tgs:SchemaDeclaration, the abstract supertype.
    expect(rows(g, 'MATCH (n) WHERE NOT n:`tgs:SchemaDeclaration` RETURN labels(n)')).toEqual([[['tgs:SchemaFile']]]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Declared by their schema file]]
  it('links each declared type and edge type to the schema note that declares it', () => {
    const g = schemaGraph(setOf({ ...SAMPLE, 'Types/extra.md': 'schemas:\n  Robot: {}\n' }));
    expect(rows(g, 'MATCH (n:`tgs:SchemaFile`) RETURN n.name, n.file ORDER BY n.file')).toEqual([
      ['extra', 'Types/extra.md'],
      ['sample', 'Types/sample.md'],
    ]);
    expect(rows(g, "MATCH (d)-[:`tgs:declared_by`]->(:`tgs:SchemaFile` {name: 'sample'}) RETURN d.name ORDER BY d.name")).toEqual([['Company'], ['Party'], ['Person'], ['employs'], ['knows'], ['works_at']]);
    expect(rows(g, "MATCH (:`tgs:SchemaType` {name: 'Robot'})-[:`tgs:declared_by`]->(n) RETURN n.file")).toEqual([['Types/extra.md']]);
    // Built-in and undeclared names have no note.
    expect(rows(g, 'MATCH (t:`tgs:SchemaType`) OPTIONAL MATCH (t)-[d:`tgs:declared_by`]->() WITH t, count(d) AS n WHERE n = 0 RETURN t.name ORDER BY t.name')).toEqual([['CodeFile'], ['CodeSymbol'], ['Element'], ['Quote'], ['Section']]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Inverses and undeclared names]]
  it('gives inverse names their own node, marks symmetric types, and keeps undeclared and built-in names', () => {
    const g = schemaGraph(setOf(SAMPLE));
    expect(rows(g, 'MATCH (i:`tgs:SchemaEdgeType`)-[:`tgs:inverse_of`]->(e) RETURN i.name, i.inverse, e.name, e.symmetric ORDER BY i.name')).toEqual([
      ['employs', true, 'works_at', false],
      ['knows', false, 'knows', true],
    ]);
    expect(rows(g, "MATCH (:`tgs:SchemaEdgeType` {name: 'employs'})-[:`tgs:edge_from`]->(f) MATCH (:`tgs:SchemaEdgeType` {name: 'employs'})-[:`tgs:edge_to`]->(t) RETURN f.name, t.name")).toEqual([['Company', 'Person']]);
    expect(rows(g, "MATCH (t:`tgs:SchemaType` {name: 'Robot'}) RETURN t.declared, t.builtin")).toEqual([[false, false]]);
    expect(rows(g, 'MATCH (t:`tgs:SchemaType` {builtin: true}) RETURN t.name ORDER BY t.name')).toEqual([['CodeFile'], ['CodeSymbol'], ['Element'], ['Section']]);
    expect(rows(g, "MATCH (:`tgs:SchemaEdgeType` {name: 'works_at'})-[:`tgs:has_property`]->(p) RETURN p.name, p.kind")).toEqual([['since', 'date']]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Schema graph conforms to the schema ontology#Every gallery ontology]]
  it('conforms to the schema ontology for every gallery ontology composed, and for the schema ontology itself', () => {
    const meta = fileSet([META]);
    expect(meta.diagnostics).toEqual([]);
    const ids = readdirSync(GALLERY).filter((f) => statSync(join(GALLERY, f)).isDirectory());
    const all = fileSet(ids.flatMap((id) => readdirSync(join(GALLERY, id, 'Types')).map((f) => join(GALLERY, id, 'Types', f))));
    for (const set of [all, meta]) {
      const g = schemaGraph(set);
      expect(validateSchemas(g, meta).map((d) => `${d.path}: ${d.message}`)).toEqual([]);
      expect(rows(g, "MATCH (n) WHERE n.path STARTS WITH 'type:' OR n.path STARTS WITH 'edge:' OR n.path STARTS WITH 'file:' RETURN count(n)")[0]![0]).toBe(g.size.nodes);
    }
    // The schema ontology describes itself: tgs:SchemaType is a node of its own graph, typed tgs:SchemaType.
    expect(rows(schemaGraph(meta), "MATCH (t:`tgs:SchemaType` {name: 'tgs:SchemaType'})-[:`tgs:subtype_of`]->(s) RETURN s.name, s.abstract")).toEqual([['tgs:SchemaDeclaration', true]]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Joined with the data#Instances reach their type]]
  it('joins a data graph with instance_of edges, inferred for supertypes', () => {
    const set = setOf(SAMPLE);
    const data = new Graph((l) => (['Ada', 'Acme'].includes(l) ? l : null));
    data.setTypeHierarchy(set.supertypes);
    data.upsertNote({ path: 'Ada', text: 'works_at:: [[Acme]]\n', frontmatter: { type: 'Person' } });
    data.upsertNote({ path: 'Acme', text: '', frontmatter: { type: 'Company' } });
    const g = joinSchemaGraph(data, schemaGraph(set), { writtenLabels: (id) => data.writtenLabels(id) });
    expect(rows(g, 'MATCH (n)-[i:`tgs:instance_of`]->(t:`tgs:SchemaType`) RETURN n.title, t.name, i.inferred ORDER BY n.title, t.name')).toEqual([
      ['Acme', 'Company', false],
      ['Acme', 'Party', true],
      ['Ada', 'Party', true],
      ['Ada', 'Person', false],
    ]);
    // Rules the ontology states, checked against what the data has: required edges a node lacks.
    data.upsertNote({ path: 'Ada', text: '', frontmatter: { type: 'Person' } });
    const joined = joinSchemaGraph(data, schemaGraph(set), { writtenLabels: (id) => data.writtenLabels(id) });
    expect(rows(joined, 'MATCH (n)-[:`tgs:instance_of`]->(:`tgs:SchemaType`)-[:`tgs:allows_edge`]->(r:`tgs:SchemaEdgeRule` {required: true}) OPTIONAL MATCH (n)-[e]->() WITH n, r, collect(type(e)) AS have WHERE NOT r.name IN have RETURN n.title, r.name')).toEqual([['Ada', 'works_at']]);
    expect(joined.size.edges).toBe([...joined.edges()].length);
    expect(joined.size.nodes).toBe([...joined.nodes()].length);
    expect(joined.inEdges('type:Person').filter((e) => e.type === 'tgs:instance_of').map((e) => e.source)).toEqual(['Ada']);
  });
});

describe('schema graph beside the ontology it describes', () => {
  // `contains` and `tgs:has_property` reuse names of the schema graph as an inverse and a symmetric type.
  const CLASH = {
    'Types/clash.md': `
schemas:
  Party: {edges: [includes], properties: {name: text}}
  Person:
    is: Party
    sections: {Background: {required: true}}
  Note: {}
edgeTypes:
  includes: {inverseEdge: "tgs:subtype_of"}
  contains: {inverseEdge: "tgs:has_section"}
  "tgs:has_property": {inverseEdge: "tgs:has_property"}
`,
  };

  // @lat: [[tests/tg-ontology#Ontology as a graph#Inherited edges list closes a type]]
  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Closed by a supertype]]
  it('says a type is closed when a supertype declares the edges list', () => {
    const g = schemaGraph(setOf(CLASH));
    expect(rows(g, 'MATCH (t:`tgs:SchemaType`) WHERE t.declared RETURN t.name, t.openEdges ORDER BY t.name')).toEqual([
      ['Note', true],
      ['Party', false],
      ['Person', false],
    ]);
  });

  // @lat: [[tests/tg-ontology#Ontology as a graph#Schema edge names are literal]]
  // @tg: verifies:: [[openspec:schema-graph#Edge names of the schema graph are literal#A name the schema graph also uses]]
  it('reads schema edges as written whatever the ontology declares inverse or symmetric', () => {
    const set = setOf(CLASH);
    const data = new Graph((l) => l);
    data.upsertNote({ path: 'A', text: '', frontmatter: { type: 'Person' } });
    data.upsertNote({ path: 'B', text: '', frontmatter: { type: 'Note' } });
    data.upsertNote({ path: 'E', text: '', frontmatter: { type: 'edge', from: '[[A]]', to: '[[B]]', edgeType: 'tgs:has_section' } });
    for (const view of [schemaGraph(set), joinSchemaGraph(data, schemaGraph(set))]) {
      const q = (query: string) => new BuiltinEngine(view, () => ({ schemas: set })).run(query).rows;
      expect(q('MATCH (t:`tgs:SchemaType`)-[r:`tgs:has_section`]->(s:`tgs:SchemaSection`) RETURN t.name, type(r), s.name')).toEqual([['Person', 'tgs:has_section', 'Background']]);
      expect(q('MATCH (a:`tgs:SchemaType`)-[:`tgs:subtype_of`]->(b:`tgs:SchemaType`) RETURN a.name, b.name')).toEqual([['Person', 'Party']]);
      expect(q('MATCH (a:`tgs:SchemaProperty`)-[:`tgs:has_property`]->(b) RETURN count(b)')).toEqual([[0]]);
      expect(q('MATCH (:`tgs:SchemaType`)<-[:contains]-(x:`tgs:SchemaSection`) RETURN count(x)')).toEqual([[0]]);
    }
    // The data half keeps the ontology's meaning.
    const joined = new BuiltinEngine(joinSchemaGraph(data, schemaGraph(set)), () => ({ schemas: set }));
    expect(joined.run("MATCH (b)-[:contains]->(a) WHERE a.type = 'Person' RETURN b.type").rows).toEqual([['Note']]);
  });

  // @lat: [[tests/tg-ontology#Ontology as a graph#Plain names stay free]]
  // @tg: verifies:: [[openspec:schema-graph#Edge names of the schema graph are literal#Plain names stay free]] {level: unit}
  it('leaves the plain names to the ontology', () => {
    const set = setOf({
      'Types/own.md': `
schemas:
  Party: {}
  Person: {is: Party, sections: {Background: {}}}
edgeTypes:
  subtype_of: {from: Person, to: Person}
  has_section: {inverseEdge: section_of}
`,
    });
    expect(set.diagnostics).toEqual([]);
    const data = new Graph((l) => l);
    data.upsertNote({ path: 'A', text: 'has_section:: [[B]]', frontmatter: { type: 'Person' } });
    data.upsertNote({ path: 'B', text: 'subtype_of:: [[A]]', frontmatter: { type: 'Person' } });
    const q = (query: string) => new BuiltinEngine(joinSchemaGraph(data, schemaGraph(set)), () => ({ schemas: set })).run(query).rows;
    expect(q('MATCH (a)-[:has_section]->(b) RETURN a.path, b.path')).toEqual([['A', 'B']]);
    expect(q('MATCH (a)-[:subtype_of]->(b) RETURN a.path, b.path')).toEqual([['B', 'A']]);
    expect(q('MATCH (a)-[:`tgs:has_section`]->(b) RETURN a.name, b.name')).toEqual([['Person', 'Background']]);
    expect(q('MATCH (a)-[:`tgs:subtype_of`]->(b) RETURN a.name, b.name')).toEqual([['Person', 'Party']]);
  });

  // @lat: [[tests/tg-ontology#Ontology as a graph#Undeclared type has no instance_of]]
  // @tg: verifies:: [[openspec:schema-graph#Joined with the data#A type nothing declares]]
  it('gives no instance_of for a label the ontology never names', () => {
    const data = new Graph((l) => l);
    data.upsertNote({ path: 'G', text: '', frontmatter: { type: 'Ghost' } });
    const view = joinSchemaGraph(data, schemaGraph(setOf(CLASH)));
    expect(rows(view, 'MATCH (n:Ghost) OPTIONAL MATCH (n)-[:`tgs:instance_of`]->(t) RETURN count(n), count(t)')).toEqual([[1, 0]]);
  });

  // @lat: [[tests/tg-ontology#Ontology as a graph#Opening a schema node]]
  // @tg: verifies:: [[openspec:schema-graph#Opening a schema node#Declared and built-in types]]
  it('opens a schema node at its schema note, or nowhere', () => {
    const g = schemaGraph(setOf(SAMPLE));
    const open = (id: string) => notePathOf(g.node(id)!);
    expect(['type:Person', 'edge:employs', 'type:Person/property:born', 'file:Types/sample.md'].map(open)).toEqual(Array(4).fill('Types/sample.md'));
    expect(['type:Section', 'type:Robot'].map(open)).toEqual([null, null]);
    expect(notePathOf({ id: 'a.md', labels: ['tgs:SchemaType'], props: {}, stub: false })).toBe('a.md');
    expect(notePathOf({ id: 'Missing', labels: [], props: {}, stub: true })).toBeNull();
  });
});
