import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { BuiltinEngine, Graph, joinSchemaGraph, readSchemaNote, schemaGraph, schemaSetFromNotes, splitFrontmatter, validateSchemas, type GraphView, type SchemaSet } from '../src/index.js';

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
    expect(rows(g, 'MATCH (t:SchemaType) WHERE t.declared RETURN t.name ORDER BY t.name')).toEqual([['Company'], ['Party'], ['Person']]);
    expect(rows(g, "MATCH (t:SchemaType {name: 'Person'}) RETURN t.description, t.aliases, t.openEdges, t.abstract, t.note")).toEqual([['A human being.', ['Human'], false, false, 'Types/sample.md']]);
    expect(rows(g, "MATCH (t:SchemaType {name: 'Company'}) RETURN t.iri")).toEqual([['https://schema.org/Organization']]);
    expect(rows(g, "MATCH (:SchemaType {name: 'Person'})-[r:has_property]->(p:SchemaProperty) RETURN p.name, p.kind, p.values, p.default, r.order ORDER BY r.order")).toEqual([
      ['born', 'date', null, null, 1],
      ['status', 'text', ['active', 'gone'], 'active', 2],
    ]);
    // Inherited properties are reached through subtype_of.
    expect(rows(g, "MATCH (:SchemaType {name: 'Person'})-[:subtype_of*0..]->()-[:has_property]->(p {required: true}) RETURN p.name")).toEqual([['name']]);
    expect(rows(g, "MATCH (:SchemaType {name: 'Person'})-[:allows_edge]->(r:SchemaEdgeRule)-[:rule_edge_type]->(e:SchemaEdgeType) OPTIONAL MATCH (r)-[:rule_target]->(t) RETURN e.name, r.required, t.name ORDER BY e.name, t.name")).toEqual([
      ['knows', false, 'Person'],
      ['knows', false, 'Robot'],
      ['works_at', true, 'Company'],
    ]);
    expect(rows(g, "MATCH (:SchemaType {name: 'Person'})-[:has_element]->(q:SchemaElement)-[:element_type]->(t) MATCH (q)-[:has_element]->(s) MATCH (q)-[:has_attribute]->(a) RETURN q.name, t.name, s.name, s.description, a.name")).toEqual([['quote', 'Quote', 'source', 'Where it was said.', 'id']]);
    expect(rows(g, "MATCH (:SchemaType {name: 'Person'})-[:has_section]->(s:SchemaSection) RETURN s.name, s.required, s.description")).toEqual([['Background', true, 'Where they come from.']]);
    // Every node but the schema note's is a SchemaDeclaration, the abstract supertype.
    expect(rows(g, 'MATCH (n) WHERE NOT n:SchemaDeclaration RETURN labels(n)')).toEqual([[['SchemaFile']]]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Declared by their schema file]]
  it('links each declared type and edge type to the schema note that declares it', () => {
    const g = schemaGraph(setOf({ ...SAMPLE, 'Types/extra.md': 'schemas:\n  Robot: {}\n' }));
    expect(rows(g, 'MATCH (n:SchemaFile) RETURN n.name, n.file ORDER BY n.file')).toEqual([
      ['extra', 'Types/extra.md'],
      ['sample', 'Types/sample.md'],
    ]);
    expect(rows(g, "MATCH (d)-[:declared_by]->(:SchemaFile {name: 'sample'}) RETURN d.name ORDER BY d.name")).toEqual([['Company'], ['Party'], ['Person'], ['employs'], ['knows'], ['works_at']]);
    expect(rows(g, "MATCH (:SchemaType {name: 'Robot'})-[:declared_by]->(n) RETURN n.file")).toEqual([['Types/extra.md']]);
    // Built-in and undeclared names have no note.
    expect(rows(g, 'MATCH (t:SchemaType) OPTIONAL MATCH (t)-[d:declared_by]->() WITH t, count(d) AS n WHERE n = 0 RETURN t.name ORDER BY t.name')).toEqual([['CodeFile'], ['CodeSymbol'], ['Quote'], ['Section']]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Schema graph from the ontology#Inverses and undeclared names]]
  it('gives inverse names their own node, marks symmetric types, and keeps undeclared and built-in names', () => {
    const g = schemaGraph(setOf(SAMPLE));
    expect(rows(g, 'MATCH (i:SchemaEdgeType)-[:inverse_of]->(e) RETURN i.name, i.inverse, e.name, e.symmetric ORDER BY i.name')).toEqual([
      ['employs', true, 'works_at', false],
      ['knows', false, 'knows', true],
    ]);
    expect(rows(g, "MATCH (:SchemaEdgeType {name: 'employs'})-[:edge_from]->(f) MATCH (:SchemaEdgeType {name: 'employs'})-[:edge_to]->(t) RETURN f.name, t.name")).toEqual([['Company', 'Person']]);
    expect(rows(g, "MATCH (t:SchemaType {name: 'Robot'}) RETURN t.declared, t.builtin")).toEqual([[false, false]]);
    expect(rows(g, 'MATCH (t:SchemaType {builtin: true}) RETURN t.name ORDER BY t.name')).toEqual([['CodeFile'], ['CodeSymbol'], ['Section']]);
    expect(rows(g, "MATCH (:SchemaEdgeType {name: 'works_at'})-[:has_property]->(p) RETURN p.name, p.kind")).toEqual([['since', 'date']]);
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
    // The schema ontology describes itself: SchemaType is a node of its own graph, typed SchemaType.
    expect(rows(schemaGraph(meta), "MATCH (t:SchemaType {name: 'SchemaType'})-[:subtype_of]->(s) RETURN s.name, s.abstract")).toEqual([['SchemaDeclaration', true]]);
  });

  // @tg: verifies:: [[openspec:schema-graph#Joined with the data#Instances reach their type]]
  it('joins a data graph with instance_of edges, inferred for supertypes', () => {
    const set = setOf(SAMPLE);
    const data = new Graph((l) => (['Ada', 'Acme'].includes(l) ? l : null));
    data.setTypeHierarchy(set.supertypes);
    data.upsertNote({ path: 'Ada', text: 'works_at:: [[Acme]]\n', frontmatter: { type: 'Person' } });
    data.upsertNote({ path: 'Acme', text: '', frontmatter: { type: 'Company' } });
    const g = joinSchemaGraph(data, schemaGraph(set), { writtenLabels: (id) => data.writtenLabels(id) });
    expect(rows(g, 'MATCH (n)-[i:instance_of]->(t:SchemaType) RETURN n.title, t.name, i.inferred ORDER BY n.title, t.name')).toEqual([
      ['Acme', 'Company', false],
      ['Acme', 'Party', true],
      ['Ada', 'Party', true],
      ['Ada', 'Person', false],
    ]);
    // Rules the ontology states, checked against what the data has: required edges a node lacks.
    data.upsertNote({ path: 'Ada', text: '', frontmatter: { type: 'Person' } });
    const joined = joinSchemaGraph(data, schemaGraph(set), { writtenLabels: (id) => data.writtenLabels(id) });
    expect(rows(joined, 'MATCH (n)-[:instance_of]->(:SchemaType)-[:allows_edge]->(r:SchemaEdgeRule {required: true}) OPTIONAL MATCH (n)-[e]->() WITH n, r, collect(type(e)) AS have WHERE NOT r.name IN have RETURN n.title, r.name')).toEqual([['Ada', 'works_at']]);
    expect(joined.size.edges).toBe([...joined.edges()].length);
    expect(joined.size.nodes).toBe([...joined.nodes()].length);
    expect(joined.inEdges('type:Person').filter((e) => e.type === 'instance_of').map((e) => e.source)).toEqual(['Ada']);
  });
});
