import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { readSchemaNote, schemaSetFromNotes, splitFrontmatter, type SchemaSet } from '../src/index.js';
import { exportOwl, importOwl } from '../src/owl.js';
import { planImport } from '../src/shacl.js';

const HEAD = `@prefix : <http://example.org/pizza#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
`;
const BASE = 'http://example.org/pizza#';

const setOf = (notes: Record<string, Record<string, unknown>>): SchemaSet => schemaSetFromNotes(Object.entries(notes).map(([p, fm]) => readSchemaNote(p, fm)));
const codes = (ttl: string, base = BASE) => importOwl(HEAD + ttl, { base }).losses.map((l) => `${l.code} ${l.subject}`);

/** Import an ontology, place it into notes and read them back as a schema set, with the note bodies. */
function reimport(turtle: string): { set: SchemaSet; body: (p: string) => string | null } {
  const plan = planImport(importOwl(turtle), [], {});
  const notes = plan.writes.map((w) => {
    const yaml = splitFrontmatter(w.text).yaml;
    return readSchemaNote(w.path, yaml === null ? null : (parseYaml(yaml) as Record<string, unknown>));
  });
  const bodies = new Map(plan.writes.map((w) => [w.path, splitFrontmatter(w.text).body]));
  return { set: schemaSetFromNotes(notes), body: (p) => bodies.get(p) ?? null };
}

function examples(): [string, SchemaSet, (p: string) => string | null][] {
  const root = join(__dirname, '../../../spec/tgs/examples');
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  return readdirSync(root)
    .sort()
    .map((name) => {
      const vault = join(root, name, 'vault');
      const files = walk(vault).filter((f) => relative(vault, f).startsWith('Types/') && f.endsWith('.md')).sort();
      const texts = new Map(files.map((f) => [relative(vault, f), readFileSync(f, 'utf8')]));
      const notes = [...texts].map(([p, t]) => {
        const yaml = splitFrontmatter(t).yaml;
        return readSchemaNote(p, yaml === null ? null : (parseYaml(yaml) as Record<string, unknown>));
      });
      return [name, schemaSetFromNotes(notes), (p: string) => (texts.has(p) ? splitFrontmatter(texts.get(p)!).body : null)];
    });
}

const PEOPLE = {
  schemas: {
    Agent: { abstract: true, description: 'Anything that acts.', properties: { name: { required: true } } },
    Person: {
      is: 'Agent',
      aliases: ['Human'],
      description: 'A human being.',
      properties: { born: 'date', status: { values: ['active', 'retired'] }, nicknames: 'list', site: 'link', score: 'number' },
      edges: { worksAt: { target: 'Company', required: true }, mentor: { target: 'Person', many: false }, knows: ['Person', 'Bot'], likes: { description: 'Anything a person likes.' } },
      sections: { Background: { description: 'Where the person comes from.' } },
    },
    Bot: { properties: { born: 'datetime' } },
    Company: { uri: 'schema:Organization', edges: [] },
  },
  edgeTypes: {
    worksAt: { from: 'Person', to: ['Company', 'Team'], description: 'Employment.', inverseEdge: { name: 'employs', description: 'The company employs the person.' }, properties: { since: 'date', site: 'link' }, visualization: { color: 'green' } },
    related: { from: 'Person', to: 'Person', inverseEdge: 'related' },
  },
};

describe('OWL import', () => {
  // @tg: verifies:: [[openspec:owl-import#Round trip with the OWL export#Conformance examples round trip]] {level: unit}
  // @lat: [[tests/owl-import#Conformance examples round trip]]
  it.each(examples())('%s exports the same ontology after an import', (_name, set, body) => {
    const first = exportOwl(set, { body }).turtle;
    const again = reimport(first);
    expect(exportOwl(again.set, { body: again.body }).turtle).toBe(first);
    expect(importOwl(first).losses).toEqual([]);
  });

  // @tg: verifies:: [[openspec:owl-import#Round trip with the OWL export#Declarations come back]] {level: unit}
  // @lat: [[tests/owl-import#Declarations come back]]
  it('reads an exported schema back into the declarations it came from', () => {
    const imp = importOwl(exportOwl(setOf({ 'Types/People.md': PEOPLE })).turtle);
    expect(imp.losses).toEqual([]);
    expect(imp.types.map((t) => t.type)).toEqual(['Agent', 'Bot', 'Company', 'Person']);
    const person = imp.types.find((t) => t.type === 'Person')!;
    expect(person).toMatchObject({ is: ['Agent'], aliases: ['Human'], description: 'A human being.', note: 'Types/People.md', uri: null, sections: [{ heading: 'Background', description: 'Where the person comes from.' }] });
    expect(person.properties.map((p) => [p.name, p.kind, p.required, p.many, p.values])).toEqual([
      ['born', 'date', false, false, null],
      ['status', 'text', false, false, ['active', 'retired']],
      ['site', 'link', false, false, null],
      ['score', 'number', false, false, null],
      ['nicknames', 'list', false, true, null],
    ]);
    expect(person.edges).toEqual([
      { type: 'worksAt', targets: ['Company'], many: true, required: true },
      { type: 'mentor', targets: ['Person'], many: false, required: false },
      { type: 'knows', targets: ['Person', 'Bot'], many: true, required: false },
      { type: 'likes', targets: null, many: true, required: false, description: 'Anything a person likes.' },
    ]);
    expect(imp.types.find((t) => t.type === 'Agent')).toMatchObject({ abstract: true, edges: null });
    expect(imp.types.find((t) => t.type === 'Bot')!.properties.map((p) => p.kind)).toEqual(['datetime']);
    expect(imp.types.find((t) => t.type === 'Company')).toMatchObject({ uri: 'schema:Organization', edges: [] });
    const worksAt = imp.edgeTypes.find((e) => e.type === 'worksAt')!;
    expect(worksAt).toMatchObject({ from: ['Person'], to: ['Company', 'Team'], description: 'Employment.', style: { color: 'green' }, inverseEdge: { name: 'employs', uri: null, style: null, description: 'The company employs the person.' } });
    // site is a link property of Person and an edge property of worksAt: the export keeps the object property.
    expect(worksAt.properties.map((p) => [p.name, p.kind])).toEqual([['since', 'date']]);
    expect(imp.edgeTypes.find((e) => e.type === 'related')!.inverseEdge).toEqual({ name: 'related', uri: null, style: null });
    // Team is only a target in the export: a class, but not a type.
    expect(imp.types.some((t) => t.type === 'Team')).toBe(false);
  });

  // @tg: verifies:: [[openspec:owl-import#Class and property mapping#Classes become types]] {level: unit}
  // @lat: [[tests/owl-import#Classes become types]]
  it('reads every class of a hand-written ontology as a type, named by its plain label or its local name', () => {
    const imp = importOwl(
      `${HEAD}:Food a owl:Class ; rdfs:label "food"@en .
:Pizza a owl:Class ; rdfs:label "Pizza" ; rdfs:comment "A pizza." ; rdfs:subClassOf :Food , owl:Thing .
<https://schema.org/Thing> a owl:Class .`,
      { base: BASE },
    );
    expect(imp.types.map((t) => [t.type, t.uri, t.is ?? null, t.description ?? null])).toEqual([
      ['Food', null, null, null],
      ['Pizza', null, ['Food'], 'A pizza.'],
      ['Thing', 'schema:Thing', null, null],
    ]);
    expect(imp.losses).toEqual([]);
    // Without --base the default base applies, so the identifiers are kept as uri.
    expect(importOwl(`${HEAD}:Food a owl:Class .`).types[0]!.uri).toBe('http://example.org/pizza#Food');
  });

  // @tg: verifies:: [[openspec:owl-import#Class and property mapping#Properties from domains and restrictions]] {level: unit}
  // @lat: [[tests/owl-import#Properties from domains and restrictions]]
  it('places datatype properties on their domain classes and reads restrictions and characteristics', () => {
    const imp = importOwl(
      `${HEAD}:A a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :name ; owl:cardinality "1"^^xsd:nonNegativeInteger ] ,
  [ a owl:Restriction ; owl:onProperty :size ; owl:allValuesFrom xsd:integer ] .
:B a owl:Class .
:name a owl:DatatypeProperty ; rdfs:domain [ a owl:Class ; owl:unionOf ( :A :B ) ] ; rdfs:range xsd:string ; rdfs:comment "What it is called." .
:price a owl:DatatypeProperty , owl:FunctionalProperty ; rdfs:domain :B ; rdfs:range owl:real .
:size a owl:DatatypeProperty ; rdfs:domain :B .
:color a owl:DatatypeProperty ; rdfs:domain :B ; rdfs:range xsd:hexBinary .`,
      { base: BASE },
    );
    const props = (t: string) => imp.types.find((x) => x.type === t)!.properties.map((p) => [p.name, p.kind, p.required, p.many, p.description ?? null]);
    expect(props('A')).toEqual([
      ['name', 'text', true, false, 'What it is called.'],
      ['size', 'number', false, true, null],
    ]);
    expect(props('B')).toEqual([
      ['color', 'text', false, true, null],
      ['name', 'text', false, true, 'What it is called.'],
      ['price', 'number', false, false, null],
      ['size', 'text', false, true, null],
    ]);
    expect(imp.losses.map((l) => `${l.code} ${l.subject}`)).toEqual(['owl-unknown-datatype :color', 'owl-unknown-datatype B.size']);
  });

  // @tg: verifies:: [[openspec:owl-import#Edge mapping#Edge types from object properties]] {level: unit}
  // @lat: [[tests/owl-import#Edge types from object properties]]
  it('reads object properties as edge types with inverses, symmetry and edge properties', () => {
    const imp = importOwl(
      `${HEAD}@prefix tgs: <https://typedgraph.org/ns/tgs#> .
:A a owl:Class . :B a owl:Class .
:hasBase a owl:ObjectProperty ; rdfs:domain :A ; rdfs:range [ a owl:Class ; owl:unionOf ( :A :B ) ] .
:isBaseOf a owl:ObjectProperty ; owl:inverseOf :hasBase ; rdfs:domain [ a owl:Class ; owl:unionOf ( :A :B ) ] ; rdfs:range :A ; rdfs:comment "Read from the base." .
:near a owl:ObjectProperty , owl:SymmetricProperty .
:weight a owl:AnnotationProperty ; tgs:edgeType :hasBase ; rdfs:range xsd:decimal .
:parent a owl:ObjectProperty ; rdfs:domain :A .
:child a owl:ObjectProperty ; rdfs:domain :B .
:child owl:inverseOf :parent . :parent owl:inverseOf :child .`,
      { base: BASE },
    );
    expect(imp.edgeTypes.map((e) => [e.type, e.from, e.to, e.inverseEdge?.name ?? null, e.properties.map((p) => `${p.name}:${p.kind}`).join()])).toEqual([
      ['child', ['B'], null, 'parent', ''],
      ['hasBase', ['A'], ['A', 'B'], 'isBaseOf', 'weight:number'],
      ['near', null, null, 'near', ''],
    ]);
    expect(imp.edgeTypes[1]!.inverseEdge!.description).toBe('Read from the base.');
    // parent's domain is not child's range, so its own declaration is reported.
    expect(imp.losses.map((l) => `${l.code} ${l.subject}`)).toEqual(['owl-inverse-declaration :parent']);
  });

  // @tg: verifies:: [[openspec:owl-import#Edge mapping#Edges of a type from restrictions]] {level: unit}
  // @lat: [[tests/owl-import#Edges of a type from restrictions]]
  it('reads edge restrictions as the edges of a type, keeping edge types of its domain allowed', () => {
    const imp = importOwl(
      `${HEAD}:Pizza a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :hasBase ; owl:someValuesFrom :Base ] ,
  [ a owl:Restriction ; owl:onProperty :likes ; owl:someValuesFrom :Base ] ,
  [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:allValuesFrom :Topping ] .
:Base a owl:Class . :Topping a owl:Class .
:hasBase a owl:ObjectProperty , owl:FunctionalProperty ; rdfs:range :Base .
:hasTopping a owl:ObjectProperty .
:likes a owl:ObjectProperty .
:bakedIn a owl:ObjectProperty ; rdfs:domain :Pizza .`,
      { base: BASE },
    );
    expect(imp.types.find((t) => t.type === 'Pizza')!.edges).toEqual([
      { type: 'hasBase', targets: null, many: false, required: true },
      { type: 'likes', targets: null, many: true, required: true },
      { type: 'hasTopping', targets: ['Topping'], many: true, required: false },
      { type: 'bakedIn', targets: null, many: true, required: false },
    ]);
    // hasBase's range already names Base, so only likes loses its target.
    expect(imp.losses.map((l) => `${l.code} ${l.subject}`)).toEqual(['owl-open-edges Pizza', 'owl-some-values Pizza.likes']);
  });

  // @tg: verifies:: [[openspec:owl-import#Import loss report#Losses listed]] {level: unit}
  // @lat: [[tests/owl-import#Losses listed]]
  it('reports every construct TGS cannot express, sorted by code and subject', () => {
    expect(
      codes(`<http://example.org/pizza> a owl:Ontology ; owl:imports <http://example.org/food> .
:A a owl:Class ; owl:disjointWith :B ; owl:equivalentClass [ a owl:Class ; owl:intersectionOf ( :A :B ) ] ;
  rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :p ; owl:minQualifiedCardinality "2"^^xsd:nonNegativeInteger ; owl:onClass :B ] ,
  [ a owl:Class ; owl:complementOf :B ] .
:B a owl:Class , owl:Class ; rdfs:seeAlso <http://example.org/b> .
:p a owl:ObjectProperty , owl:TransitiveProperty ; rdfs:domain :A .
:n a owl:DatatypeProperty .
:x a :A .
:creator a owl:AnnotationProperty .
[ a owl:Restriction ; owl:onProperty :p ; owl:someValuesFrom :B ] rdfs:subClassOf :A .`),
    ).toEqual([
      'owl-open-edges A',
      'owl-unplaced-property :n',
      'owl-unsupported :creator',
      'owl-unsupported :x',
      'owl-unsupported A',
      'owl-unsupported A',
      'owl-unsupported A',
      'owl-unsupported A.p',
      'owl-unsupported A.p',
      'owl-unsupported B',
      'owl-unsupported http://example.org/pizza',
      'owl-unsupported ontology',
      'owl-unsupported p',
    ]);
    for (const l of importOwl(`${HEAD}:n a owl:DatatypeProperty .`).losses) expect(l.message.length).toBeGreaterThan(10);
  });

  // @tg: verifies:: [[openspec:owl-import#Import loss report#Losses listed]] {level: unit}
  // @lat: [[tests/owl-import#Losses listed]]
  it('reports a term declared in two roles, two classes with one name and a class with two comments', () => {
    expect(
      codes(`:A a owl:Class , owl:ObjectProperty ; rdfs:comment "One." , "Two." .
:B a owl:Class ; rdfs:label "A" .`),
    ).toEqual(['owl-ambiguous-description A', 'owl-name-conflict A', 'owl-role-conflict :A']);
  });

  // @tg: verifies:: [[openspec:owl-import#Import OWL into schema notes#Notes placed like a SHACL import]] {level: unit}
  // @lat: [[tests/owl-import#Notes placed like a SHACL import]]
  it('places the declarations into schema notes by tgs:note, keeping only the prefixes identifiers use', () => {
    const turtle = exportOwl(setOf({ 'Types/People.md': { prefixes: { ex: 'https://example.org/', unused: 'https://unused.example/' }, schemas: { Person: { uri: 'ex:Person' } } } })).turtle;
    const imp = importOwl(`@prefix other: <https://other.example/> .\n${turtle}`);
    expect(imp.prefixes).toEqual({ ex: 'https://example.org/' });
    const plan = planImport(imp, [], {});
    expect(plan.writes.map((w) => w.path)).toEqual(['Types/People.md']);
    expect(plan.writes[0]!.text).toBe('---\nprefixes: {ex: https://example.org/}\nschemas:\n  Person: {uri: ex:Person}\n---\n');
  });
});
