import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { withoutStyles } from './support/plain.js';
import {
  chooseTemplate,
  edgeNames,
  expandIri,
  Graph,
  readSchemaNote,
  styleSourcesFromSchemas,
  resolveEdgeStyle,
  templatePath,
  type PropertySchema,
  isSchemaPath,
  mergeSchemas,
  readSchema,
  renderNoteFromType,
  scaffoldSchemaNote,
  schemasFromGraph,
  splitFrontmatter,
  validateSchemas,
  BuiltinEngine,
  isPlainName,
  isTypeName,
  quoteName,
  type NoteInput,
} from '../src/index.js';

function vault(notes: NoteInput[]) {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((l) => {
    for (const p of paths) if (p === `${l}.md` || p.endsWith(`/${l}.md`)) return p;
    return null;
  });
  for (const n of notes) graph.upsertNote(n);
  return graph;
}

const prop = (name: string, def: unknown = null): PropertySchema => ({ name, kind: 'text', default: def, required: false, many: false, values: null, uri: null });

const person = (schema: Record<string, unknown>): NoteInput => ({ path: 'Types/Person.md', text: '', frontmatter: { schema } });

describe('schema notes', () => {
  // @tg: verifies:: [[tests/schema-notes#Schema found by location]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Schema found by location]]
  // @tg: verifies:: [[openspec:schema-notes#Schema notes are discovered by location#Schema found for a type]]
  it('finds the schema for a type by note title in the schema folder', () => {
    const graph = vault([person({ properties: { status: 'text' } }), { path: 'Alice.md', text: '', frontmatter: { type: 'Person' } }]);
    const set = schemasFromGraph(graph, 'Types');
    expect([...set.schemas.keys()]).toEqual(['Person']);
    expect(mergeSchemas(['Person'], set.schemas)!.properties.map((p) => p.name)).toEqual(['status']);
    expect(isSchemaPath('Types/Person.md', 'Types/')).toBe(true);
    expect(isSchemaPath('Types/sub/Person.md', 'Types/')).toBe(false);
    expect(isSchemaPath('Other/Person.md', 'Types/')).toBe(false);
  });

  // @tg: verifies:: [[tests/schema-notes#No schemas no effect]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#No schemas no effect]]
  // @tg: verifies:: [[openspec:schema-notes#Schema notes are discovered by location#No schemas present]]
  it('raises nothing when no schema notes exist', () => {
    const graph = vault([{ path: 'Alice.md', text: 'owns:: [[Car]]', frontmatter: { type: 'Person' } }]);
    const set = schemasFromGraph(graph, 'Types/');
    expect(set.schemas.size).toBe(0);
    expect(set.diagnostics).toEqual([]);
    expect(validateSchemas(graph, set)).toEqual([]);
  });

  // @tg: verifies:: [[tests/schema-notes#Property declarations read]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Property declarations read]]
  // @tg: verifies:: [[openspec:schema-notes#Property declarations#Declared property with default]]
  it('reads properties in map, shorthand and list form with kinds, defaults and required', () => {
    const map = readSchema('Types/Person.md', { schema: { properties: { status: { kind: 'text', default: 'active' }, born: { kind: 'date', required: true }, age: 'number' } } });
    expect(map.diagnostics).toEqual([]);
    expect(map.schema.properties).toEqual([
      { name: 'status', kind: 'text', default: 'active', required: false, many: false, values: null, uri: null },
      { name: 'born', kind: 'date', default: null, required: true, many: false, values: null, uri: null },
      { name: 'age', kind: 'number', default: null, required: false, many: false, values: null, uri: null },
    ]);
    const list = readSchema('Types/Car.md', { schema: { properties: [{ name: 'plate', required: true }, 'color'] } });
    expect(list.schema.type).toBe('Car');
    expect(list.schema.properties.map((p) => [p.name, p.kind, p.required])).toEqual([['plate', 'text', true], ['color', 'text', false]]);
  });

  // @tg: verifies:: [[tests/schema-notes#Unknown kind becomes text]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Unknown kind becomes text]]
  // @tg: verifies:: [[openspec:schema-notes#Property declarations#Unknown kind]]
  it('treats an unknown kind as text and reports it', () => {
    const r = readSchema('Types/Person.md', { schema: { properties: { mood: { kind: 'emotion' } } } });
    expect(r.schema.properties[0]!.kind).toBe('text');
    expect(withoutStyles(r.diagnostics)).toEqual([{ path: 'Types/Person.md', line: 0, column: 0, message: "Property 'mood' has unknown kind 'emotion'; treated as text", code: 'unknown-kind' }]);
  });

  // @tg: verifies:: [[tests/schema-notes#Disallowed edge reported]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Disallowed edge reported]]
  // @tg: verifies:: [[openspec:schema-notes#Allowed edge types#Disallowed edge type reported]]
  // @tg: verifies:: [[openspec:schema-notes#Allowed edge types#No list means unrestricted]]
  it('reports an edge type not allowed for the source type, and allows anything without a list', () => {
    const graph = vault([
      person({ edges: ['knows', 'worksAt'] }),
      { path: 'Types/Company.md', text: '', frontmatter: { schema: { properties: {} } } },
      { path: 'Alice.md', text: 'knows:: [[Bob]]\nowns:: [[Car]]', frontmatter: { type: 'Person' } },
      { path: 'Acme.md', text: 'owns:: [[Car]]', frontmatter: { type: 'Company' } },
    ]);
    const diags = validateSchemas(graph, schemasFromGraph(graph, 'Types/'));
    expect(withoutStyles(diags)).toEqual([
      { path: 'Alice.md', line: 1, column: 0, message: "Edge type 'owns' is not allowed for Person (allowed: knows, worksAt)", code: 'edge-not-allowed' },
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Missing required property reported]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Missing required property reported]]
  // @tg: verifies:: [[openspec:schema-notes#Required property validation#Missing required property]]
  it('reports a missing required property but keeps the node', () => {
    const graph = vault([person({ properties: { born: { kind: 'date', required: true } } }), { path: 'Alice.md', text: '', frontmatter: { type: 'Person' } }]);
    const diags = validateSchemas(graph, schemasFromGraph(graph, 'Types/'));
    expect(withoutStyles(diags)).toEqual([{ path: 'Alice.md', line: 0, column: 0, message: "Missing required property 'born' for type Person", code: 'missing-property' }]);
    expect(graph.node('Alice.md')).toBeDefined();
  });

  // @tg: verifies:: [[tests/schema-notes#Multi-label merge]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Multi-label merge]]
  it('merges multi-label schemas: first property wins, edge lists union', () => {
    const graph = vault([
      person({ properties: { status: { default: 'active' } }, edges: ['knows'] }),
      { path: 'Types/Employee.md', text: '', frontmatter: { schema: { properties: { status: { default: 'hired' }, badge: 'number' }, edges: ['worksAt'] } } },
    ]);
    const merged = mergeSchemas(['Person', 'Employee', 'Unknown'], schemasFromGraph(graph, 'Types/').schemas)!;
    expect(merged.properties.map((p) => [p.name, p.default])).toEqual([['status', 'active'], ['badge', null]]);
    expect(edgeNames(merged)).toEqual(['knows', 'worksAt']);
    expect(mergeSchemas(['Unknown'], new Map())).toBeNull();
  });

  // @tg: verifies:: [[tests/schema-notes#Template applied]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Template applied]]
  // @tg: verifies:: [[openspec:schema-notes#Create a note from a type#Template applied]]
  it('renders a new note with type, defaults and the template body', () => {
    const { schema } = readSchema('Types/Person.md', { schema: { properties: { status: { default: 'active' }, tags: { default: ['a', 'b'] }, born: 'date' } } });
    const text = renderNoteFromType(schema, '## Notes\n');
    expect(text).toBe('---\ntype: Person\nstatus: active\ntags:\n  - a\n  - b\n---\n\n## Notes\n');
    expect(splitFrontmatter(text)).toEqual({ yaml: 'type: Person\nstatus: active\ntags:\n  - a\n  - b', body: '## Notes\n' });
    expect(parseYaml(splitFrontmatter(renderNoteFromType({ ...schema, properties: [prop('code', '007'), prop('flag', 'yes')] }, '')).yaml!)).toEqual({ type: 'Person', code: '007', flag: 'yes' });
  });

  // @tg: verifies:: [[tests/schema-notes#Schema changes apply live]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Schema changes apply live]]
  // @tg: verifies:: [[openspec:schema-notes#Schema changes take effect live#Required flag added]]
  it('picks up a schema edit on the next validation', () => {
    const alice: NoteInput = { path: 'Alice.md', text: '', frontmatter: { type: 'Person' } };
    const graph = vault([person({ properties: { born: 'date' } }), alice]);
    expect(validateSchemas(graph, schemasFromGraph(graph, 'Types/'))).toEqual([]);
    graph.upsertNote(person({ properties: { born: { kind: 'date', required: true } } }));
    expect(validateSchemas(graph, schemasFromGraph(graph, 'Types/'))).toHaveLength(1);
  });

  // @tg: verifies:: [[tests/schema-notes#Scaffold is a valid schema]] {since: "2026-10-03", level: unit}
  // @lat: [[tests/schema-notes#Scaffold is a valid schema]]
  it('scaffolds a schema note that reads back without diagnostics and restricts no edges', () => {
    const { yaml } = splitFrontmatter(scaffoldSchemaNote());
    const r = readSchema('Types/New.md', parseYaml(yaml!));
    expect(r.diagnostics).toEqual([]);
    expect(r.schema.properties).toEqual([prop('status', 'active')]);
    expect(r.schema.edges).toBeNull();
  });
});

const note = (path: string, frontmatter: Record<string, unknown>, text = ''): NoteInput => ({ path, text, frontmatter });

describe('typed graph schema (TGS) declarations', () => {
  // @tg: verifies:: [[tests/schema-notes#Multi-type notes]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Multi-type notes]]
  // @tg: verifies:: [[openspec:schema-notes#Schema notes are discovered by location#Both forms in one note]]
  // @tg: verifies:: [[openspec:schema-notes#Schema notes are discovered by location#Notes outside the folder are ignored]]
  // @tg: verifies:: [[openspec:schema-notes#Schema notes are discovered by location#Several types in one note]]
  it('reads several types from one note, alongside the title type, and ignores notes outside the folder', () => {
    const graph = vault([
      note('Types/People and Orgs.md', { schemas: { Person: { properties: { name: 'text' } }, Company: { properties: { founded: 'date' } } } }),
      note('Types/Address.md', { schema: { properties: { city: 'text' } }, schemas: { Street: {} } }),
      note('Types/archive/Old.md', { schemas: { Legacy: {} } }),
      note('Elsewhere.md', { schemas: { Stray: {} } }),
    ]);
    const set = schemasFromGraph(graph, 'Types/');
    expect([...set.schemas.keys()].sort()).toEqual(['Address', 'Company', 'Person', 'Street']);
    expect(set.schemas.get('Person')!.bodyIsTemplate).toBe(false);
    expect(set.schemas.get('Address')!.bodyIsTemplate).toBe(true);
    expect(set.diagnostics).toEqual([]);
  });

  // @tg: verifies:: [[tests/schema-notes#Property attributes read]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Property attributes read]]
  // @tg: verifies:: [[openspec:schema-notes#Property declarations#Enum and list attributes read]]
  it('reads many, values, uri and the datetime and list kinds', () => {
    const r = readSchemaNote('Types/Person.md', {
      schema: { properties: { status: { kind: 'text', values: ['active', 'alumni'], many: true }, seen: 'datetime', aliases: 'list', email: { uri: 'schema:email' } } },
    });
    expect(r.diagnostics).toEqual([]);
    const [status, seen, aliases, email] = r.types[0]!.properties;
    expect(status).toMatchObject({ values: ['active', 'alumni'], many: true });
    expect(seen).toMatchObject({ kind: 'datetime', many: false });
    expect(aliases).toMatchObject({ kind: 'list', many: true });
    expect(email).toMatchObject({ kind: 'text', uri: 'schema:email' });
  });

  // @tg: verifies:: [[tests/schema-notes#Edge map form]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Edge map form]]
  // @tg: verifies:: [[openspec:schema-notes#Allowed edge types#Map form with target]]
  it('reads the map form of edges with targets, many and required', () => {
    const r = readSchemaNote('Types/Person.md', { schema: { edges: { worksAt: 'Company', knows: { target: 'Person', many: true }, mentor: { target: ['Person', 'Team'], many: false, required: true }, likes: null } } });
    expect(r.diagnostics).toEqual([]);
    expect(r.types[0]!.edges).toEqual([
      { type: 'worksAt', targets: ['Company'], many: true, required: false },
      { type: 'knows', targets: ['Person'], many: true, required: false },
      { type: 'mentor', targets: ['Person', 'Team'], many: false, required: true },
      { type: 'likes', targets: null, many: true, required: false },
    ]);
    expect(readSchemaNote('Types/X.md', { schema: { edges: 5 } }).diagnostics[0]!.message).toBe('`edges` must be a list or a mapping of edge types');
  });

  // @tg: verifies:: [[tests/schema-notes#Edge types read]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Edge types read]]
  // @tg: verifies:: [[openspec:schema-notes#Edge type declarations#Edge type with properties]]
  it('reads edge types with endpoints, properties, uri and visualization', () => {
    const r = readSchemaNote('Types/Org.md', {
      edgeTypes: { worksAt: { from: 'Person', to: ['Company'], properties: { since: 'date', role: { kind: 'text', required: true } }, uri: 'schema:worksFor', visualization: { color: 'green' } } },
    });
    expect(r.types).toEqual([]);
    expect(r.edgeTypes).toEqual([
      { type: 'worksAt', path: 'Types/Org.md', from: ['Person'], to: ['Company'], properties: [{ ...prop('since'), kind: 'date' }, { ...prop('role'), required: true }], uri: 'schema:worksFor', style: { color: 'green' } },
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Duplicate types reported]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Duplicate types reported]]
  // @tg: verifies:: [[openspec:schema-notes#Duplicate type declarations#Type declared twice]]
  it('keeps the first declaration by path and names both notes', () => {
    const graph = vault([
      note('Types/B.md', { schemas: { Person: { properties: { b: 'text' } } } }),
      note('Types/A.md', { schemas: { Person: { properties: { a: 'text' } } } }),
    ]);
    const set = schemasFromGraph(graph, 'Types/');
    expect(set.schemas.get('Person')!.path).toBe('Types/A.md');
    expect(withoutStyles(set.diagnostics)).toEqual([{ path: 'Types/B.md', line: 0, column: 0, message: "Type 'Person' is declared in both Types/A.md and Types/B.md; using Types/A.md", code: 'duplicate-declaration' }]);
  });

  // @tg: verifies:: [[tests/schema-notes#Identifiers expanded]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Identifiers expanded]]
  // @tg: verifies:: [[openspec:schema-notes#Identifiers#CURIE expanded]]
  // @tg: verifies:: [[openspec:schema-notes#Identifiers#Unknown prefix]]
  // @tg: verifies:: [[openspec:schema-notes#Identifiers#Built-in owl prefix]]
  it('expands CURIEs with built-in and declared prefixes and reports unknown ones', () => {
    expect(expandIri('schema:Organization', { schema: 'https://schema.org/' })).toEqual({ iri: 'https://schema.org/Organization' });
    expect(expandIri('https://x.org/a', {})).toEqual({ iri: 'https://x.org/a' });
    expect(expandIri('urn:isbn:1', {})).toEqual({ iri: 'urn:isbn:1' });
    const graph = vault([
      note('Types/Org.md', { prefixes: { ex: 'https://example.org/' }, schemas: { Company: { uri: 'schema:Organization' }, Thing: { uri: 'ex:Thing' }, Other: { uri: 'zz:Other' }, Entity: { uri: 'owl:Thing' } } }),
    ]);
    const set = schemasFromGraph(graph, 'Types/');
    expect(set.prefixes.ex).toBe('https://example.org/');
    expect(expandIri('owl:Thing', set.prefixes)).toEqual({ iri: 'http://www.w3.org/2002/07/owl#Thing' });
    expect(withoutStyles(set.diagnostics)).toEqual([{ path: 'Types/Org.md', line: 0, column: 0, message: "Type 'Other' has uri 'zz:Other': unknown prefix 'zz'", code: 'unknown-prefix' }]);
  });

  // @tg: verifies:: [[tests/schema-notes#TGS version handling]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#TGS version handling]]
  // @tg: verifies:: [[openspec:tgs-spec#Versioning#Different major version]]
  // @tg: verifies:: [[openspec:tgs-spec#Versioning#Newer minor version]]
  it('reads newer minor versions reporting unknown keys and ignores other major versions', () => {
    const minor = readSchemaNote('Types/Person.md', { tgs: '0.3', schema: { properties: { a: 'text' }, inherits: 'Agent' } });
    expect(minor.types[0]!.properties.map((p) => p.name)).toEqual(['a']);
    expect(minor.diagnostics.map((d) => d.message)).toEqual(["Unknown key 'inherits' (newer TGS version?)"]);
    const major = readSchemaNote('Types/Person.md', { tgs: '1.0', schema: { properties: { a: 'text' } } });
    expect(major.types).toEqual([]);
    expect(major.diagnostics[0]!.message).toContain('TGS version 1.0 is not supported');
    expect(readSchemaNote('Types/Person.md', { tgs: 0.1, schema: { x: 1 } }).diagnostics).toEqual([]);
  });
});

describe('TGS validation', () => {
  const org = note('Types/Org.md', {
    schemas: {
      Person: { properties: { status: { values: ['active', 'alumni'] }, nick: 'text' }, edges: { worksAt: { target: 'Company', required: true, many: false }, knows: 'Person' } },
      Company: {},
    },
    edgeTypes: { worksAt: { from: 'Person', properties: { role: { kind: 'text', required: true, values: ['dev', 'ops'] } } } },
  });

  // @tg: verifies:: [[tests/schema-notes#Value and cardinality validation]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Value and cardinality validation]]
  // @tg: verifies:: [[openspec:schema-notes#Value and cardinality validation#Required edge missing]]
  // @tg: verifies:: [[openspec:schema-notes#Value and cardinality validation#Value outside enum]]
  it('reports enum violations, unexpected lists, missing required edges and repeated single edges', () => {
    const graph = vault([
      org,
      note('Acme.md', { type: 'Company' }),
      note('Beta.md', { type: 'Company' }),
      note('Alice.md', { type: 'Person', status: 'retired', nick: ['a', 'b'] }, 'worksAt:: [[Acme]] {role: dev}\nworksAt:: [[Beta]] {role: dev}'),
      note('Bob.md', { type: 'Person', status: 'active' }),
    ]);
    const msgs = validateSchemas(graph, schemasFromGraph(graph, 'Types/')).map((d) => `${d.path}:${d.line} ${d.message}`);
    expect(msgs).toEqual([
      "Alice.md:0 Property 'status' value 'retired' is not one of: active, alumni",
      "Alice.md:0 Property 'nick' holds a list but is not declared many for type Person",
      'Alice.md:1 Edge type \'worksAt\' allows one edge for Person, found 2',
      "Bob.md:0 Missing required edge 'worksAt' for type Person",
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Edge property validation]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Edge property validation]]
  // @tg: verifies:: [[openspec:schema-notes#Edge property validation#Extra edge property accepted]]
  // @tg: verifies:: [[openspec:schema-notes#Edge property validation#Missing required edge property]]
  it('reports missing required and enum-violating edge properties at the edge line, accepting extra ones', () => {
    const graph = vault([
      org,
      note('Acme.md', { type: 'Company' }),
      note('Alice.md', { type: 'Person' }, 'worksAt:: [[Acme]] {since: 2020, note: "x"}'),
      note('Carol.md', { type: 'Person' }, 'worksAt:: [[Acme]] {role: cto}'),
    ]);
    const diags = validateSchemas(graph, schemasFromGraph(graph, 'Types/'));
    expect(withoutStyles(diags)).toEqual([
      { path: 'Alice.md', line: 0, column: 0, message: "Missing required property 'role' on edge 'worksAt'", code: 'missing-edge-property' },
      { path: 'Carol.md', line: 0, column: 0, message: "Edge property 'role' value 'cto' is not one of: dev, ops", code: 'edge-value-not-allowed' },
    ]);
    expect(graph.edges().next().value).toBeDefined();
  });

  // @tg: verifies:: [[tests/edge-notes#Findings in the edge note]] {since: "2026-10-11", level: unit}
  // @lat: [[tests/edge-notes#Findings in the edge note]]
  // @tg: verifies:: [[openspec:graph-model#Findings at the declaring file#Edge property validated in the edge note]]
  it('reports edge property findings for an edge note at the edge note', () => {
    const graph = vault([
      org,
      note('Acme.md', { type: 'Company' }),
      note('Alice.md', { type: 'Person' }),
      note('Alice at Acme.md', { type: 'edge', from: '[[Alice]]', to: '[[Acme]]', edgeType: 'worksAt', since: 2020 }),
    ]);
    expect(withoutStyles(validateSchemas(graph, schemasFromGraph(graph, 'Types/')))).toEqual([
      { path: 'Alice at Acme.md', line: 0, column: 0, message: "Missing required property 'role' on edge 'worksAt'", code: 'missing-edge-property' },
    ]);
  });

  // @tg: verifies:: [[tests/schema-notes#Edge endpoint validation]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Edge endpoint validation]]
  // @tg: verifies:: [[openspec:schema-notes#Edge endpoint validation#Stub target not reported]]
  // @tg: verifies:: [[openspec:schema-notes#Edge endpoint validation#Wrong target type]]
  it('reports wrong target and source types but not stubs or untyped notes', () => {
    const graph = vault([
      org,
      note('Bob.md', { type: 'Person' }, 'worksAt:: [[Plain]] {role: dev}\nknows:: [[Ghost]]'),
      note('Plain.md', {}),
      note('Alice.md', { type: 'Person' }, 'worksAt:: [[Bob]] {role: dev}'),
      note('Acme.md', { type: 'Company' }, 'worksAt:: [[Bob]] {role: dev}'),
    ]);
    const msgs = validateSchemas(graph, schemasFromGraph(graph, 'Types/')).map((d) => `${d.path}:${d.line} ${d.message}`);
    expect(msgs).toEqual([
      "Alice.md:0 Edge 'worksAt' expects target type Company, found Person",
      "Acme.md:0 Edge 'worksAt' expects source type Person, found Company",
    ]);
  });
});

describe('names a Cypher query escapes', () => {
  // Names with spaces, dots, hyphens, backticks and other characters a bare Cypher name cannot hold.
  const ontology: NoteInput = {
    path: 'Types/Ontology.md',
    text: '',
    frontmatter: {
      schemas: {
        'Legal Entity': {
          properties: { 'date of birth': { kind: 'date', required: true }, 'a`b': { values: ['x', 'y'] } },
          edges: { 'works for': 'Org.Unit' },
        },
        'Org.Unit': {},
      },
      edgeTypes: { 'works for': { from: 'Legal Entity', to: 'Org.Unit', properties: { 'start-date': { kind: 'date', required: true } } } },
    },
  };
  const notes = (): NoteInput[] => [
    ontology,
    note('Ada.md', { type: 'Legal Entity', 'date of birth': '1990-01-01', 'a`b': 'x', 'works for': { _: '[[Acme]]', 'start-date': '2020-01-01' } }),
    note('Acme.md', { type: 'Org.Unit' }),
    note('Bob.md', { type: 'Legal Entity', 'a`b': 'z', 'works for': '[[Ada]]' }),
  ];

  // @tg: verifies:: [[tests/schema-notes#Names a Cypher query escapes]] {since: "2026-12-14", level: unit}
  // @lat: [[tests/schema-notes#Names a Cypher query escapes]]
  // @tg: verifies:: [[openspec:schema-notes#Type names#Names a query writes in backticks]]
  it('declares, validates and queries types, edge types and properties with any name', () => {
    // Frontmatter edges are on: Ada's edge is written in frontmatter, Bob's too.
    const graph = new Graph((l) => (notes().some((n) => n.path === `${l}.md`) ? `${l}.md` : null), undefined, { frontmatterEdges: true });
    for (const n of notes()) graph.upsertNote(n);
    const set = schemasFromGraph(graph, 'Types/');
    // The type names are reported with their Cypher forms, and still read; `works for` is a name an edge line carries, and
    // property names are not reported.
    expect(set.diagnostics.map((d) => [d.code, d.message])).toEqual([
      ['invalid-name', "Type 'Legal Entity': Cypher queries must write this name in backticks, as `Legal Entity`; a plain name (a letter or _, then letters, digits or _) needs none"],
      ['invalid-name', "Type 'Org.Unit': Cypher queries must write this name in backticks, as `Org.Unit`; a plain name (a letter or _, then letters, digits or _) needs none"],
    ]);
    expect([...set.declared.keys()].sort()).toEqual(['Legal Entity', 'Org.Unit']);
    expect(set.edgeTypes.get('works for')?.properties.map((p) => p.name)).toEqual(['start-date']);

    // Validation names every declaration as it was written.
    const msgs = validateSchemas(graph, set).map((d) => `${d.path} ${d.message}`);
    expect(msgs).toEqual([
      "Bob.md Missing required property 'date of birth' for type Legal Entity",
      "Bob.md Property 'a`b' value 'z' is not one of: x, y",
      "Bob.md Edge 'works for' expects target type Org.Unit, found Legal Entity",
      "Bob.md Missing required property 'start-date' on edge 'works for'",
    ]);

    // Each name is reachable in backticks, written out or built with quoteName.
    const engine = new BuiltinEngine(graph);
    const r = engine.run(
      'MATCH (p:`Legal Entity`)-[r:`works for`]->(o:`Org.Unit`) ' +
        'RETURN p.title AS who, p.`date of birth` AS born, p.`a``b` AS ab, r.`start-date` AS since, o.title AS org',
    );
    expect(r.rows).toEqual([['Ada', '1990-01-01', 'x', '2020-01-01', 'Acme']]);
    const q = `MATCH (p:${quoteName('Legal Entity')}) WHERE p.${quoteName('a`b')} = $v RETURN p.title AS t`;
    expect(q).toBe('MATCH (p:`Legal Entity`) WHERE p.`a``b` = $v RETURN p.title AS t');
    expect(engine.run(q, { v: 'z' }).rows).toEqual([['Bob']]);
  });

  // @tg: verifies:: [[tests/schema-notes#Type names that are not plain]] {since: "2026-12-14", level: unit}
  // @lat: [[tests/schema-notes#Type names that are not plain]]
  // @tg: verifies:: [[openspec:schema-notes#Type names#Type name no note can have]]
  it('reports type names that are not plain names as invalid-name, and still reads them', () => {
    for (const name of ['Person', '_x', 'größe', 'date_of_birth', 'x1']) expect(isPlainName(name)).toBe(true);
    for (const name of ['Legal Entity', 'Org.Unit', 'a`b', 'works-at', ':x', '1x', '']) expect(isPlainName(name)).toBe(false);
    for (const name of ['Legal Entity', 'Org.Unit', 'a`b', ':x']) expect(isTypeName(name)).toBe(true);
    for (const name of ['', ' ', ' Person', 'Person ', 'Person\n']) expect(isTypeName(name)).toBe(false);
    const noNote = 'no note can have this type, because type names in notes are trimmed and empty ones dropped; use a name without leading or trailing whitespace';
    const n = readSchemaNote('Types/O.md', { schemas: { Person: {}, 'a`b': {}, ' Person': { properties: { name: 'text' } }, '': {} } });
    expect(n.diagnostics.map((d) => [d.code, d.message])).toEqual([
      ['invalid-name', "Type 'a`b': Cypher queries must write this name in backticks, as `a``b`; a plain name (a letter or _, then letters, digits or _) needs none"],
      ['invalid-name', `Type ' Person': ${noNote}`],
      ['invalid-name', `Type '': ${noNote}`],
    ]);
    expect(n.types.map((t) => t.type)).toEqual(['Person', 'a`b', ' Person', '']);
    // The title of a `schema:` note is a type name too.
    expect(readSchemaNote('Types/Legal Entity.md', { schema: {} }).diagnostics.map((d) => d.message)).toEqual([
      "Type 'Legal Entity': Cypher queries must write this name in backticks, as `Legal Entity`; a plain name (a letter or _, then letters, digits or _) needs none",
    ]);
    // A note's ` Person` is the label `Person`, which the declaration above does not match.
    const graph = vault([{ path: 'Ada.md', text: '', frontmatter: { type: ' Person' } }]);
    expect(graph.writtenLabels('Ada.md')).toEqual(['Person']);
  });
});

describe('reserved names', () => {
  // @lat: [[tests/schema-notes#Reserved names]]
  // @tg: verifies:: [[openspec:schema-notes#Reserved names#Names of the schema ontology]] {level: unit}
  it('reads tgs: names without a report, and reports any other name with a colon', () => {
    const codes = (fm: Record<string, unknown>) => readSchemaNote('Types/R.md', fm).diagnostics.map((d) => d.code);
    expect(codes({ schemas: { 'tgs:Thing': {} }, edgeTypes: { 'tgs:part_of': { inverseEdge: 'tgs:has_part' } } })).toEqual([]);
    expect(codes({ schemas: { 'schema:Thing': {} }, edgeTypes: { 'tgs:a-b': { inverseEdge: 'tg:x' } } })).toEqual(['invalid-name', 'invalid-name', 'invalid-name']);
    expect(codes({ schemas: { 'tgs:': {} } })).toEqual(['invalid-name']);
  });
});

describe('templates', () => {
  // @tg: verifies:: [[tests/schema-notes#Template note used]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Template note used]]
  // @tg: verifies:: [[openspec:schema-notes#Create a note from a type#Template note used]]
  // @tg: verifies:: [[openspec:tgs-spec#Host independence#Markdown link template]]
  it('resolves template links and prefers the linked note over the schema body', () => {
    const resolve = (l: string) => (l === 'Templates/Person' || l === 'Person' ? 'Templates/Person.md' : null);
    expect(templatePath('[[Templates/Person]]', 'Types/Person.md', resolve)).toBe('Templates/Person.md');
    expect(templatePath('[[Person|tpl]]', 'Types/Person.md', resolve)).toBe('Templates/Person.md');
    expect(templatePath('[Person](../Templates/Person.md)', 'Types/Person.md', resolve)).toBe('Templates/Person.md');
    expect(templatePath('Templates/Person', 'Types/Person.md', resolve)).toBe('Templates/Person.md');
    const { schema } = readSchema('Types/Person.md', { schema: { template: '[[Templates/Person]]' } });
    expect(schema.template).toBe('[[Templates/Person]]');
    expect(chooseTemplate(schema, { linkedBody: '## From template', schemaBody: '## From schema' })).toEqual({ body: '## From template', generated: false });
    expect(chooseTemplate(schema, { linkedBody: null, schemaBody: '## From schema' })).toEqual({ body: '## From schema', generated: false });
  });

  // @tg: verifies:: [[tests/schema-notes#Template generated]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/schema-notes#Template generated]]
  // @tg: verifies:: [[openspec:schema-notes#Create a note from a type#Template generated from schema]]
  it('generates a template with property placeholders and edge lines that create no edges', () => {
    const set = schemaSetFromGraph([note('Types/Org.md', { schemas: { Company: { properties: { name: 'text', founded: 'date', tags: 'list', size: { default: 'small' } }, edges: { employs: 'Person' } } } }, '# Org docs')]);
    const company = set.schemas.get('Company')!;
    const { body, generated } = chooseTemplate(company, { linkedBody: null, schemaBody: '# Org docs' });
    expect(generated).toBe(true);
    const text = renderNoteFromType(company, body, { placeholders: true });
    expect(text).toBe('---\ntype: Company\nname:\nfounded:\ntags: []\nsize: small\n---\n\n## Notes\n\n## Relations\n\n- employs::\n');
    expect(parseYaml(splitFrontmatter(text).yaml!)).toEqual({ type: 'Company', name: null, founded: null, tags: [], size: 'small' });
    const graph = vault([{ path: 'Acme.md', text, frontmatter: parseYaml(splitFrontmatter(text).yaml!) }]);
    expect(graph.outEdges('Acme.md')).toEqual([]);
    expect(graph.diagnostics()).toEqual([]);
  });
});

describe('edge type styling', () => {
  // @tg: verifies:: [[tests/visualization-config#Edge type entry styles edges]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/visualization-config#Edge type entry styles edges]]
  // @tg: verifies:: [[openspec:visualization-config#Edge type styling#Edge type entry styles edges]]
  it('styles edges from an edgeTypes entry, winning over visualization.edges per attribute', () => {
    const set = schemaSetFromGraph([
      note('Types/Org.md', { edgeTypes: { worksAt: { visualization: { color: 'green' } } } }),
      note('Types/Person.md', { schema: { visualization: { edges: { worksAt: { color: 'red', line: 'dashed' } } } } }),
    ]);
    const { sources, diagnostics } = styleSourcesFromSchemas(set.schemas, undefined, set.edgeTypes);
    expect(diagnostics).toEqual([]);
    const s = resolveEdgeStyle('worksAt', 1, sources);
    expect([s.color, s.line]).toEqual(['green', 'dashed']);
  });
});

function schemaSetFromGraph(notes: NoteInput[]) {
  return schemasFromGraph(vault(notes), 'Types/');
}
