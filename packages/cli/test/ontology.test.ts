import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { run, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { getRules } from '../src/commands/openspec-config.mjs';

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-onto-'));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

async function tg(cwd: string, args: string[]) {
  let out = '';
  const io: Io = { cwd, out: (t) => (out += t), err: (t) => (out += t), env: {}, interactive: false, stdin: () => '' };
  const code = await run(args, io);
  return { code, out };
}

/** Like `tg`, with stdout and stderr apart. */
async function tgSplit(cwd: string, args: string[]) {
  let out = '';
  let err = '';
  const io: Io = { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false, stdin: () => '' };
  const code = await run(args, io);
  return { code, out, err };
}

const NO_ONTOLOGY = 'No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.';

const rows = (out: string) => (JSON.parse(out) as { rows: unknown[][] }).rows;

const doc = (type: string, title: string, body: string) => `---\ntype: ${type}\n---\n# ${title}\n\nIndex of ${title.toLowerCase()}.\n\n${body}`;
const DOCS = {
  'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[decisions]] — decisions\n- [[constraints]] — constraints\n- [[glossary]] — terms\n',
  'lat.md/constraints.md': doc('Constraint', 'Constraints', '## GDPR\n\nPersonal data stays in the EU.\n'),
  'lat.md/glossary.md': doc('Concept', 'Glossary', '## Session\n\nA signed-in period of use.\n'),
};
const ONTOLOGY = {
  'Types/code-types.md': `---
schemas:
  Decision:
    properties:
      status: {values: [proposed, accepted]}
  Constraint: {}
  Concept: {}
edgeTypes:
  motivated_by:
    from: Decision
    to: [Constraint, Concept, Decision]
    properties:
      since: text
      weight: {values: [primary, secondary]}
  supersedes:
    from: Decision
    to: Decision
---
# Code types

The ontology.
`,
};

/** Docs with a Decision section holding `body`, without an ontology. */
function bareDecisions(body: string): Record<string, string> {
  return { ...DOCS, 'lat.md/decisions.md': doc('Decision', 'Decisions', `## Regional storage\n\nWe store data in Frankfurt.\n\n${body}`) };
}

/** The same docs with the ontology in `Types/`, which `tg cypher` needs. */
function decisions(body: string): Record<string, string> {
  return { ...ONTOLOGY, ...bareDecisions(body) };
}

// @tg: verifies:: [[tests/tg-ontology#Typed edges in docs#Decision motivated by a constraint]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Typed edges in docs#Decision motivated by a constraint]]
// @tg: verifies:: [[openspec:tg-cli#Typed edges in docs#Decision motivated by a constraint]]
it('turns a typed edge line in a doc into a named edge with properties, replacing the plain reference', async () => {
  const dir = project(decisions('- motivated_by:: [[constraints#GDPR]] {since: 2}\n'));
  expect((await tg(dir, ['check'])).out).toContain('All checks passed');
  const typed = await tg(dir, ['cypher', '--json', 'MATCH (d)-[r:motivated_by]->(c) RETURN d.title, c.title, r.since']);
  expect(rows(typed.out)).toEqual([['Regional storage', 'GDPR', 2]]);
  const plain = await tg(dir, ['cypher', '--json', "MATCH (d {title: 'Regional storage'})-[r:references]->(c {title: 'GDPR'}) RETURN count(r)"]);
  expect(rows(plain.out)).toEqual([[0]]);
});

// @tg: verifies:: [[tests/tg-ontology#Typed edges in docs#Negative edge to a requirement]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Typed edges in docs#Negative edge to a requirement]]
// @tg: verifies:: [[openspec:tg-cli#Typed edges in docs#Negative edge to a requirement]]
it('makes a negative typed edge to an OpenSpec requirement', async () => {
  const dir = project({
    ...decisions('- -contradicts:: [[openspec:auth#Token expiry]] {ticket: "PLAT-481"}\n'),
    'openspec/specs/auth/spec.md': '# auth\n\n## Requirements\n\n### Requirement: Token expiry\nTokens SHALL expire.\n\n#### Scenario: Old token\n- **WHEN** a token is old\n- **THEN** it is rejected\n',
  });
  const r = await tg(dir, ['cypher', '--json', 'MATCH (d)-[r:contradicts]->(q:Requirement) RETURN d.title, q.name, r.sign, r.ticket']);
  expect(rows(r.out)).toEqual([['Regional storage', 'Token expiry', -1, 'PLAT-481']]);
});

// @tg: verifies:: [[tests/tg-ontology#Typed edges in docs#Code fence ignored]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Typed edges in docs#Code fence ignored]]
// @tg: verifies:: [[openspec:tg-cli#Typed edges in docs#Code fence ignored]]
it('ignores typed edge lines inside code fences', async () => {
  const dir = project(decisions('```markdown\n- motivated_by:: [[constraints#GDPR]]\n```\n'));
  const r = await tg(dir, ['cypher', '--json', 'MATCH ()-[r:motivated_by]->() RETURN count(r)']);
  expect(rows(r.out)).toEqual([[0]]);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#Code ontology listed]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#Code ontology listed]]
// @tg: verifies:: [[openspec:tg-cli#Ontology listing#Code ontology listed]]
it('lists the ontology tg init installs', async () => {
  const dir = project({});
  await tg(dir, ['init', '--agent', 'claude']);
  const r = await tg(dir, ['ontology', '--json']);
  const o = JSON.parse(r.out) as { types: { type: string; properties: { name: string }[] }[]; edgeTypes: { type: string; from: string[]; to: string[] }[] };
  expect(o.types).toHaveLength(6);
  expect(o.types.find((t) => t.type === 'Decision')!.properties.map((p) => p.name)).toContain('status');
  // Ten from the code ontology, three (contradicts, derived_from, cites) from the shared core.
  expect(o.edgeTypes).toHaveLength(13);
  expect(o.edgeTypes.find((e) => e.type === 'contradicts')).toMatchObject({ from: null, to: null });
  expect(o.edgeTypes.find((e) => e.type === 'motivated_by')).toMatchObject({ from: ['Decision'], to: ['Constraint', 'Concept', 'Decision'] });
  const text = await tg(dir, ['ontology']);
  expect(text.out).toContain('motivated_by: Decision → Constraint|Concept|Decision');
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#Schema files listed]] {since: "2026-12-10", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#Schema files listed]]
// @tg: verifies:: [[openspec:tg-cli#Ontology listing#Schema files listed]]
it('lists each schema file with the types and edge types it declares', async () => {
  const dir = project({ ...ONTOLOGY, 'Types/extra.md': '---\nschemas:\n  Risk: {}\n---\n# Extra\n\nOne more type.\n', 'Types/links.md': '---\nedgeTypes:\n  cites: {}\n---\n# Links\n\nOne more edge type.\n' });
  const text = await tg(dir, ['ontology']);
  expect(text.out).toContain('Ontology from Types/: 3 schema files, 4 types, 3 edge types\n\nSchema files\n');
  expect(text.out).toContain('  Types/code-types.md (3 types, 2 edge types)\n  Types/extra.md (1 type, 0 edge types)\n  Types/links.md (0 types, 1 edge type)\n\nTypes\n');
  const o = JSON.parse((await tg(dir, ['ontology', '--json'])).out) as { files: unknown[] };
  expect(o.files).toEqual([
    { relativePath: 'Types/code-types.md', types: ['Decision', 'Constraint', 'Concept'], edgeTypes: ['motivated_by', 'supersedes'] },
    { relativePath: 'Types/extra.md', types: ['Risk'], edgeTypes: [] },
    { relativePath: 'Types/links.md', types: [], edgeTypes: ['cites'] },
  ]);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology schema files#Schema files printed]] {since: "2026-12-10", level: unit}
// @lat: [[tests/tg-ontology#Ontology schema files#Schema files printed]]
// @tg: verifies:: [[openspec:tg-cli#Ontology schema files#Schema files printed]]
// @tg: verifies:: [[openspec:tg-cli#Ontology schema files#No schema notes]]
it('prints only the schema files with tg ontology files', async () => {
  const dir = project({ ...ONTOLOGY, 'Types/extra.md': '---\nschemas:\n  Risk: {}\n---\n# Extra\n\nOne more type.\n', 'Types/links.md': '---\nedgeTypes:\n  cites: {}\n---\n# Links\n\nOne more edge type.\n' });
  const text = await tg(dir, ['ontology', 'files']);
  expect(text.code).toBe(0);
  expect(text.out).toBe('Types/code-types.md (3 types, 2 edge types)\nTypes/extra.md (1 type, 0 edge types)\nTypes/links.md (0 types, 1 edge type)\n');
  const none = await tg(project({}), ['ontology', 'files']);
  expect(none.code).toBe(0);
  expect(none.out).toContain('No schema notes in Types/');
});

// @tg: verifies:: [[tests/tg-ontology#Ontology schema files#Plain paths for scripts]] {since: "2026-12-10", level: unit}
// @lat: [[tests/tg-ontology#Ontology schema files#Plain paths for scripts]]
// @tg: verifies:: [[openspec:tg-cli#Ontology schema files#Plain schema file paths]]
// @tg: verifies:: [[openspec:tg-cli#Plain output#Plain output is never colored]]
it('prints bare paths with --plain, never colored', async () => {
  const dir = project({ ...ONTOLOGY, 'Types/links.md': '---\nedgeTypes:\n  cites: {}\n---\n# Links\n\nOne more edge type.\n' });
  // styleText checks the process environment as well as Ctx.color, so color is forced in both.
  vi.stubEnv('FORCE_COLOR', '3');
  vi.stubEnv('NO_COLOR', undefined);
  onTestFinished(() => void vi.unstubAllEnvs());
  let out = '';
  const io: Io = { cwd: dir, out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '3' }, isTTY: true, interactive: false, stdin: () => '' };
  // Colored without --plain, so the check below shows --plain turns the color off.
  expect(await run(['ontology', 'files', '--theme', 'bright'], io)).toBe(0);
  expect(out).toContain('\x1b[');
  out = '';
  expect(await run(['ontology', 'files', '--theme', 'bright', '--plain'], io)).toBe(0);
  expect(out).toBe('Types/code-types.md\nTypes/links.md\n');
  expect((await tg(project({}), ['ontology', 'files', '--plain'])).out).toBe('');
  const both = await tg(dir, ['ontology', 'files', '--plain', '--json']);
  expect(both.code).toBe(2);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology schema files#Schema files as JSON]] {since: "2026-12-10", level: unit}
// @lat: [[tests/tg-ontology#Ontology schema files#Schema files as JSON]]
// @tg: verifies:: [[openspec:tg-cli#Ontology schema files#Schema files as JSON]]
it('prints the schema files as a pretty JSON array with --json', async () => {
  const dir = project({ ...ONTOLOGY, 'Types/links.md': '---\nedgeTypes:\n  cites: {}\n---\n# Links\n\nOne more edge type.\n' });
  const r = await tg(dir, ['ontology', 'files', '--json']);
  const files = [
    { relativePath: 'Types/code-types.md', types: ['Decision', 'Constraint', 'Concept'], edgeTypes: ['motivated_by', 'supersedes'] },
    { relativePath: 'Types/links.md', types: [], edgeTypes: ['cites'] },
  ];
  expect(r.out).toBe(`${JSON.stringify(files, null, 2)}\n`);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology names#Type and edge type names]] {since: "2026-12-10", level: unit}
// @lat: [[tests/tg-ontology#Ontology names#Type and edge type names]]
// @tg: verifies:: [[openspec:tg-cli#Ontology type and edge type names#Edge type names listed]]
// @tg: verifies:: [[openspec:tg-cli#Ontology type and edge type names#Names as JSON]]
it('lists type and edge type names, under edgeTypes and its alias, plain and as JSON', async () => {
  const dir = project(ONTOLOGY);
  for (const extra of [[], ['--plain']]) {
    const r = await tg(dir, ['ontology', 'types', ...extra]);
    expect(r.code).toBe(0);
    expect(r.out).toBe('Decision\nConstraint\nConcept\n');
  }
  for (const alias of ['edgeTypes', 'edgetypes']) {
    for (const extra of [[], ['--plain']]) {
      const r = await tg(dir, ['ontology', alias, ...extra]);
      expect(r.code).toBe(0);
      expect(r.out).toBe('motivated_by\nsupersedes\n');
    }
  }
  const full = JSON.parse((await tg(dir, ['ontology', '--json'])).out) as { types: unknown; edgeTypes: unknown };
  expect(JSON.parse((await tg(dir, ['ontology', 'types', '--json'])).out)).toEqual(full.types);
  const edges = await tg(dir, ['ontology', 'edgetypes', '--json']);
  expect(edges.out).toBe(`${JSON.stringify(full.edgeTypes, null, 2)}\n`);
  expect((await tg(dir, ['ontology', 'types', '--plain', '--json'])).code).toBe(2);
  expect((await tg(project({}), ['ontology', 'edgeTypes', '--plain'])).out).toBe('');
  expect((await tg(project({}), ['ontology', 'edgeTypes'])).out).toContain('No edge types declared');
  // An alias is listed in its command's own help, not as a sub-command of its own.
  const help = await tg(dir, ['ontology', '--help']);
  expect(help.out).toContain('ontology edgeTypes ');
  expect(help.out).toContain('ontology types ');
  expect(help.out).not.toMatch(/ontology edgetypes\b/);
  expect((await tg(dir, ['ontology', 'edgetypes', '--help'])).out).toContain('Aliases: tg ontology edgetypes\n');
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#No ontology]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#No ontology]]
// @tg: verifies:: [[openspec:tg-cli#Ontology listing#No ontology]]
it('fails when no ontology is declared', async () => {
  expect(await tgSplit(project(DOCS), ['ontology'])).toEqual({ code: 2, out: '', err: `${NO_ONTOLOGY}\n` });
  expect(await tgSplit(project(DOCS), ['ontology', '--json'])).toEqual({ code: 2, out: '', err: `${NO_ONTOLOGY}\n` });
  // A note whose frontmatter does not parse is no schema note, and neither is one without frontmatter.
  const unreadable = project({ ...DOCS, 'Types/broken.md': '---\nschemas: [unclosed\n---\n', 'Types/plain.md': '# Notes\n' });
  const named = await tgSplit(unreadable, ['ontology']);
  expect(named.code).toBe(2);
  expect(named.err).toBe('No ontology declared: Types/ has 2 markdown notes, but none of them is a schema note: broken.md has frontmatter that is not valid YAML, plain.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.\n');
  expect(JSON.parse((await tgSplit(unreadable, ['ontology', 'check', '--json'])).out).findings[0].message).toBe(named.err.trimEnd());
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#Listing without an ontology on purpose]] {since: "2026-12-09", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#Listing without an ontology on purpose]]
// @tg: verifies:: [[openspec:tg-cli#Ontology listing#Listing without an ontology on purpose]]
it('lists an empty ontology with --ignore missing-ontology', async () => {
  expect(await tgSplit(project(DOCS), ['ontology', '--ignore', 'missing-ontology'])).toEqual({ code: 0, out: 'No types or edge types declared in Types/.\n', err: '' });
  const json = await tgSplit(project(DOCS), ['ontology', '--json', '--ignore', 'missing-ontology']);
  expect(json.code).toBe(0);
  expect(JSON.parse(json.out).types).toEqual([]);
  // Schema notes that declare nothing are an ontology, if an empty one.
  expect(await tgSplit(project({ ...DOCS, 'Types/empty.md': '---\nschemas: {}\n---\n' }), ['ontology'])).toEqual({ code: 0, out: 'No types or edge types declared in Types/.\n', err: '' });
  expect((await tgSplit(project(DOCS), ['ontology', '--ignore', 'unknown-edge'])).code).toBe(2);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Unknown edge name]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Unknown edge name]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Unknown edge name]]
it('reports an undeclared edge name with the closest declared one', async () => {
  const dir = project({ ...ONTOLOGY, ...decisions('- motivatedBy:: [[constraints#GDPR]]\n') });
  const r = await tg(dir, ['ontology', 'check']);
  expect(r.code).toBe(1);
  expect(r.out).toContain("lat.md/decisions.md:12: edge type 'motivatedBy' is not in the ontology; did you mean 'motivated_by'?");
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Wrong endpoint type]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Wrong endpoint type]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Wrong endpoint type]]
it('reports an edge whose source type the edge type does not allow, and undeclared or out-of-range properties', async () => {
  const dir = project({
    ...ONTOLOGY,
    ...decisions('- motivated_by:: [[constraints#GDPR]] {weight: decisive, owner: "ops"}\n'),
    'lat.md/glossary.md': doc('Concept', 'Glossary', '## Session\n\nA signed-in period of use.\n\n- supersedes:: [[decisions#Regional storage]]\n'),
  });
  const r = await tg(dir, ['ontology', 'check', '--json']);
  const messages = (JSON.parse(r.out) as { findings: { kind: string; message: string }[] }).findings.map((f) => `${f.kind}: ${f.message}`);
  expect(messages).toContain("wrong-source: 'supersedes' starts at Decision, not Concept");
  expect(messages).toContain("value-not-allowed: 'motivated_by' property 'weight' is decisive; allowed: primary, secondary");
  expect(messages).toContain("undeclared-property: 'motivated_by' declares no property 'owner' (declared: since, weight)");
  expect(r.code).toBe(1);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Clean ontology use]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Clean ontology use]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Clean ontology use]]
it('passes when every typed edge fits, ignoring references and @lat links', async () => {
  const AT = '@';
  const dir = project({
    ...ONTOLOGY,
    ...decisions('- motivated_by:: [[constraints#GDPR]] {since: "2.3", weight: primary}\n\nSee also [[glossary#Session]].\n'),
    'src/store.ts': `// ${AT}lat: [[decisions#Regional storage]]\nexport function store() {}\n`,
  });
  const r = await tg(dir, ['ontology', 'check']);
  expect(r.out).toContain('All typed edges agree with the ontology');
  expect(r.code).toBe(0);
  const bare = await tg(project(bareDecisions('- madeUp:: [[constraints#GDPR]]\n')), ['ontology', 'check', '--ignore', 'missing-ontology']);
  expect(bare).toEqual({ code: 0, out: 'No types or edge types declared in Types/; nothing to check.\n' });
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Check without an ontology]] {since: "2026-12-09", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Check without an ontology]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Check without an ontology]]
it('reports a missing ontology as the first finding of the check', async () => {
  const dir = project(bareDecisions('- madeUp:: [[constraints#GDPR]]\n'));
  const text = await tgSplit(dir, ['ontology', 'check']);
  expect(text).toEqual({ code: 1, out: `- Types: ${NO_ONTOLOGY}\n\n1 finding.\n`, err: '' });
  const json = await tgSplit(dir, ['ontology', 'check', '--json']);
  expect(json.code).toBe(1);
  expect(JSON.parse(json.out).findings).toEqual([{ kind: 'missing-ontology', file: 'Types', line: null, edge: '', message: NO_ONTOLOGY }]);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Selecting findings by code]] {since: "2026-12-09", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Selecting findings by code]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Selecting findings by code]]
it('selects check findings with --only and --ignore', async () => {
  const dir = project({ ...ONTOLOGY, ...DOCS, 'lat.md/decisions.md': doc('Decison', 'Decisions', '## Regional storage\n\nWe store data in Frankfurt.\n\n- motivatedBy:: [[constraints#GDPR]]\n') });
  const kinds = async (...flags: string[]) => JSON.parse((await tgSplit(dir, ['ontology', 'check', '--json', ...flags])).out).findings.map((f: { kind: string }) => f.kind);
  expect(await kinds()).toEqual(['unknown-type', 'unknown-edge']);
  expect(await kinds('--only', 'unknown-edge')).toEqual(['unknown-edge']);
  expect(await kinds('--ignore', 'unknown-edge')).toEqual(['unknown-type']);
  expect(await kinds('--only', 'unknown-edge,unknown-type', '--ignore', 'unknown-type')).toEqual(['unknown-edge']);
  expect((await tgSplit(dir, ['ontology', 'check', '--ignore', 'unknown-edge,unknown-type'])).code).toBe(0);
});

// @lat: [[tests/tg-ontology#Ontology check#Unknown finding code]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Unknown finding code]] {level: unit}
it('refuses a finding code it does not know in --only and --ignore, and suggests similar ones', async () => {
  const dir = project({ ...ONTOLOGY, ...DOCS });
  expect(await tgSplit(dir, ['ontology', 'check', '--only', 'unknown_edge', '--ignore', 'role-empty,zzzzqqq'])).toEqual({
    code: 2,
    out: '',
    err: 'unknown finding code "unknown_edge" for --only; did you mean unknown-edge?\nunknown finding code "zzzzqqq" for --ignore\ntg help diagnostics lists the codes\n',
  });
  // A code of tg validate that this check never reports.
  expect((await tgSplit(dir, ['ontology', 'check', '--ignore', 'edge-syntax'])).code).toBe(2);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology check#Only hides a missing ontology]] {since: "2026-12-09", level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Only hides a missing ontology]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#--only hides a missing ontology]]
it('warns when --only hides a missing ontology, unless --ignore names it', async () => {
  const dir = project(bareDecisions('- madeUp:: [[constraints#GDPR]]\n'));
  const hidden = await tgSplit(dir, ['ontology', 'check', '--only', 'unknown-edge']);
  expect(hidden.code).toBe(0);
  expect(hidden.out).toBe('No types or edge types declared in Types/; nothing to check.\n');
  expect(hidden.err).toBe(`warning ${NO_ONTOLOGY} --only hides the missing-ontology finding: report it with --only unknown-edge,missing-ontology, or pass --ignore missing-ontology to skip it without this warning.\n`);
  expect(await tgSplit(dir, ['ontology', 'check', '--only', 'unknown-edge', '--ignore', 'missing-ontology'])).toEqual({ code: 0, out: 'No types or edge types declared in Types/; nothing to check.\n', err: '' });
  const reported = await tgSplit(dir, ['ontology', 'check', '--only', 'unknown-edge,missing-ontology', '--json']);
  expect(reported.code).toBe(1);
  expect(reported.err).toBe('');
});

// @tg: verifies:: [[tests/tg-ontology#Missing ontology#Cypher without an ontology]] {since: "2026-11-26", level: unit}
// @lat: [[tests/tg-ontology#Missing ontology#Cypher without an ontology]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Missing schema folder]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Schema folder without schema notes]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Markdown notes that are no schema notes]]
// @tg: verifies:: [[openspec:tg-cli#Schema folder required#Ignore a missing ontology]]
it('refuses to run cypher when the schema folder gives no schema notes', async () => {
  const message = 'No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.\n';
  expect(await tg(project(DOCS), ['cypher', '--json', 'MATCH (s:Section) RETURN count(s)'])).toEqual({ code: 2, out: message });
  expect(await tg(project({ ...DOCS, 'Types/README.txt': 'later\n' }), ['cypher', 'MATCH (s) RETURN count(s)'])).toEqual({ code: 2, out: message });
  // Markdown notes that are no schema notes get a message of their own, naming each and why.
  const unreadable = 'No ontology declared: Types/ has 2 markdown notes, but none of them is a schema note: broken.md has frontmatter that is not valid YAML, plain.md has no frontmatter. A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.\n';
  expect(await tg(project({ ...DOCS, 'Types/plain.md': '# Notes\n', 'Types/broken.md': '---\nschemas: [unclosed\n---\n' }), ['cypher', 'MATCH (s) RETURN count(s)'])).toEqual({ code: 2, out: unreadable });
  const ignored = await tg(project(DOCS), ['cypher', '--json', '--ignore', 'missing-ontology', 'MATCH (s:Section) RETURN count(s)']);
  expect(ignored.code).toBe(0);
  const configured = { ...DOCS, '.tg/config.json': '{"schemaFolder": "Ontology"}', 'Ontology/code-types.md': ONTOLOGY['Types/code-types.md'] };
  expect((await tg(project(configured), ['cypher', '--json', 'MATCH (s:Section) RETURN count(s)'])).code).toBe(0);
  const elsewhere = await tg(project({ ...DOCS, '.tg/config.json': '{"schemaFolder": "Ontology"}', ...ONTOLOGY }), ['cypher', 'MATCH (s) RETURN count(s)']);
  expect(elsewhere).toEqual({ code: 2, out: message.replaceAll('Types/', 'Ontology/') });
});

// @tg: verifies:: [[tests/tg-ontology#Ontology-aware guidance#Instructions teach the ontology]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology-aware guidance#Instructions teach the ontology]]
// @tg: verifies:: [[openspec:tg-agent-integration#Ontology-aware guidance#Instructions teach the ontology]]
it('teaches the ontology in the generated instructions and skills', async () => {
  const dir = project({});
  const claude = (await tg(dir, ['gen', 'claude.md'])).out;
  expect(claude).toContain('tg ontology');
  expect(claude).toMatch(/- motivated_by:: \[\[constraints#Session limit\]\] \{[^}]+\}/);
  expect(claude).toContain('- [ ] Run `tg ontology check`');
  for (const skill of ['skill.md', 'graph-skill.md', 'trace-skill.md', 'impact-skill.md', 'audit-skill.md']) expect((await tg(dir, ['gen', skill])).out).toContain('tg ontology');
  for (const patch of ['openspec-propose.md', 'openspec-apply.md', 'openspec-archive.md', 'openspec-explore.md']) expect((await tg(dir, ['gen', patch])).out).toContain('tg ontology');
});

// @tg: verifies:: [[tests/tg-ontology#Ontology-aware guidance#OpenSpec rules teach typed records]] {since: "2026-10-14", level: unit}
// @lat: [[tests/tg-ontology#Ontology-aware guidance#OpenSpec rules teach typed records]]
// @tg: verifies:: [[openspec:tg-agent-integration#Ontology-aware guidance#OpenSpec rules teach typed records]]
it('asks OpenSpec for Decision sections with motivated_by edges and an ontology check', () => {
  const rules = getRules([]);
  expect(rules.design!.join(' ')).toContain('`Decision` section');
  expect(rules.design!.join(' ')).toContain('motivated_by');
  expect(rules.tasks!.join(' ')).toContain('tg ontology check');
});

const PARTS = {
  'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[parts]] — parts\n',
  'Types/parts.md': '---\ntgs: "0.7"\nedgeTypes:\n  has_part:\n    from: Concept\n    to: Concept\n    inverseEdge: part_of\n    properties:\n      count: number\n  related_to:\n    inverseEdge: related_to\nschemas:\n  Concept: {}\n---\n',
};
const parts = (body: string) => ({ ...PARTS, 'lat.md/parts.md': `---\ntype: Concept\n---\n# Parts\n\nThings and their parts.\n\n## Car\n\nA car.\n\n- has_part:: [[parts#Wheel]] {count: 4}\n\n## Wheel\n\nA wheel.\n\n${body}` });

// @tg: verifies:: [[tests/inverse-edges#Ontology check knows inverse names]] {level: unit}
// @lat: [[tests/inverse-edges#Ontology check knows inverse names]]
it('accepts an inverse name in tg ontology check and reports ends that disagree', async () => {
  const ok = await tg(project(parts('- part_of:: [[parts#Car]] {count: 4}\n')), ['ontology', 'check']);
  expect(ok.out).toContain('All typed edges agree with the ontology');
  const bad = await tg(project(parts('- part_of:: [[parts#Car]] {count: 3}\n')), ['ontology', 'check', '--json']);
  const findings = (JSON.parse(bad.out) as { findings: { kind: string; file: string }[] }).findings;
  expect(findings.map((f) => [f.kind, f.file])).toEqual([['inverse-mismatch', 'lat.md/parts.md']]);
  const listed = await tg(project(parts('')), ['ontology']);
  expect(listed.out).toContain('inverse: part_of (Concept → Concept)');
  expect(listed.out).toContain('symmetric: holds in both directions');
  const json = JSON.parse((await tg(project(parts('')), ['ontology', '--json'])).out) as { edgeTypes: { type: string; inverseEdge: unknown }[] };
  expect(json.edgeTypes.find((e) => e.type === 'has_part')?.inverseEdge).toMatchObject({ name: 'part_of' });
  expect(json.edgeTypes.find((e) => e.type === 'related_to')?.inverseEdge).toMatchObject({ name: 'related_to' });
});

// @tg: verifies:: [[tests/inverse-edges#Queries match either name]] {level: integration}
// @lat: [[tests/inverse-edges#Queries match either name]]
it('matches an inverse name in tg cypher', async () => {
  const dir = project(parts(''));
  const r = await tg(dir, ['cypher', '--json', 'MATCH (w)-[:part_of]->(c) RETURN w.title, c.title']);
  expect(rows(r.out)).toEqual([['Wheel', 'Car']]);
});// @tg: verifies:: [[tests/tg-ontology#Ontology check#Unknown type]] {level: unit}
// @lat: [[tests/tg-ontology#Ontology check#Unknown type]]
// @tg: verifies:: [[openspec:tg-cli#Ontology check#Unknown type]]
it('reports a doc typed with an undeclared type and an endpoint that names one', async () => {
  const types = ONTOLOGY['Types/code-types.md'].replace('to: [Constraint, Concept, Decision]', 'to: [Constraint, Concept, Decison]');
  const dir = project({ ...DOCS, 'Types/code-types.md': types, 'lat.md/constraints.md': doc('Constriant', 'Constraints', '## GDPR\n\nPersonal data stays in the EU.\n\n## Retention\n\nLogs go after 30 days.\n') });
  const r = await tg(dir, ['ontology', 'check', '--json']);
  const findings = (JSON.parse(r.out) as { findings: { kind: string; file: string; message: string }[] }).findings.filter((f) => f.kind === 'unknown-type');
  expect(findings.map((f) => `${f.file}: ${f.message}`)).toEqual([
    "lat.md/constraints.md: type 'Constriant' is not in the ontology; did you mean 'Constraint'?",
    "Types/code-types.md: Edge type 'motivated_by': `to` names 'Decison', which is not a declared type",
  ]);
  expect(r.code).toBe(1);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology listing#Type aliases listed and resolved]] {since: "0.33.0", level: unit}
// @lat: [[tests/tg-ontology#Ontology listing#Type aliases listed and resolved]]
it('lists type aliases and checks and queries docs typed with an alias as the primary type', async () => {
  const ontology = ONTOLOGY['Types/code-types.md'].replace('  Decision:\n', '  Decision:\n    aliases: [ADR, Choice]\n');
  const dir = project({ ...DOCS, 'Types/code-types.md': ontology, 'lat.md/decisions.md': doc('ADR', 'Decisions', '## Regional storage\n\nWe store data in Frankfurt.\n\n- motivated_by:: [[constraints#GDPR]] {weight: primary}\n') });
  const json = JSON.parse((await tg(dir, ['ontology', '--json'])).out) as { types: { type: string; aliases: string[] }[] };
  expect(json.types.map((t) => [t.type, t.aliases])).toEqual([
    ['Decision', ['ADR', 'Choice']],
    ['Constraint', []],
    ['Concept', []],
  ]);
  expect((await tg(dir, ['ontology'])).out).toContain("  Decision  (Types/code-types.md)\n    aliases: ADR, Choice — accepted in a note's type:; declarations name Decision\n");
  const check = await tg(dir, ['ontology', 'check']);
  expect(check.out).toContain('All typed edges agree with the ontology');
  expect(check.code).toBe(0);
  const r = await tg(dir, ['cypher', '--json', 'MATCH (d:Decision)-[:motivated_by]->(c:Constraint) RETURN d.title, c.title']);
  expect(rows(r.out)).toEqual([['Regional storage', 'GDPR']]);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology as a graph#Schema graph queried]] {level: unit}
// @lat: [[tests/tg-ontology#Ontology as a graph#Schema graph queried]]
// @tg: verifies:: [[openspec:schema-graph#Querying the ontology from the CLI#Ontology alone]]
it('queries the ontology as a graph with tg ontology cypher', async () => {
  const dir = project({ ...ONTOLOGY, ...decisions('') });
  const r = await tg(dir, ['ontology', 'cypher', '--json', "MATCH (e:`tgs:SchemaEdgeType` {name: 'motivated_by'})-[:`tgs:edge_to`]->(t) RETURN t.name ORDER BY t.name"]);
  expect(r.code).toBe(0);
  expect(rows(r.out)).toEqual([['Concept'], ['Constraint'], ['Decision']]);
  const text = await tg(dir, ['ontology', 'cypher', 'MATCH (:`tgs:SchemaEdgeType` {name: "motivated_by"})-[:`tgs:has_property`]->(p) RETURN p.name, p.values ORDER BY p.name']);
  expect(text.out).toContain('weight | ["primary","secondary"]');
  expect(text.out).toContain('2 rows');
  // Docs are not in the ontology graph.
  expect(rows((await tg(dir, ['ontology', 'cypher', '--json', 'MATCH (s:Section) RETURN count(s)'])).out)).toEqual([[0]]);
  const bad = await tg(dir, ['ontology', 'cypher', 'MATCH (n RETURN n']);
  expect(bad.code).toBe(2);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology as a graph#Joined with the docs]] {level: unit}
// @lat: [[tests/tg-ontology#Ontology as a graph#Joined with the docs]]
// @tg: verifies:: [[openspec:schema-graph#Querying the ontology from the CLI#Joined with docs]]
it('joins the ontology with the docs in tg cypher --ontology', async () => {
  const dir = project({ ...ONTOLOGY, ...decisions('- motivated_by:: [[constraints#GDPR]]\n') });
  const q = "MATCH (s:Section)-[:`tgs:instance_of`]->(t:`tgs:SchemaType` {declared: true}) RETURN t.name, count(s) ORDER BY t.name";
  const r = await tg(dir, ['cypher', '--json', '--ontology', q]);
  expect(r.code).toBe(0);
  expect(rows(r.out)).toEqual([['Concept', 1], ['Constraint', 1], ['Decision', 1]]);
  // The edge a section wrote, checked against the edge type's declared ends.
  const fit = await tg(dir, ['cypher', '--json', '--ontology', "MATCH (a)-[r:motivated_by]->(b), (a)-[:`tgs:instance_of`]->(ta), (e:`tgs:SchemaEdgeType` {name: 'motivated_by'})-[:`tgs:edge_from`]->(ta) RETURN a.title, b.title, ta.name"]);
  expect(rows(fit.out)).toEqual([['Regional storage', 'GDPR', 'Decision']]);
  // Without the flag the schema graph is not there.
  expect(rows((await tg(dir, ['cypher', '--json', 'MATCH (t:`tgs:SchemaType`) RETURN count(t)'])).out)).toEqual([[0]]);
});

// @tg: verifies:: [[tests/tg-ontology#Ontology as a graph#Query without schema notes]] {level: unit}
// @lat: [[tests/tg-ontology#Ontology as a graph#Query without schema notes]]
// @tg: verifies:: [[openspec:schema-graph#Querying the ontology from the CLI#No schema notes]]
it('runs tg ontology cypher without schema notes as tg cypher does', async () => {
  const dir = project(bareDecisions(''));
  const q = 'MATCH (t:`tgs:SchemaType`) RETURN t.name ORDER BY t.name';
  const r = await tgSplit(dir, ['ontology', 'cypher', '--json', q]);
  expect([r.code, r.out, r.err]).toEqual([2, '', `${NO_ONTOLOGY}\n`]);
  expect((await tgSplit(dir, ['cypher', q])).err).toBe(r.err);
  const ignored = await tgSplit(dir, ['ontology', 'cypher', '--ignore', 'missing-ontology', '--json', q]);
  expect([ignored.code, rows(ignored.out)]).toEqual([0, [['CodeFile'], ['CodeSymbol'], ['Element'], ['Section']]]);
  // --json takes a layout, as on every other command.
  const pretty = await tg(dir, ['ontology', 'cypher', '--ignore', 'missing-ontology', '--json=pretty', q]);
  expect(pretty.out).toContain('\n  "columns"');
});
