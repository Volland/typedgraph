import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  DEFAULT_BASE_IRI,
  TGS_NAMESPACE,
  TGS_VERSION,
  Graph,
  iriOf,
  noteDocumentDiagnostics,
  parseAsciidoc,
  readSchemaNote,
  scaffoldSchemaNote,
  schemasFromGraph,
  splitFrontmatter,
  validateSchemas,
  type Diagnostic,
  type NoteInput,
  type EdgeTypeSchema,
  type SchemaSet,
  isEdgeTypeName,
} from '../src/index.js';
import { exportOwl } from '../src/owl.js';
import { exportShacl, importShacl } from '../src/shacl.js';

const SPEC = join(__dirname, '../../../spec/tgs');
const WRITE = process.env.TGS_WRITE_EXPECTED === '1';
const ajv = new Ajv({ strict: true, allowUnionTypes: true });
const validateJson = ajv.compile(JSON.parse(readFileSync(join(SPEC, 'tgs.schema.json'), 'utf8')));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
}

function loadVault(dir: string): NoteInput[] {
  return files(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const text = readFileSync(f, 'utf8');
      const { yaml } = splitFrontmatter(text);
      return { path: relative(dir, f), text, frontmatter: yaml === null ? null : (parseYaml(yaml) as Record<string, unknown>) };
    });
}

function graphOf(notes: NoteInput[]): Graph {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((l) => [...paths].find((p) => p === `${l}.md` || p.endsWith(`/${l}.md`)) ?? null);
  for (const n of notes) graph.upsertNote(n);
  return graph;
}

/** What the mapping form of an inverse adds to its name, in the form of the conformance examples. */
const inverseDecl = (inv: EdgeTypeSchema['inverseEdge'], prefixes: Record<string, string>) =>
  inv && (inv.uri !== null || inv.style !== null || inv.description) ? { inverse: { iri: iriOf(inv, inv.name, DEFAULT_BASE_IRI, prefixes), visualization: inv.style, ...(inv.description ? { description: inv.description } : {}) } } : {};

/** Declarations in an implementation-neutral form: names, expanded IRIs and defaults applied. */
function declarations(set: SchemaSet) {
  const iri = (d: { uri: string | null }, name: string) => iriOf(d, name, DEFAULT_BASE_IRI, set.prefixes);
  const props = (ps: SchemaSet['schemas'] extends Map<string, infer T> ? (T extends { properties: infer P } ? P : never) : never) =>
    ps.map((p) => ({ name: p.name, iri: iri(p, p.name), kind: p.kind, required: p.required, many: p.many, values: p.values, default: p.default, ...(p.description ? { description: p.description } : {}) }));
  return {
    types: [...set.schemas.values()]
      .sort((a, b) => a.type.localeCompare(b.type))
      .map((t) => ({
        name: t.type,
        note: t.path,
        iri: iri(t, t.type),
        properties: props(t.properties),
        edges: t.edges,
        template: t.template,
        ...(t.ids.length ? { ids: t.ids } : {}),
        ...(t.description ? { description: t.description } : {}),
        ...(t.elements?.length ? { elements: t.elements } : {}),
        ...(t.sections?.length ? { sections: t.sections } : {}),
        ...(t.abstract ? { abstract: true } : {}),
        ...(t.is?.length ? { is: t.is, supertypes: set.supertypes.get(t.type) ?? [] } : {}),
        ...(t.aliases?.length ? { aliases: t.aliases } : {}),
      })),
    edgeTypes: [...set.edgeTypes.values()]
      .sort((a, b) => a.type.localeCompare(b.type))
      .map((e) => ({ name: e.type, note: e.path, iri: iri(e, e.type), from: e.from, to: e.to, properties: props(e.properties), ...(e.description ? { description: e.description } : {}), ...(e.inverseEdge ? { inverseEdge: e.inverseEdge.name } : {}), ...inverseDecl(e.inverseEdge, set.prefixes) })),
  };
}

const diagnosticsOf = (ds: Diagnostic[]) =>
  ds
    .map((d) => ({ path: d.path, line: d.line ? d.line + 1 : null, diagnostic: d.code }))
    .sort((a, b) => `${a.path}:${String(a.line).padStart(5, '0')}:${a.diagnostic}`.localeCompare(`${b.path}:${String(b.line).padStart(5, '0')}:${b.diagnostic}`));

const cases = readdirSync(join(SPEC, 'examples')).sort();

describe('TGS conformance examples', () => {
  // @tg: verifies:: [[tests/tgs-spec#Conformance examples pass]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/tgs-spec#Conformance examples pass]]
  // @tg: verifies:: [[openspec:tgs-spec#Conformance levels#Conformance examples shipped]] {level: unit}
  it.each(cases)('%s', (name) => {
    const dir = join(SPEC, 'examples', name);
    const notes = loadVault(join(dir, 'vault'));
    const graph = graphOf(notes);
    const set = schemasFromGraph(graph, 'Types/');
    // A reader labels notes typed with an alias by the type's name (section 2).
    graph.setTypeAliases(set.aliases);
    const actual = { ...declarations(set), diagnostics: diagnosticsOf([...set.diagnostics, ...validateSchemas(graph, set), ...noteDocumentDiagnostics(graph, set)]) };
    const expectedPath = join(dir, 'expected.json');
    const shapesPath = join(dir, 'shapes.ttl');
    const bodies = new Map(notes.map((n) => [n.path, splitFrontmatter(n.text).body]));
    const ttl = exportShacl(set, { body: (p) => bodies.get(p) ?? null });
    const ontologyPath = join(dir, 'ontology.ttl');
    const owl = exportOwl(set, { body: (p) => bodies.get(p) ?? null }).turtle;
    if (WRITE) {
      const old = existsSync(expectedPath) ? (JSON.parse(readFileSync(expectedPath, 'utf8')) as { invalidAgainstJsonSchema?: string[] }) : {};
      writeFileSync(expectedPath, `${JSON.stringify({ invalidAgainstJsonSchema: old.invalidAgainstJsonSchema ?? [], ...actual }, null, 2)}\n`);
      if (name.includes('shacl') || name.includes('inheritance')) writeFileSync(shapesPath, ttl);
      if (['shacl', 'owl', 'inheritance', 'inverse'].some((k) => name.includes(k))) writeFileSync(ontologyPath, owl);
    }
    const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as typeof actual & { invalidAgainstJsonSchema: string[] };
    expect(actual).toEqual({ types: expected.types, edgeTypes: expected.edgeTypes, diagnostics: expected.diagnostics });
    if (existsSync(shapesPath)) expect(ttl).toBe(readFileSync(shapesPath, 'utf8'));
    if (existsSync(ontologyPath)) expect(owl).toBe(readFileSync(ontologyPath, 'utf8'));
    for (const n of notes.filter((x) => x.path.startsWith('Types/'))) {
      expect(validateJson(n.frontmatter ?? {}), `${name}/${n.path} against the JSON Schema`).toBe(!expected.invalidAgainstJsonSchema.includes(n.path));
    }
  });
});

describe('TGS JSON Schema', () => {
  // @tg: verifies:: [[tests/tgs-spec#Spec examples validate]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/tgs-spec#Spec examples validate]]
  // @tg: verifies:: [[openspec:tgs-spec#Machine-readable schema#Examples validate]]
  it('accepts every YAML example in the specification and the scaffold', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    const blocks = [...spec.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]!);
    expect(blocks.length).toBeGreaterThanOrEqual(3);
    for (const block of blocks) {
      const yaml = block.replace(/^#.*\n/, '').replace(/^---\n/, '').replace(/\n---\n[\s\S]*$/, '\n');
      const parsed = parseYaml(yaml) as Record<string, unknown>;
      const fm = ['schema', 'schemas', 'edgeTypes', 'prefixes', 'tgs'].some((k) => k in parsed) ? parsed : { schema: parsed };
      expect(validateJson(fm), JSON.stringify(validateJson.errors)).toBe(true);
      expect(readSchemaNote('Types/Example.md', fm).diagnostics).toEqual([]);
    }
    expect(validateJson(parseYaml(splitFrontmatter(scaffoldSchemaNote()).yaml!))).toBe(true);
  });

  // @tg: verifies:: [[tests/tgs-spec#Invalid notes rejected]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/tgs-spec#Invalid notes rejected]]
  // @tg: verifies:: [[openspec:tgs-spec#Machine-readable schema#Invalid note rejected]]
  it('rejects malformed declarations', () => {
    for (const bad of [{ schema: { edges: 5 } }, { schema: { properties: { a: { kind: 'emotion' } } } }, { schemas: { A: { inherits: 'B' } } }, { tgs: '1.0' }, { edgeTypes: { e: { from: 3 } } }]) {
      expect(validateJson(bad), JSON.stringify(bad)).toBe(false);
    }
    // Type names may be anything a note's type can carry, but not empty or padded with whitespace (TGS 0.8).
    for (const name of ['Legal Entity', 'Org.Unit', 'a`b', 'x']) expect(validateJson({ schemas: { [name]: {} } }), name).toBe(true);
    for (const name of ['', ' ', ' Person', 'Person ', 'Person\n']) expect(validateJson({ schemas: { [name]: {} } }), JSON.stringify(name)).toBe(false);
  });

  // @tg: verifies:: [[tests/inverse-edges#Inverse declared as a mapping]] {level: unit}
  // @lat: [[tests/inverse-edges#Inverse declared as a mapping]]
  it('accepts both forms of inverseEdge and rejects a mapping without a name or with unknown keys', () => {
    expect(validateJson({ edgeTypes: { a: { inverseEdge: 'b' } } })).toBe(true);
    expect(validateJson({ edgeTypes: { a: { inverseEdge: { name: 'b', uri: 'schema:employee', visualization: { line: 'dashed' }, description: 'B of A.' } } } })).toBe(true);
    expect(validateJson({ edgeTypes: { 'a-b': { inverseEdge: 'x-' } } })).toBe(true);
    expect(validateJson({ edgeTypes: { 'schema:worksFor': {} } })).toBe(false);
    // Edge line names are the keys of Dataview's full-line inline fields (TGS 0.8), and the JSON Schema agrees with isEdgeTypeName.
    for (const name of ['works for', 'a/b', '2nd', 'due 📅', 'x-', 'größer_als', 'x_', 'schema:worksFor', '-x', '/x', 'x ', ' x', 'a.b', 'x*', '']) {
      expect(validateJson({ edgeTypes: { [name]: {} } }), JSON.stringify(name)).toBe(isEdgeTypeName(name));
    }
    // Reserved names are the exception: no edge line carries them, but they may be declared.
    for (const name of ['tgs:has_property', 'tgs:größe']) {
      expect(isEdgeTypeName(name)).toBe(false);
      expect(validateJson({ schemas: { [name]: {} }, edgeTypes: { [name]: { inverseEdge: name } } }), name).toBe(true);
      expect(validateJson({ edgeTypes: { a: { inverseEdge: { name } } } }), name).toBe(true);
    }
    for (const name of ['tgs:', 'tgs:a-b', 'tgs:a:b', 'tg:a', 'xtgs:a']) expect(validateJson({ edgeTypes: { [name]: {} } }), name).toBe(false);
    for (const bad of [{ uri: 'x:y' }, { name: 'b', colour: 'red' }, { name: 'not.a.name' }, ['b'], 'has.employee', 'a:b', '-x', { name: '/a' }]) {
      expect(validateJson({ edgeTypes: { a: { inverseEdge: bad } } }), JSON.stringify(bad)).toBe(false);
    }
  });

  // @tg: verifies:: [[tests/tgs-spec#Namespace terms documented]] {since: "2026-10-06", level: unit}
  // @lat: [[tests/tgs-spec#Namespace terms documented]]
  // @tg: verifies:: [[openspec:tgs-spec#Namespace IRI#Namespace documented]]
  it('documents every tgs: term the RDF exports and the schema ontology use', () => {
    const ns = JSON.parse(readFileSync(join(SPEC, 'namespace.json'), 'utf8')) as { namespace: string; terms: { term: string; on: string }[] };
    const used = new Set<string>();
    const src = ['shacl/export.ts', 'shacl/import.ts', 'owl/export.ts'].map((f) => readFileSync(join(__dirname, '../src', f), 'utf8')).join('\n');
    for (const m of src.matchAll(/\$\{TGS\}(\w+)|\btgs\('(\w+)'\)/g)) used.add((m[1] ?? m[2])!);
    const terms = (schemaGraph: boolean) => ns.terms.filter((t) => t.on.startsWith('schema graph') === schemaGraph).map((t) => t.term).sort();
    expect([...used].sort()).toEqual(terms(false));
    const ontology = readFileSync(join(SPEC, '../../ontologies/schema/Types/schema-types.md'), 'utf8');
    expect([...ontology.matchAll(/^ {4}uri: "tgs:(\w+)"$/gm)].map((m) => m[1]).sort()).toEqual(terms(true));
    expect(ns.namespace).toBe('https://typedgraph.org/ns/tgs#');
  });
});

describe('TGS AsciiDoc notes', () => {
  // @tg: verifies:: [[openspec:tgs-spec#AsciiDoc notes in TGS 0.3#AsciiDoc example]] {level: unit}
  // @lat: [[tests/tgs-spec#AsciiDoc example reads as documented]]
  it('reads the AsciiDoc example of the specification into the graph it shows', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    const block = /```asciidoc\n([\s\S]*?)```/.exec(spec)![1]!;
    const r = parseAsciidoc(block, 'book/ch03.adoc', { parseYaml });
    expect(r.title).toBe('Metagraphs');
    expect(r.meta).toEqual({ type: 'Chapter', status: 'draft', pages: 12 });
    expect(r.edges.map((e) => [e.type, e.target, e.props])).toEqual([
      ['cites', 'Pavlyshyn 2024', { page: 12, section: 'book/ch03.adoc#Definition' }],
      ['defines', 'Metagraph', { section: 'book/ch03.adoc#Definition' }],
    ]);
    expect(r.sections.find((x) => x.aliases.includes('definition'))?.id).toBe('book/ch03.adoc#Definition');
  });

  // @tg: verifies:: [[openspec:tgs-spec#AsciiDoc notes in TGS 0.3#Published 0.3]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.3 published beside 0.2]]
  it('keeps 0.3, with AsciiDoc notes, beside 0.2 archived unchanged', () => {
    const v03 = readFileSync(join(SPEC, 'archive/v0.3/SPEC.md'), 'utf8');
    expect(v03).toContain('# Typed Graph Schema (TGS) 0.3');
    expect(v03).toContain('### 2.1 AsciiDoc notes');
    expect(JSON.parse(readFileSync(join(SPEC, 'archive/v0.3/tgs.schema.json'), 'utf8')).$id).toContain('/spec/tgs/v0.3/');
    const archived = readFileSync(join(SPEC, 'archive/v0.2/SPEC.md'), 'utf8');
    expect(archived).toContain('# Typed Graph Schema (TGS) 0.2');
    expect(archived).not.toContain('AsciiDoc');
  });

  // @tg: verifies:: [[openspec:document-elements#TGS 0.5 published#Published 0.5]] {level: unit}
  // @lat: [[tests/document-elements#TGS 0.5 published beside 0.4]]
  it('keeps 0.5, with element scope and the normal form, beside 0.4', () => {
    const v05 = readFileSync(join(SPEC, 'archive/v0.5/SPEC.md'), 'utf8');
    expect(v05).toContain('# Typed Graph Schema (TGS) 0.5');
    expect(v05).toContain('### 4.4 Nesting and scope');
    expect(v05).toContain('### 4.9 Normal form');
    expect(JSON.parse(readFileSync(join(SPEC, 'archive/v0.5/tgs.schema.json'), 'utf8')).$id).toContain('/spec/tgs/v0.5/');
    const v04 = readFileSync(join(SPEC, 'archive/v0.4/SPEC.md'), 'utf8');
    expect(v04).toContain('# Typed Graph Schema (TGS) 0.4');
    expect(v04).not.toContain('### 4.4 Nesting and scope');
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.6 published#Published 0.6 at typedgraph.org]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.6 published at typedgraph.org]]
  it('publishes 0.6 with every identifier under typedgraph.org', () => {
    const spec = readFileSync(join(SPEC, 'archive/v0.6/SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.6');
    expect(spec).toContain('| **This version** | `https://typedgraph.org/spec/tgs/v0.6/` |');
    expect(spec).toContain('| **Namespace** | `https://typedgraph.org/ns/tgs#` (prefix `tgs:`) |');
    expect(JSON.parse(readFileSync(join(SPEC, 'archive/v0.6/tgs.schema.json'), 'utf8')).$id).toBe('https://typedgraph.org/spec/tgs/v0.6/tgs.schema.json');
    expect(TGS_NAMESPACE).toBe('https://typedgraph.org/ns/tgs#');
    // 0.5 stays as published, with its former addresses.
    expect(readFileSync(join(SPEC, 'archive/v0.5/SPEC.md'), 'utf8')).toContain('`https://volland.github.io/obsigraph/spec/tgs/v0.5/`');
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.7 published#Published 0.7 with type inheritance]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.7 adds type inheritance]]
  it('published 0.7 with is and abstract, and archived 0.6 unchanged', () => {
    const spec = readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.7');
    expect(spec).toContain('| **This version** | `https://typedgraph.org/spec/tgs/v0.7/` |');
    expect(spec).toContain('### 4.10 Inheritance');
    const schema = JSON.parse(readFileSync(join(SPEC, 'archive/v0.7/tgs.schema.json'), 'utf8'));
    expect(schema.$id).toBe('https://typedgraph.org/spec/tgs/v0.7/tgs.schema.json');
    expect(Object.keys(schema.$defs.typeDeclaration.properties)).toEqual(expect.arrayContaining(['is', 'abstract']));
    // 0.6 notes are 0.7 notes, and the 0.6 JSON Schema rejects the new keys.
    const v06 = ajv.compile({ ...JSON.parse(readFileSync(join(SPEC, 'archive/v0.6/tgs.schema.json'), 'utf8')), $id: 'urn:test:v0.6' });
    expect(v06({ schemas: { A: { abstract: true }, B: { is: 'A' } } })).toBe(false);
    expect(validateJson({ schemas: { A: { abstract: true }, B: { is: 'A' } } })).toBe(true);
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.7 published#0.6 note under 0.7]] {level: unit}
  // @tg: verifies:: [[tests/inverse-edges#TGS 0.7 published with inverse edges]] {level: unit}
  // @lat: [[tests/inverse-edges#TGS 0.7 published with inverse edges]]
  it('published 0.7 with inverse edges, keeping 0.6 unchanged in the archive', () => {
    const spec = readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.7');
    expect(spec).toContain('| **This version** | `https://typedgraph.org/spec/tgs/v0.7/` |');
    expect(spec).toContain('### 6.1 Inverse and symmetric edge types');
    expect(JSON.parse(readFileSync(join(SPEC, 'archive/v0.7/tgs.schema.json'), 'utf8')).$id).toBe('https://typedgraph.org/spec/tgs/v0.7/tgs.schema.json');
    expect(readFileSync(join(SPEC, 'archive/v0.6/SPEC.md'), 'utf8')).not.toContain('inverseEdge');
    // Every 0.6 conformance example reads the same under 0.7.
    for (const name of readdirSync(join(SPEC, 'archive/v0.6/examples'))) {
      const set = schemasFromGraph(graphOf(loadVault(join(SPEC, 'archive/v0.6/examples', name, 'vault'))), 'Types/');
      const expected = JSON.parse(readFileSync(join(SPEC, 'archive/v0.6/examples', name, 'expected.json'), 'utf8')) as { edgeTypes: unknown };
      expect(declarations(set).edgeTypes, name).toEqual(expected.edgeTypes);
    }
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.8 draft#Draft 0.8 with type aliases]] {level: unit}
  // @tg: verifies:: [[tests/tgs-spec#Version 0.8 drafted with type aliases]] {since: "0.33.0", level: unit}
  // @lat: [[tests/tgs-spec#Version 0.8 drafted with type aliases]]
  it('drafts 0.8 with type aliases, keeping 0.7 the latest published version', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.8 (draft)');
    expect(spec).toContain('| **Version** | 0.8 (draft;');
    expect(spec).not.toMatch(/\| \*\*Version\*\* \| 0\.8 \(published/);
    expect(spec).toContain('| **This version** | `https://typedgraph.org/spec/tgs/v0.8/` |');
    expect(spec).toContain('### 4.11 Aliases');
    expect(spec).toContain('| `type-alias` |');
    const schema = JSON.parse(readFileSync(join(SPEC, 'tgs.schema.json'), 'utf8'));
    expect(schema.$id).toBe('https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json');
    expect(validateJson({ schema: { aliases: 'ADR' } })).toBe(true);
    expect(validateJson({ schemas: { Decision: { aliases: ['ADR', 'Choice'], is: 'Record' }, Record: { abstract: true } } })).toBe(true);
    expect(validateJson({ schema: { aliases: [] } })).toBe(false);
    expect(validateJson({ schema: { aliases: [3] } })).toBe(false);
    expect(TGS_VERSION).toBe('0.8');
    const site = readFileSync(join(__dirname, '../../../site/build-spec.mjs'), 'utf8');
    expect(site).toContain("const VERSION = '0.8'");
    expect(site).toContain('const DRAFT = true;');
    // 0.7 stays as published: no aliases, and its JSON Schema rejects the key.
    expect(readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8')).not.toContain('aliases');
    const v07 = ajv.compile({ ...JSON.parse(readFileSync(join(SPEC, 'archive/v0.7/tgs.schema.json'), 'utf8')), $id: 'urn:test:v0.7' });
    expect(v07({ schema: { aliases: 'ADR' } })).toBe(false);
    expect(existsSync(join(SPEC, 'archive/v0.7/examples/11-type-aliases'))).toBe(false);
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.8 draft#Draft 0.8 with unknown-type]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.8 adds unknown-type]]
  it('drafts 0.8 with unknown-type, and archives 0.7 unchanged', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.8');
    expect(spec).toContain('| **This version** | `https://typedgraph.org/spec/tgs/v0.8/` |');
    expect(spec).toContain('| `unknown-type` |');
    expect(JSON.parse(readFileSync(join(SPEC, 'tgs.schema.json'), 'utf8')).$id).toBe('https://typedgraph.org/spec/tgs/v0.8/tgs.schema.json');
    expect(TGS_VERSION).toBe('0.8');
    expect(readFileSync(join(__dirname, '../../../site/build-spec.mjs'), 'utf8')).toContain("const VERSION = '0.8'");
    expect(readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8')).not.toContain('unknown-type');
    // Every 0.7 conformance example reads the same declarations under 0.8.
    for (const name of readdirSync(join(SPEC, 'archive/v0.7/examples'))) {
      const set = schemasFromGraph(graphOf(loadVault(join(SPEC, 'archive/v0.7/examples', name, 'vault'))), 'Types/');
      const expected = JSON.parse(readFileSync(join(SPEC, 'archive/v0.7/examples', name, 'expected.json'), 'utf8')) as { types: unknown; edgeTypes: unknown };
      expect(declarations(set), name).toEqual({ types: expected.types, edgeTypes: expected.edgeTypes });
    }
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.8 draft#Draft 0.8 with names]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.8 adds names]]
  it('drafts 0.8 with names and invalid-name for type names, and archives 0.7 without them', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    expect(spec).toContain('### 2.2 Names');
    for (const kind of ['**plain name**', '**edge line name**', '**quoted name**']) expect(spec).toContain(kind);
    expect(spec).toContain('or a type name is not a plain name (section 2.2; 0.8)');
    expect(readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8')).not.toContain('### 2.2 Names');
    const expected = JSON.parse(readFileSync(join(SPEC, 'examples/13-names/expected.json'), 'utf8')) as { diagnostics: { path: string; diagnostic: string }[] };
    // `Legal Entity`, `Org.Unit` and ` Person` as types; `works for` is an edge line name, which `Ada.md` writes as `**works for**::`.
    expect(expected.diagnostics.filter((d) => d.diagnostic === 'invalid-name').length).toBe(3);
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.8 draft#Draft 0.8 with the OWL mapping]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.8 adds the OWL mapping]]
  it('drafts 0.8 with the OWL mapping and an OWL exporter level, 0.7 archived without them', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    expect(spec).toContain('# Typed Graph Schema (TGS) 0.8 (draft)');
    expect(spec).toContain('## 14. OWL mapping');
    expect(spec).toContain('| **OWL exporter** |');
    expect(spec).toContain('| `owl-abstract` |');
    const ns = JSON.parse(readFileSync(join(SPEC, 'namespace.json'), 'utf8')) as { terms: { term: string }[] };
    expect(ns.terms.map((t) => t.term)).toContain('edgeType');
    expect(existsSync(join(SPEC, 'examples/12-owl/ontology.ttl'))).toBe(true);
    expect(readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8')).not.toContain('OWL mapping');
    expect(existsSync(join(SPEC, 'archive/v0.7/examples/12-owl'))).toBe(false);
  });

  // @tg: verifies:: [[openspec:tgs-spec#TGS 0.8 draft#Draft 0.8 with the OWL import]] {level: unit}
  // @lat: [[tests/tgs-spec#Version 0.8 adds the OWL import]]
  it('drafts 0.8 with the OWL import and an OWL importer level, 0.7 archived without them', () => {
    const spec = readFileSync(join(SPEC, 'SPEC.md'), 'utf8');
    expect(spec).toContain('### 14.8 Import');
    expect(spec).toContain('### 14.9 Round trip');
    expect(spec).toContain('| **OWL importer** |');
    expect(spec).toContain('| `owl-open-edges` |');
    expect(readFileSync(join(SPEC, 'archive/v0.7/SPEC.md'), 'utf8')).not.toContain('OWL importer');
  });

  // @tg: verifies:: [[openspec:tgs-spec#Namespace IRI#Former namespace imported]] {level: unit}
  // @lat: [[tests/tgs-spec#Former namespace imports unchanged]]
  it('imports an export written with the former tgs: namespace as the same declarations', () => {
    const current = readFileSync(join(SPEC, 'examples/05-shacl/shapes.ttl'), 'utf8');
    expect(current).toContain('@prefix tgs: <https://typedgraph.org/ns/tgs#> .');
    const former = current.replaceAll('https://typedgraph.org/ns/tgs#', 'https://volland.github.io/obsigraph/ns/tgs#');
    const a = importShacl(current, { base: 'urn:tgs:' });
    const b = importShacl(former, { base: 'urn:tgs:' });
    expect(b).toEqual(a);
    expect(b.prefixes).not.toHaveProperty('tgs');
    expect(a.types.some((t) => t.template)).toBe(true);
  });
});
