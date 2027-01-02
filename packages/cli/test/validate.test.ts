import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-validate-'));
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

interface Json {
  ok: boolean;
  notes: number;
  counts: { error: number; warning: number };
  findings: { code: string; severity: string; path: string; line: number | null; message: string }[];
}
const json = (out: string) => JSON.parse(out) as Json;

const PERSON = '---\nschema:\n  properties: {email: {required: true}}\n  edges: {knows: Person}\n---\n';
const people = () =>
  folder({
    'Types/Person.md': PERSON,
    'Alice.md': '---\ntype: Person\nemail: a@x.org\n---\n\nknows:: [[Bob]]\nowns:: [[Car]]\n',
    'Bob.md': '---\ntype: Person\n---\n',
    '.obsidian/Ignored.md': '---\ntype: Person\n---\n',
  });

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

describe('tg validate', () => {
  // @tg: verifies:: [[tests/tg-validate#Findings reported]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Findings reported]]
  // @tg: verifies:: [[openspec:tg-validate#Validate a vault#Findings reported]]
  it('lists schema findings per note without changing the vault', async () => {
    const v = people();
    const before = new Map(files(v).map((f) => [f, readFileSync(f, 'utf8')]));
    const r = await tg(v, 'validate');
    expect(r.code).toBe(0);
    expect(r.out).toBe(
      [
        "Alice.md:7: warning edge-not-allowed: Edge type 'owns' is not allowed for Person (allowed: knows)",
        "Bob.md: warning missing-property: Missing required property 'email' for type Person",
        '',
        '0 errors and 2 warnings in 3 notes.',
        '',
      ].join('\n'),
    );
    for (const [f, t] of before) expect(readFileSync(f, 'utf8')).toBe(t);
  });

  // @tg: verifies:: [[tests/tg-validate#Clean vault]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Clean vault]]
  // @tg: verifies:: [[openspec:tg-validate#Validate a vault#Clean vault]]
  it('prints a one-line summary for a clean vault', async () => {
    const v = folder({ 'Types/Person.md': PERSON, 'Alice.md': '---\ntype: Person\nemail: a@x.org\n---\n' });
    expect(await tg(v, 'validate')).toEqual({ code: 0, out: 'No findings in 2 notes.\n', err: '' });
  });

  // @tg: verifies:: [[tests/tg-validate#Vault without schemas]] {since: "2026-11-26", level: unit}
  // @lat: [[tests/tg-validate#Vault without schemas]]
  // @tg: verifies:: [[openspec:tg-validate#Missing ontology#Vault without schemas]]
  it('reports a missing-ontology error, then only syntax and embed findings, when there are no schema notes', async () => {
    const v = folder({ 'Alice.md': '---\ntype: Person\n---\nknows:: [[Bob]] {since: }\n\n{{ edge:  }}\n', 'Bob.md': '# Bob\n' });
    const res = await tg(v, 'validate', '--json');
    expect(res.code).toBe(1);
    const r = json(res.out);
    expect(r.ok).toBe(false);
    expect(r.findings.map((f) => [f.code, f.severity, f.path, f.line])).toEqual([
      ['missing-ontology', 'error', 'Types', null],
      ['edge-syntax', 'warning', 'Alice.md', 4],
      ['embed', 'warning', 'Alice.md', 6],
    ]);
    expect(r.findings[0]!.message).toBe('No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.');
    const ignored = await tg(v, 'validate', '--json', '--ignore', 'missing-ontology');
    expect(ignored.code).toBe(0);
    expect(json(ignored.out).findings.map((f) => f.code)).toEqual(['edge-syntax', 'embed']);
  });

  // @tg: verifies:: [[tests/tg-validate#Empty schema folder]] {since: "2026-11-26", level: unit}
  // @lat: [[tests/tg-validate#Empty schema folder]]
  // @tg: verifies:: [[openspec:tg-validate#Missing ontology#Schema folder without schema notes]]
  it('reports missing-ontology for a schema folder without schema notes, also with --schema-only and in text', async () => {
    const v = folder({ 'Types/README.txt': 'later\n', 'Types/sub/Person.md': PERSON, 'Bob.md': '# Bob\n' });
    const text = await tg(v, 'validate');
    expect(text.code).toBe(1);
    expect(text.out).toContain('Types: error missing-ontology: No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.');
    expect(text.out).toContain('1 error and 0 warnings');
    expect((await tg(v, 'validate', '--schema-only')).code).toBe(1);
    const other = json((await tg(folder({ 'Types/Person.md': PERSON }), 'validate', '--json', '--schema-folder', 'Schemas')).out);
    expect(other.findings.map((f) => [f.code, f.path])).toEqual([['missing-ontology', 'Schemas']]);
    // Notes without frontmatter, or whose frontmatter does not parse as a YAML mapping, are no schema notes.
    const unreadable = folder({ 'Types/plain.md': '# Notes\n', 'Types/broken.md': '---\nschemas: [unclosed\n---\n', 'Types/list.md': '---\n- a\n---\n' });
    expect(json((await tg(unreadable, 'validate', '--json')).out).findings[0]).toMatchObject({
      code: 'missing-ontology',
      path: 'Types',
      message: 'No ontology declared: Types/ has 3 markdown notes, but none of them is a schema note: broken.md has frontmatter that is not valid YAML, list.md has frontmatter that is not a YAML mapping, plain.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.',
    });
    expect(json((await tg(folder({ 'Types/plain.md': '# Notes\n', 'Types/Person.md': PERSON }), 'validate', '--json')).out).findings.map((f) => f.code)).not.toContain('missing-ontology');
  });

  // @tg: verifies:: [[tests/tg-validate#Finding codes]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Finding codes]]
  // @tg: verifies:: [[openspec:tg-validate#Finding codes and severities#Code on every finding]]
  // @tg: verifies:: [[openspec:tg-validate#Finding codes and severities#Declaration error]]
  it('gives every finding a code, a severity, a path and a 1-based line', async () => {
    const r = json((await tg(people(), 'validate', '--json')).out);
    expect(r.findings[0]).toEqual({ code: 'edge-not-allowed', severity: 'warning', path: 'Alice.md', line: 7, message: expect.stringContaining('owns') });
    const bad = folder({ 'Types/Thing.md': '---\nschema:\n  edges: 5\n---\n' });
    const d = await tg(bad, 'validate', '--json');
    expect(d.code).toBe(1);
    expect(json(d.out).findings).toEqual([{ code: 'invalid-declaration', severity: 'error', path: 'Types/Thing.md', line: null, message: expect.any(String) }]);
  });

  // @tg: verifies:: [[tests/tg-validate#Exit codes]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Exit codes]]
  // @tg: verifies:: [[openspec:tg-validate#Exit codes and strictness#Warnings pass by default]]
  // @tg: verifies:: [[openspec:tg-validate#Exit codes and strictness#Strict fails on warnings]]
  // @tg: verifies:: [[openspec:tg-validate#Exit codes and strictness#Missing vault]]
  // @tg: verifies:: [[openspec:tg-cli#Output and exit codes#JSON formats in --format]]
  it('passes on warnings, fails on them with --strict and rejects a missing vault', async () => {
    const v = people();
    expect((await tg(v, 'validate')).code).toBe(0);
    expect((await tg(v, 'validate', '--strict')).code).toBe(1);
    const m = await tg(v, 'validate', '--vault', 'nope');
    expect(m.code).toBe(2);
    expect(m.err).toContain('is not a directory');
    expect(await tg(v, 'validate', '--format', 'xml')).toEqual({ code: 2, out: '', err: 'unknown format "xml"; expected text, json[:pretty|compact|minify] or sarif\n' });
    // `--format json:<format>` lays the JSON document out in that format.
    const pretty = await tg(v, 'validate', '--format', 'json:pretty');
    const minified = await tg(v, 'validate', '--format', 'json:minify');
    expect(pretty.out.split('\n').length).toBeGreaterThan(2);
    expect(minified.out).toBe(`${JSON.stringify(JSON.parse(pretty.out))}\n`);
    expect(await tg(v, 'validate', '--format', 'json:pretty', '--json=minify')).toEqual({ code: 2, out: '', err: '--json=minify and --format json:pretty ask for different JSON layouts; give one of them\n' });
    expect((await tg(v, 'validate', '--format', 'json:pretty', '--json')).out).toBe(pretty.out);
  });

  // @tg: verifies:: [[tests/tg-validate#Selecting findings]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Selecting findings]]
  // @tg: verifies:: [[openspec:tg-validate#Selecting findings#Ignore a code]]
  // @tg: verifies:: [[openspec:tg-validate#Selecting findings#Schema-only]]
  it('filters by code and checks only schema notes with --schema-only', async () => {
    const v = people();
    const ignored = json((await tg(v, 'validate', '--json', '--ignore', 'edge-not-allowed')).out);
    expect(ignored.findings.map((f) => f.code)).toEqual(['missing-property']);
    expect(ignored.counts).toEqual({ error: 0, warning: 1 });
    expect(json((await tg(v, 'validate', '--json', '--only', 'edge-not-allowed,too-many-edges')).out).findings.map((f) => f.code)).toEqual(['edge-not-allowed']);
    expect((await tg(v, 'validate', '--strict', '--ignore', 'edge-not-allowed,missing-property')).code).toBe(0);
    // The parser splits at commas and trims each code; an empty part is ignored.
    expect((await tg(v, 'validate', '--strict', '--ignore', ' edge-not-allowed , missing-property,')).code).toBe(0);

    const dup = folder({
      'Types/A.md': '---\nschemas:\n  Person: {}\n---\n',
      'Types/B.md': '---\nschemas:\n  Person: {}\n---\n',
      'Alice.md': 'knows:: [[Bob]] {since: }\n',
    });
    const s = json((await tg(dup, 'validate', '--json', '--schema-only')).out);
    expect(s.findings.map((f) => [f.code, f.path])).toEqual([['duplicate-declaration', 'Types/B.md']]);
  });

  // @lat: [[tests/tg-validate#Broken config]]
  // @tg: verifies:: [[openspec:tg-validate#Broken config#Config that is not JSON]] {level: unit}
  it('reports a broken .tg/config.json of the vault as an error', async () => {
    const clean = { 'Types/Person.md': '---\nschemas:\n  Person: {}\n---\n', 'Alice.md': 'Hi.\n' };
    const bad = await tg(folder({ ...clean, '.tg/config.json': '{bad' }), 'validate');
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/^\.tg\/config\.json: error invalid-config: (?!\.tg)/);
    const key = folder({ ...clean, '.tg/config.json': '{"schemaFolder": "../x", "parser": {"frontmatterEdges": "yes"}}' });
    expect(json((await tg(key, 'validate', '--json')).out).findings).toEqual([{ code: 'invalid-config', severity: 'error', path: '.tg/config.json', line: null, message: '"schemaFolder" must stay inside the project; "parser.frontmatterEdges" must be true or false' }]);
    expect((await tg(key, 'validate', '--ignore', 'invalid-config')).code).toBe(0);
    expect((await tg(folder({ ...clean, '.tg/config.json': '{}' }), 'validate')).code).toBe(0);
  });

  // @lat: [[tests/tg-validate#Only hides a missing ontology]]
  // @tg: verifies:: [[openspec:tg-validate#Missing ontology#--only hides a missing ontology]] {level: unit}
  it('warns when --only hides a missing ontology, unless --ignore names it', async () => {
    const v = people();
    const args = ['validate', '--schema-folder', 'Typos', '--only', 'edge-syntax'];
    const hidden = await tg(v, ...args);
    expect(hidden.code).toBe(0);
    expect(hidden.err).toMatch(/^warning No ontology declared: .* --only hides the missing-ontology finding: report it with --only edge-syntax,missing-ontology, or pass --ignore missing-ontology /);
    expect((await tg(v, ...args, '--ignore', 'missing-ontology')).err).toBe('');
    expect(await tg(v, 'validate', '--schema-folder', 'Typos', '--only', 'missing-ontology')).toMatchObject({ code: 1, err: '' });
    expect((await tg(v, 'validate', '--only', 'edge-syntax')).err).toBe('');
  });

  // @lat: [[tests/tg-validate#Unknown finding code]]
  // @tg: verifies:: [[openspec:tg-validate#Selecting findings#Unknown code]] {level: unit}
  it('refuses a finding code it does not know in --only and --ignore instead of finding nothing', async () => {
    const v = people();
    const only = await tg(v, 'validate', '--json', '--only', 'mising-edge');
    expect(only).toMatchObject({ code: 2, out: '' });
    expect(only.err).toBe('unknown finding code "mising-edge" for --only; did you mean missing-edge?\ntg help diagnostics lists the codes\n');
    const ignore = await tg(v, 'validate', '--ignore', 'missing-property,edge-not-alowed');
    expect(ignore).toMatchObject({ code: 2, out: '' });
    expect(ignore.err).toContain('"edge-not-alowed" for --ignore; did you mean edge-not-allowed?');
  });

  // @tg: verifies:: [[tests/tg-validate#Frontmatter edges flag]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/tg-validate#Frontmatter edges flag]]
  it('checks frontmatter links against edge types only with --frontmatter-edges', async () => {
    const v = folder({
      'Types/Edges.md': '---\nedgeTypes:\n  requirement: {from: [Task], to: [Requirement]}\n---\n',
      'Login.md': '---\ntype: Requirement\n---\n',
      'Bug1.md': '---\ntype: Bug\n---\n',
      'Bad.md': '---\ntype: Task\nrequirement: "[[Bug1]]"\n---\n',
    });
    expect(json((await tg(v, 'validate', '--json')).out).findings).toEqual([]);
    const f = json((await tg(v, 'validate', '--json', '--frontmatter-edges')).out).findings;
    expect(f.map((x) => [x.code, x.path])).toEqual([['wrong-target-type', 'Bad.md']]);
  });

  // @lat: [[tests/tg-validate#Frontmatter edges from the config]]
  // @tg: verifies:: [[openspec:tg-cli#Parser options from the project config#Flag over config over default]]
  it('reads frontmatter links as edges when the config says so, unless --no-frontmatter-edges', async () => {
    const notes = {
      'Types/Edges.md': '---\nedgeTypes:\n  requirement: {from: [Task], to: [Requirement]}\n---\n',
      'Bug1.md': '---\ntype: Bug\n---\n',
      'Bad.md': '---\ntype: Task\nrequirement: "[[Bug1]]"\n---\n',
    };
    const on = folder({ ...notes, '.tg/config.json': '{"parser": {"frontmatterEdges": true}}' });
    const codes = async (v: string, ...a: string[]) => json((await tg(v, 'validate', '--json', ...a)).out).findings.map((x: { code: string }) => x.code);
    expect(await codes(on)).toEqual(['wrong-target-type']);
    expect(await codes(on, '--no-frontmatter-edges')).toEqual([]);
    expect(await codes(on, '--frontmatter-edges=false')).toEqual([]);
    const off = folder({ ...notes, '.tg/config.json': '{"parser": {"frontmatterEdges": false}}' });
    expect(await codes(off)).toEqual([]);
    expect(await codes(off, '--frontmatter-edges')).toEqual(['wrong-target-type']);
    // A broken value is reported and falls back to off.
    expect(await codes(folder({ ...notes, '.tg/config.json': '{"parser": {"frontmatterEdges": "yes"}}' }))).toEqual(['invalid-config']);
  });

  // @tg: verifies:: [[tests/tg-validate#Output formats]] {since: "2026-10-09", level: unit}
  // @lat: [[tests/tg-validate#Output formats]]
  // @tg: verifies:: [[openspec:tg-validate#Output formats#JSON output]]
  // @tg: verifies:: [[openspec:tg-validate#Output formats#SARIF output]]
  it('writes one JSON document or a SARIF 2.1.0 log', async () => {
    const v = people();
    const j = await tg(v, 'validate', '--json');
    expect(json(j.out)).toMatchObject({ ok: true, notes: 3, counts: { error: 0, warning: 2 } });
    expect(json((await tg(v, 'validate', '--format', 'json', '--strict')).out).ok).toBe(false);

    const root = folder({});
    const s = await tg(root, 'validate', '--format', 'sarif', '--vault', v);
    const log = JSON.parse(s.out) as { version: string; runs: { tool: { driver: { rules: { id: string }[] } }; results: Record<string, unknown>[] }[] };
    expect(log.version).toBe('2.1.0');
    expect(log.runs[0]!.tool.driver.rules.map((r) => r.id)).toEqual(['edge-not-allowed', 'missing-property']);
    const first = log.runs[0]!.results[0] as { ruleId: string; level: string; locations: { physicalLocation: { artifactLocation: { uri: string }; region: { startLine: number } } }[] };
    expect(first.ruleId).toBe('edge-not-allowed');
    expect(first.level).toBe('warning');
    expect(first.locations[0]!.physicalLocation.artifactLocation.uri).toMatch(/\/Alice\.md$/);
    expect(first.locations[0]!.physicalLocation.region.startLine).toBe(7);
  });
});

describe('inverse edges', () => {
  // @tg: verifies:: [[tests/inverse-edges#tg validate checks inverse edges]] {level: integration}
  // @lat: [[tests/inverse-edges#tg validate checks inverse edges]]
  it('reports lone ends and mismatches as warnings and a conflicting inverse as an error', async () => {
    const dir = folder({
      'Types/Edges.md': '---\ntgs: "0.7"\nedgeTypes:\n  worksAt: {inverseEdge: hasEmployee}\n  employs: {inverseEdge: hasEmployee}\n---\n',
      'Ada.md': '- worksAt:: [[Acme]] {role: engineer}\n',
      'Acme.md': '- hasEmployee:: [[Ada]] {role: manager}\n',
      'Bob.md': '- worksAt:: [[Acme]]\n',
    });
    const r = await tg(dir, 'validate', '--json');
    expect(r.code).toBe(1);
    expect(json(r.out).findings.map((f) => [f.code, f.severity, f.path])).toEqual([
      ['inverse-mismatch', 'warning', 'Acme.md'],
      ['missing-inverse', 'warning', 'Bob.md'],
      ['inverse-conflict', 'error', 'Types/Edges.md'],
    ]);
    const sarif = JSON.parse((await tg(dir, 'validate', '--format', 'sarif')).out) as { runs: { tool: { driver: { rules: { id: string; shortDescription: { text: string } }[] } } }[] };
    const rules = Object.fromEntries(sarif.runs[0]!.tool.driver.rules.map((x) => [x.id, x.shortDescription.text]));
    expect(rules['missing-inverse']).toBe('An inverse or symmetric edge is written at one end only');
    expect(rules['inverse-conflict']).toContain('claimed by two edge types');
  });
});

// @tg: verifies:: [[tests/inverse-edges#Edge type and inverse names]] {level: integration}
// @lat: [[tests/inverse-edges#Edge type and inverse names]]
it('reports edge type and inverse names no edge line can carry as invalid-name warnings', async () => {
  const dir = folder({
    'Types/Edges.md': '---\nedgeTypes:\n  "schema:worksFor": {}\n  works_at: {inverseEdge: has.employee}\n  knows: {inverseEdge: known-by}\n---\n',
    'Ada.md': '- knows:: [[Bob]]\n',
    'Bob.md': '- known-by:: [[Ada]]\n',
  });
  const r = await tg(dir, 'validate', '--json');
  expect(r.code).toBe(0);
  expect(json(r.out).findings.map((f) => [f.code, f.severity, f.path])).toEqual([
    ['invalid-name', 'warning', 'Types/Edges.md'],
    ['invalid-name', 'warning', 'Types/Edges.md'],
  ]);
  expect((await tg(dir, 'validate', '--strict')).code).toBe(1);
});

// @tg: verifies:: [[tests/tg-validate#Invalid frontmatter]] {level: unit}
// @lat: [[tests/tg-validate#Invalid frontmatter]]
// @tg: verifies:: [[openspec:tg-validate#Finding codes and severities#Invalid frontmatter]]
it('reports invalid YAML once per note, for Markdown and AsciiDoc alike', async () => {
  const dir = folder({
    'Broken.md': '---\ntype: [unclosed\n---\nbody\n',
    'List.md': '---\n- a\n- b\n---\n',
    'Fine.md': '---\ntype: Person\n---\n',
    'ch.adoc': '////\nCopyright 2024 Someone\n////\n= T\n',
  });
  const r = await tg(dir, 'validate', '--json', '--ignore', 'missing-ontology');
  expect(r.code).toBe(0);
  const found = json(r.out).findings.filter((f) => f.code === 'frontmatter-yaml');
  expect(found.map((f) => [f.path, f.severity])).toEqual([
    ['Broken.md', 'warning'],
    ['ch.adoc', 'warning'],
    ['List.md', 'warning'],
  ]);
  expect(found[0]!.message).toMatch(/^Frontmatter is not valid YAML: .+; the note is read without properties\.$/);
  expect(found[2]!.message).toBe('Frontmatter is not a YAML mapping; the note is read without properties.');
  expect(found[1]!.message).toContain('leading //// block');
});
