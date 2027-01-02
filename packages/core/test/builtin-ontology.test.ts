import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import Ajv from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { BUILTIN_TYPES, buildLatGraph, Graph, LatIndex, schemasFromGraph, splitFrontmatter, validateSchemas, type NoteInput, type SchemaSet } from '../src/index.js';
import { exportShacl } from '../src/shacl.js';

const ROOT = join(__dirname, '../../../ontologies');
const FILE = 'Types/builtin-types.md';
const validateJson = new Ajv({ strict: true, allowUnionTypes: true }).compile(JSON.parse(readFileSync(join(__dirname, '../../../spec/tgs/tgs.schema.json'), 'utf8')));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
}

/** The Markdown and AsciiDoc notes of one folder under `ontologies/`, README left out. */
function load(id: string): NoteInput[] {
  const dir = join(ROOT, id);
  return files(dir)
    .filter((f) => (f.endsWith('.md') || f.endsWith('.adoc')) && !f.endsWith('README.md'))
    .sort()
    .map((f) => {
      const text = readFileSync(f, 'utf8');
      if (f.endsWith('.adoc')) return { path: relative(dir, f), text, frontmatter: null };
      const { yaml } = splitFrontmatter(text);
      return { path: relative(dir, f), text, frontmatter: yaml === null ? null : (parseYaml(yaml) as Record<string, unknown>) };
    });
}

function build(notes: NoteInput[]): Graph {
  const paths = [...new Set(notes.map((n) => n.path))];
  const graph = new Graph((l) => paths.find((p) => p === l || ['.md', '.adoc'].some((ext) => p === `${l}${ext}` || p.endsWith(`/${l}${ext}`))) ?? null, undefined, { parseYaml });
  for (const n of notes) graph.upsertNote(n);
  return graph;
}

function check(notes: NoteInput[]): { set: SchemaSet; diagnostics: string[] } {
  const graph = build(notes);
  const set = schemasFromGraph(graph, 'Types/');
  return { set, diagnostics: [...set.diagnostics, ...validateSchemas(graph, set)].map((d) => `${d.path}:${d.line ?? ''} ${d.message}`) };
}

const builtin = () => load('builtin');

/** A lattice with nested sections, an element with an id, a link to a method and an annotated source file. */
function tgGraph(set: SchemaSet): Graph {
  const index = new LatIndex([
    {
      path: 'lat.md/server.md',
      text: '# Server\n\nHow the server starts.\n\n## Listening\n\nThe app listens on one port, see [[src/app.ts#App#listen]].\n\n<option id="fixed-port" outcome="chosen">\nOne port.\n</option>\n',
    },
  ]);
  // The annotation is split so tg check does not read this fixture as one of this repository's own.
  const code = { mode: 'annotated' as const, files: [{ path: 'src/app.ts', text: '// @' + 'lat: [[server#Server]]\nexport class App {\n  listen(port: number): void {\n    void port;\n  }\n}\n' }] };
  return buildLatGraph(index, { schemas: set, code }).graph;
}

describe('built-in ontology', () => {
  // @tg: verifies:: [[tests/builtin-ontology#Declares the built-in types]] {level: unit}
  // @lat: [[tests/builtin-ontology#Declares the built-in types]]
  it('declares exactly the built-in types and the derived edge types, cleanly', () => {
    const notes = builtin();
    expect(notes.map((n) => n.path)).toEqual([FILE]);
    const { set, diagnostics } = check(notes);
    expect(diagnostics).toEqual([]);
    // A node takes the style of its first label that has one, and these two come before a project's own type.
    expect(['Section', 'Element'].map((t) => set.schemas.get(t)!.style)).toEqual([null, null]);
    expect([...set.schemas.keys()].sort()).toEqual([...BUILTIN_TYPES].sort());
    expect([...set.edgeTypes.keys()].sort()).toEqual(['contains', 'references']);
    expect(validateJson(notes[0]!.frontmatter ?? {}), JSON.stringify(validateJson.errors)).toBe(true);
    const ttl = exportShacl(set, { body: () => splitFrontmatter(notes[0]!.text).body });
    for (const t of BUILTIN_TYPES) expect(ttl).toContain(`${t}Shape`);
  });

  // @tg: verifies:: [[tests/builtin-ontology#Describes the nodes tg makes]] {level: unit}
  // @lat: [[tests/builtin-ontology#Describes the nodes tg makes]]
  it("validates tg's own sections, elements, code files and symbols, and declares every property tg sets on them", () => {
    const { set } = check(builtin());
    const graph = tgGraph(set);
    const byLabel = (l: string) => [...graph.nodes()].filter((n) => n.labels.includes(l));
    for (const t of BUILTIN_TYPES) expect(byLabel(t).length, t).toBeGreaterThan(0);
    expect(validateSchemas(graph, set).map((d) => `${d.path} ${d.code} ${d.message}`)).toEqual([]);
    // Every property tg sets is declared, except the path and title the graph gives every node and, on elements, the element's own attributes.
    for (const t of BUILTIN_TYPES) {
      const declared = new Set(set.schemas.get(t)!.properties.map((p) => p.name));
      const attributes = t === 'Element' ? new Set(['id', 'outcome']) : new Set<string>();
      for (const n of byLabel(t)) for (const k of Object.keys(n.props)) if (!['path', 'title', 'type'].includes(k) && !attributes.has(k)) expect(declared.has(k), `${t}.${k}`).toBe(true);
    }
    const edgeTypes = new Set([...graph.edges()].map((e) => e.type));
    expect(edgeTypes.has('contains') && edgeTypes.has('references')).toBe(true);
  });

  // @tg: verifies:: [[tests/builtin-ontology#Hand-typed notes are checked]] {level: unit}
  // @lat: [[tests/builtin-ontology#Hand-typed notes are checked]]
  it('reports the properties tg always sets as missing on a note typed Section by hand', () => {
    const bare: NoteInput = { path: 'Notes/Loose.md', text: '---\ntype: Section\n---\nA section nobody parsed.\n', frontmatter: { type: 'Section' } };
    const found = check([...builtin(), bare]).diagnostics.filter((d) => d.startsWith('Notes/Loose.md'));
    expect(found).toEqual(["Notes/Loose.md:0 Missing required property 'section' for type Section", "Notes/Loose.md:0 Missing required property 'file' for type Section", "Notes/Loose.md:0 Missing required property 'depth' for type Section", "Notes/Loose.md:0 Missing required property 'startLine' for type Section", "Notes/Loose.md:0 Missing required property 'endLine' for type Section"]);
  });

  // @tg: verifies:: [[tests/builtin-ontology#Composes with every ontology]] {level: unit}
  // @lat: [[tests/builtin-ontology#Composes with every ontology]]
  it('composes with every gallery ontology, and is not one of them', () => {
    const gallery = readdirSync(ROOT).filter((f) => !f.startsWith('.') && f !== 'builtin' && statSync(join(ROOT, f)).isDirectory());
    const merged = gallery.flatMap((id) => load(id).map((n) => ({ ...n, path: n.path.startsWith('Types/') ? n.path : `${id}/${n.path}` })));
    expect(check([...merged, ...builtin()]).diagnostics).toEqual([]);
    expect(Object.keys(JSON.parse(readFileSync(join(ROOT, 'requires.json'), 'utf8')) as Record<string, string[]>)).not.toContain('builtin');
    expect(readFileSync(join(__dirname, '../../../site/src/ontology-downloads.ts'), 'utf8')).toContain("entry.name !== 'builtin'");
  });
});
