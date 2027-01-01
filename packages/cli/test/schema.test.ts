import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-schema-'));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  return dir;
}

async function tg(cwd: string, ...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

// @tg: verifies:: [[tests/shacl-interop#Schema commands]] {since: "2026-10-06", level: unit}
// @lat: [[tests/shacl-interop#Schema commands]]
// @tg: verifies:: [[openspec:shacl-interop#Export schemas as SHACL#Empty schema folder]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Missing schema folder]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Ignore a missing ontology]]
// @tg: verifies:: [[openspec:shacl-interop#Export schemas as SHACL#Export from the CLI]]
it('exports schema notes as SHACL and imports them into another vault with a report', async () => {
  const v = folder({
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}}\n  edges: {worksAt: Company}\n---\n\n## Notes\n',
    'Types/Company.md': '---\nschema: {}\n---\n',
    'Alice.md': '---\ntype: Person\n---\n',
  });
  const r = await tg(v, 'ontology', 'export', 'out/shapes.ttl');
  expect(r.code).toBe(0);
  expect(r.out).toBe('Exported 2 types and 0 edge types from Types/ to out/shapes.ttl as SHACL.\n');
  const ttl = readFileSync(join(v, 'out/shapes.ttl'), 'utf8');
  expect(ttl).toContain(':PersonShape\n    a sh:NodeShape ;');
  expect((await tg(v, 'ontology', 'export', 'again.ttl')).code).toBe(0);
  expect(readFileSync(join(v, 'again.ttl'), 'utf8')).toBe(ttl);

  const empty = folder({ 'Note.md': '# Hi\n' });
  const e = await tg(empty, 'ontology', 'export', 'shapes.ttl');
  expect(e).toEqual({ code: 2, out: '', err: 'No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.\n' });
  expect(existsSync(join(empty, 'shapes.ttl'))).toBe(false);
  const unreadable = await tg(folder({ 'Types/plain.md': '# Notes\n', 'Types/broken.md': '---\nschemas: [unclosed\n---\n' }), 'ontology', 'export', 'shapes.ttl');
  expect(unreadable).toEqual({ code: 2, out: '', err: 'No ontology declared: Types/ has 2 markdown notes, but none of them is a schema note: broken.md has frontmatter that is not valid YAML, plain.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.\n' });
  const bare = await tg(folder({ 'Types/README.txt': 'later\n' }), 'ontology', 'export', 'shapes.ttl', '--json', '--schema-folder', 'Types');
  expect(bare.code).toBe(2);
  expect(bare.out).toBe('');
  expect(bare.err).toContain('No ontology declared: Types/ has no schema notes.');
  // Export has nothing to write without schema notes, so it offers no way to carry on.
  const ignored = await tg(empty, 'ontology', 'export', 'shapes.ttl', '--ignore', 'missing-ontology');
  expect(ignored.code).toBe(2);
  expect(existsSync(join(empty, 'shapes.ttl'))).toBe(false);

  const target = folder({});
  const i = await tg(target, 'ontology', 'import', join(v, 'out/shapes.ttl'), '--layout', 'single', '--into', 'Org');
  expect(i.code).toBe(0);
  expect(i.out).toContain('created Types/Org.md (Company, Person)');
  expect(i.out).toContain('Drop report: everything was imported.');
  expect(readFileSync(join(target, 'Types/Org.md'), 'utf8')).toBe('---\nschemas:\n  Company: {}\n  Person:\n    properties:\n      email: {required: true}\n    edges: {worksAt: Company}\n---\n');

  writeFileSync(join(target, 'bad.ttl'), '@prefix sh: <http://www.w3.org/ns/shacl#> .\n<urn:x:S> sh:targetClass <urn:x:T> ; sh:closed true .\n');
  const d = await tg(target, 'ontology', 'import', 'bad.ttl', '--json');
  expect(d.code).toBe(0);
  expect(JSON.parse(d.out).dropped).toEqual([{ shape: 'T', construct: 'sh:closed' }]);
  expect((await tg(target, 'ontology', 'import', 'missing.ttl')).code).toBe(2);
  expect((await tg(target, 'ontology', 'convert', 'x')).code).toBe(2);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#Schema alias]] {since: "2026-12-11", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#Schema alias]]
// @tg: verifies:: [[openspec:tg-cli#Schema is an alias of ontology#Schema alias]]
it('runs tg schema and its sub-commands as tg ontology', async () => {
  const v = folder({
    'lat.md/notes.md': '---\ntype: Person\n---\n# Notes\n\nAlice.\n\n- worksAt:: [[notes]]\n',
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}}\n  edges: {worksAt: Company}\n---\n',
    'Types/Company.md': '---\nschema: {}\n---\n',
  });
  for (const sub of [[], ['check']]) {
    const viaAlias = await tg(v, 'schema', ...sub, '--json');
    const viaName = await tg(v, 'ontology', ...sub, '--json');
    expect(viaAlias).toEqual(viaName);
  }
  expect(JSON.parse((await tg(v, 'schema', '--json')).out).types.map((t: { type: string }) => t.type)).toEqual(['Company', 'Person']);
  expect((await tg(v, 'schema', 'export', 'a.ttl')).code).toBe(0);
  expect((await tg(v, 'ontology', 'export', 'b.ttl')).code).toBe(0);
  expect(readFileSync(join(v, 'a.ttl'), 'utf8')).toBe(readFileSync(join(v, 'b.ttl'), 'utf8'));
  const usage = await tg(v, 'schema', 'export');
  expect(usage.code).toBe(2);
  expect(usage.err).toMatch(/^missing argument <out\.ttl>: .*\nusage: tg ontology export <out\.ttl>/);
  const help = await tg(v, 'help', 'schema', '--no-color');
  expect(help.out).toMatch(/\nSubcommands:\n {3}ontology +.*\n(?: .*\n)* {3}ontology check +.*\n(?: .*\n)*\nImport and export:\n {3}ontology export +.*\n(?: .*\n)* {3}ontology import +/);
  const aliases = await tg(v, 'help', 'aliases', '--no-color');
  expect(aliases.out).toMatch(/Command aliases:\n(?: .*\n)* {3}schema +tg ontology\n/);
});

// @tg: verifies:: [[tests/owl-export#Export from the CLI as OWL]] {level: unit}
// @lat: [[tests/owl-export#Export from the CLI as OWL]]
// @tg: verifies:: [[openspec:owl-export#Export schemas as OWL#Export from the CLI as OWL]]
// @tg: verifies:: [[openspec:owl-export#Loss report#Losses in the CLI]]
it('exports schema notes as OWL with a loss report', async () => {
  const v = folder({
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}, status: {default: new}}\n  edges: {worksAt: Company}\n---\n',
    'Types/Company.md': '---\nschema: {}\n---\n',
  });
  const r = await tg(v, 'ontology', 'export', 'out/ontology.ttl', '--format', 'owl', '--ontology-iri', 'https://example.org/people');
  expect(r.code).toBe(0);
  expect(r.out).toBe(
    [
      'Exported 2 types and 0 edge types from Types/ to out/ontology.ttl as OWL.',
      '',
      'Loss report (2 things OWL does not express):',
      '  owl-closed-edges Person: Person allows only the edges it declares; OWL keeps this only as the annotation tgs:edgesClosed',
      '  owl-default Person.status: the default of status on Person has no OWL counterpart',
      '',
    ].join('\n'),
  );
  const ttl = readFileSync(join(v, 'out/ontology.ttl'), 'utf8');
  expect(ttl).toContain('<https://example.org/people>\n    a owl:Ontology ;\n    rdfs:label "Types" ;');
  expect(ttl).toContain(':Person\n    a owl:Class ;');
  const j = await tg(v, 'ontology', 'export', 'o.ttl', '--format', 'owl', '--json');
  expect(JSON.parse(j.out).losses.map((l: { code: string }) => l.code)).toEqual(['owl-closed-edges', 'owl-default']);
  expect((await tg(v, 'ontology', 'export', 'x.ttl', '--format', 'owl2')).code).toBe(2);
  // The ontology IRI follows the base IRI, without its trailing # or :.
  expect((await tg(v, 'ontology', 'export', 'b.ttl', '--format', 'owl', '--base', 'https://example.org/people#')).code).toBe(0);
  expect(readFileSync(join(v, 'b.ttl'), 'utf8')).toContain('<https://example.org/people>\n    a owl:Ontology ;');
  // SHACL accepts --ontology-iri and --ontology-version-iri and ignores them.
  // --ontology-version-iri sets owl:versionIRI.
  expect((await tg(v, 'ontology', 'export', 'w.ttl', '--format', 'owl', '--ontology-version-iri', 'https://example.org/people/1.0')).code).toBe(0);
  expect(readFileSync(join(v, 'w.ttl'), 'utf8')).toContain('owl:versionIRI <https://example.org/people/1.0> ;');
  const shacl = await tg(v, 'ontology', 'export', 'x.ttl', '--ontology-iri', 'urn:x', '--ontology-version-iri', 'urn:x:1');
  expect(shacl.code).toBe(0);
  expect(readFileSync(join(v, 'x.ttl'), 'utf8')).not.toContain('urn:x');
});

// @tg: verifies:: [[tests/owl-import#Import from the CLI as OWL]] {level: unit}
// @lat: [[tests/owl-import#Import from the CLI as OWL]]
// @tg: verifies:: [[openspec:owl-import#Import OWL into schema notes#Import from the CLI as OWL]]
// @tg: verifies:: [[openspec:owl-import#Import loss report#Losses in the CLI]]
it('imports an OWL ontology into schema notes with a loss report', async () => {
  const v = folder({
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}}\n  edges: {worksAt: Company}\n---\n\n## Notes\n',
    'Types/Company.md': '---\nschema: {}\n---\n',
  });
  expect((await tg(v, 'ontology', 'export', 'ontology.ttl', '--format', 'owl')).code).toBe(0);
  const target = folder({});
  const i = await tg(target, 'ontology', 'import', join(v, 'ontology.ttl'), '--format', 'owl');
  expect(i.code).toBe(0);
  expect(i.out).toContain('Imported 2 types and 0 edge types from');
  expect(i.out).toContain('created Types/Person.md (Person)');
  expect(i.out).toContain('Loss report: everything was imported.');
  expect(readFileSync(join(target, 'Types/Person.md'), 'utf8')).toBe('---\nschema:\n  properties:\n    email: {required: true}\n  edges: {worksAt: Company}\n---\n\n## Notes\n');
  // An ontology that is not a TGS export: every class is a type, and what TGS cannot say is reported.
  writeFileSync(
    join(target, 'pizza.ttl'),
    '@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix : <urn:tgs:> .\n:Pizza a owl:Class ; owl:disjointWith :Food .\n:Food a owl:Class .\n',
  );
  const p = await tg(target, 'ontology', 'import', 'pizza.ttl', '--format', 'owl', '--layout', 'single');
  expect(p.code).toBe(0);
  expect(p.out).toContain('created Types/Ontology.md (Food, Pizza)');
  expect(p.out).toContain('Loss report (1 thing TGS does not express):\n  owl-unsupported Pizza: owl:disjointWith has no TGS counterpart and is not imported\n');
  const j = await tg(target, 'ontology', 'import', 'pizza.ttl', '--format', 'owl', '--json');
  expect(JSON.parse(j.out).losses).toEqual([{ code: 'owl-unsupported', subject: 'Pizza', message: 'owl:disjointWith has no TGS counterpart and is not imported' }]);
  expect((await tg(target, 'ontology', 'import', 'pizza.ttl', '--format', 'rdfxml')).code).toBe(2);
});

// @tg: verifies:: [[tests/shacl-interop#Import format must match the file]] {level: unit}
// @lat: [[tests/shacl-interop#Import format must match the file]]
// @tg: verifies:: [[openspec:shacl-interop#Import format must match the file#OWL file without the format option]]
// @tg: verifies:: [[openspec:shacl-interop#Import format must match the file#SHACL file read as OWL]]
it('refuses an import in a format that the file does not use', async () => {
  const v = folder({ 'Types/Person.md': '---\nschema:\n  is: Agent\n---\n', 'Types/Agent.md': '---\nschema: {}\n---\n' });
  await tg(v, 'ontology', 'export', 'shapes.ttl');
  await tg(v, 'ontology', 'export', 'ontology.ttl', '--format', 'owl');
  const target = folder({ 'data.ttl': '<urn:x:a> <urn:x:b> <urn:x:c> .\n' });
  for (const f of ['shapes.ttl', 'ontology.ttl']) writeFileSync(join(target, f), readFileSync(join(v, f)));
  const refused = async (...args: string[]) => {
    const r = await tg(target, 'ontology', 'import', ...args);
    expect([r.code, r.out]).toEqual([2, '']);
    return r.err;
  };
  expect(await refused('ontology.ttl')).toBe('ontology.ttl has no SHACL shapes but an OWL ontology; import it with --format owl\n');
  expect(await refused('shapes.ttl', '--format', 'owl')).toBe('shapes.ttl has no OWL ontology but SHACL shapes; import it with --format shacl\n');
  expect(await refused('data.ttl')).toBe('data.ttl has no SHACL shapes; nothing was imported\n');
  expect(existsSync(join(target, 'Types'))).toBe(false);
  writeFileSync(join(target, 'both.ttl'), `${readFileSync(join(v, 'shapes.ttl'), 'utf8')}\n${readFileSync(join(v, 'ontology.ttl'), 'utf8')}`);
  for (const format of ['shacl', 'owl']) expect((await tg(target, 'ontology', 'import', 'both.ttl', '--format', format)).code).toBe(0);
});

// @tg: verifies:: [[tests/shacl-interop#Imports stay in the schema folder]] {level: unit}
// @lat: [[tests/shacl-interop#Imports stay in the schema folder]]
// @tg: verifies:: [[openspec:shacl-interop#Imports never clobber silently#Path outside the schema folder]]
// @tg: verifies:: [[openspec:shacl-interop#Imports never clobber silently#Note name with extension]]
it('writes imported types only to notes in the schema folder', async () => {
  const shape = (name: string) => `@prefix sh: <http://www.w3.org/ns/shacl#> .\n<urn:x:S> a sh:NodeShape ; sh:targetClass <urn:tgs:Org> ; sh:name "${name}" .\n`;
  const root = folder({ 'vault/org.ttl': shape('Org'), 'vault/odd.ttl': shape('../../Org') });
  const vault = join(root, 'vault');
  for (const into of ['../../Org', 'sub/Org', join(root, 'Org'), '..\\Org', '', '.md']) {
    const r = await tg(vault, 'ontology', 'import', 'org.ttl', '--layout', 'single', `--into=${into}`);
    expect([into, r.code, r.out]).toEqual([into, 2, '']);
    expect(r.err).toContain('--into must be the name of a note in Types/');
  }
  const odd = await tg(vault, 'ontology', 'import', 'odd.ttl');
  expect([odd.code, odd.out]).toEqual([2, '']);
  expect(odd.err).toContain('is not a note in Types/; import with --layout single');
  expect([existsSync(join(vault, 'Types')), existsSync(join(root, 'Org.md'))]).toEqual([false, false]);
  expect((await tg(vault, 'ontology', 'import', 'odd.ttl', '--layout', 'single', '--into', 'Odd')).code).toBe(0);
  const named = await tg(vault, 'ontology', 'import', 'org.ttl', '--layout', 'single', '--into', 'Org.md');
  expect(named.out).toContain('created Types/Org.md (Org)');
});

// @tg: verifies:: [[tests/shacl-interop#IRI options are absolute IRIs]] {level: unit}
// @lat: [[tests/shacl-interop#IRI options are absolute IRIs]]
// @tg: verifies:: [[openspec:shacl-interop#IRI options are absolute IRIs#Invalid base IRI]]
it('refuses IRI options that are not absolute IRIs', async () => {
  const v = folder({ 'Types/Person.md': '---\nschema: {}\n---\n' });
  const cases = [
    ...['not an iri', 'urn:a>b', 'people#', ''].flatMap((iri) => [['base', iri, 'shacl'], ['base', iri, 'owl']]),
    ['ontology-iri', 'my ontology', 'owl'],
    ['ontology-version-iri', '1.0', 'owl'],
  ] as const;
  for (const [option, iri, format] of cases) {
    const r = await tg(v, 'ontology', 'export', 'o.ttl', '--format', format, `--${option}=${iri}`);
    expect(r).toEqual({ code: 2, out: '', err: `--${option} must be an absolute IRI such as https://example.org/schema#, not "${iri}"\n` });
  }
  expect(existsSync(join(v, 'o.ttl'))).toBe(false);
  expect((await tg(v, 'ontology', 'export', 'o.ttl', '--ontology-iri', 'my ontology', '--base', 'https://example.org/é#')).code).toBe(0);
  expect((await tg(v, 'ontology', 'import', 'o.ttl', '--base', 'not an iri')).code).toBe(2);
  expect((await tg(v, 'ontology', 'import', 'o.ttl', '--base', 'https://example.org/é#')).code).toBe(0);
});
