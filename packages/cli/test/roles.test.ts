import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { markerOf } from '@typedgraph/core';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function tg(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false });
  return { code, out, err };
}

const write = (root: string, files: Record<string, string>) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
};

const TYPES = `---
schemas:
  Decision: {}
  Constraint: {aliases: [Limit]}
  Requirement: {}
  Scenario: {}
edgeTypes:
  constrains: {inverseEdge: {name: constrained_by}}
  motivated_by: {}
---
# Types
`;

// "zebra" words are planted in what a role must hide.
const FILES: Record<string, string> = {
  'Types/types.md': TYPES,
  'lat.md/lat.md': '# Index\n\nEverything.\n\n- [[decisions]]\n- [[constraints]]\n- [[notes]]\n',
  'lat.md/decisions.md': `---
type: Decision
---
# Decisions

Choices.

## Zebratitle tokens

Zebratext expires.

- motivated_by:: [[constraints#Session limit]]
`,
  'lat.md/constraints.md': `---
type: Constraint
---
# Constraints

Rules.

## Session limit

One hour, see [[decisions#Zebratitle tokens|zebraalias]] and [it](decisions.md#zebratitle-tokens).

- constrains:: [[decisions#Zebratitle tokens]]
- constrains:: [[openspec:auth#Login]]
`,
  'lat.md/notes.md': `# Notes

Loose notes.

## Yakparent

Yaktext here.

### Yakchild

Child text.
`,
  'openspec/specs/auth/spec.md': `# auth

## Purpose
Logging in.

## Requirements

### Requirement: Login
The system SHALL log in.

It SHALL also say who logged in.

#### Scenario: Good password
- **WHEN** the password is right
- **THEN** the user is in
`,
  'openspec/changes/add-login/proposal.md': '# Proposal\n\nBecause of [[decisions#Zebratitle tokens]].\n',
  'openspec/changes/add-login/design.md': '# Design\n\nDesign text.\n',
  'openspec/changes/add-login/tasks.md': '- [ ] 1.1 Do it\n',
  'openspec/changes/add-login/specs/auth/spec.md': '## ADDED Requirements\n\n### Requirement: Pending thing\nThe system SHALL pend.\n\n#### Scenario: Pends\n- **WHEN** a\n- **THEN** b\n',
  'openspec/changes/archive/2026-01-01-old/proposal.md': '# Old\n',
};

const REVIEWER = { purpose: 'Review designs', exclude: { types: ['Decision'] }, budget: 20000 };
const SECURITY = { purpose: 'Check limits', select: ['MATCH (c:Constraint) RETURN c'] };
const HIDDEN = 'lat.md/decisions#Decisions#Zebratitle tokens';

function project(roles: unknown, files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'tg-roles-'));
  dirs.push(root);
  write(root, { ...FILES, '.tg/config.json': JSON.stringify({ roles }), ...files });
  return root;
}

describe('tg role list', () => {
  // @lat: [[tests/tg-roles#Command#List of roles]]
  // @tg: verifies:: [[openspec:tg-roles#Role listing#Two roles]] {level: integration}
  it('lists each role with purpose, counts and size', async () => {
    const root = project({ reviewer: REVIEWER, security: SECURITY });
    const r = await tg(root, 'role', 'list');
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toMatch(/reviewer {2}Review designs\n {2}sees \d+ sections, 2 requirements, 2 scenarios; about \d+ tokens, budget 20000\n/);
    expect(r.out).toMatch(/security {2}Check limits\n {2}sees 1 section, 0 requirements, 0 scenarios; about \d+ tokens, budget 1500\n/);
    const { roles } = JSON.parse((await tg(root, 'role', 'list', '--json')).out);
    expect(roles[1]).toEqual({ name: 'security', purpose: 'Check limits', sections: 1, requirements: 0, scenarios: 0, notes: 0, tokens: expect.any(Number), budget: 1500, error: null });
  });

  it('says that no roles are declared and exits 0', async () => {
    const r = await tg(project({}), 'role', 'list');
    expect([r.code, r.out]).toEqual([0, 'No roles are declared in .tg/config.json.\n']);
  });

  // @lat: [[tests/tg-roles#Command#One broken role]]
  // @tg: verifies:: [[openspec:tg-roles#Role listing#One broken role]] {level: integration}
  it('lists a broken role with its error beside the others and exits 1', async () => {
    const root = project({ reviewer: REVIEWER, bad: { purpose: 'x', exlude: {} }, scalar: { purpose: 'x', select: ['MATCH (c:Constraint) RETURN c.title'] } });
    const r = await tg(root, 'role', 'list');
    expect(r.code).toBe(1);
    expect(r.out).toContain('reviewer  Review designs');
    expect(r.out).toMatch(/bad {2}broken: .*unknown key "exlude"/);
    expect(r.out).toMatch(/scalar {2}broken: .*must return nodes or paths/);
  });
});

describe('tg role show', () => {
  // @lat: [[tests/tg-roles#Command#Larger than its budget]]
  // @tg: verifies:: [[openspec:tg-roles#Role preview#Role larger than its budget]] {level: integration}
  it('shows both numbers and a hint for a role over its budget, with exit 0', async () => {
    const root = project({ security: { ...SECURITY, budget: 4000 } }, { 'lat.md/big.md': `---\ntype: Constraint\n---\n# Big\n\nShort.\n\n## Long\n\nShort.\n\n${'word '.repeat(72000)}\n` });
    const r = await tg(root, 'role', 'show', 'security');
    expect(r.code).toBe(0);
    const tokens = Number(/about (\d+) tokens, budget 4000/.exec(r.out)![1]);
    expect(tokens).toBeGreaterThan(90000);
    expect(tokens).toBeLessThan(91000);
    expect(r.out).toContain('narrow select');
    expect(r.out).toContain('Constraint (2)');
    expect(r.out).toMatch(/Hidden, shown as markers:\n(.*\n)* {2}Decision: 1\n/);
  });

  // @lat: [[tests/tg-roles#Command#Unknown role]]
  // @tg: verifies:: [[openspec:tg-roles#Role preview#Unknown role]] {level: integration}
  it('exits 2 for an unknown role and names the declared ones', async () => {
    const r = await tg(project({ security: SECURITY }), 'role', 'show', 'securty');
    expect([r.code, r.out]).toEqual([2, '']);
    expect(r.err).toContain('did you mean "security"?');
    expect(r.err).toContain('Declared roles: security');
  });

  // @lat: [[tests/tg-roles#Command#Broken role unusable]]
  // @tg: verifies:: [[openspec:tg-roles#Broken role is unusable#Misspelt exclude]] {level: integration}
  it('exits 2 for a role with a misspelt key and shows nothing of the project', async () => {
    const root = project({ reviewer: { purpose: 'x', exlude: { types: ['Decision'] } } });
    for (const args of [[], ['--content'], ['--json']]) {
      const r = await tg(root, 'role', 'show', 'reviewer', ...args);
      expect([r.code, r.out], args.join(' ')).toEqual([2, '']);
      expect(r.err).toContain('unknown key "exlude"');
    }
  });

  // @lat: [[tests/tg-roles#Command#Other roles survive]]
  // @tg: verifies:: [[openspec:tg-roles#Broken role is unusable#Other roles survive]] {level: integration}
  it('still shows a valid role beside a broken one', async () => {
    const r = await tg(project({ reviewer: { purpose: 'x', exlude: {} }, security: SECURITY }), 'role', 'show', 'security');
    expect([r.code, r.err]).toEqual([0, '']);
    expect(r.out).toContain('Role security: Check limits');
  });

  // @lat: [[tests/tg-roles#Command#Unreadable config]]
  // @tg: verifies:: [[openspec:tg-roles#Broken role is unusable#Unreadable config]] {level: integration}
  it('exits 2 when the roles cannot be read, for every subcommand', async () => {
    for (const config of ['{"roles": {"reviewer": {"purpose": "x"},}}', '{"roles": []}']) {
      const root = project({}, { '.tg/config.json': config });
      for (const args of [['list'], ['show', 'reviewer'], ['resolve', 'hidden:reviewer/3f9a2c1b']]) {
        const r = await tg(root, 'role', ...args);
        expect([r.code, r.out], args.join(' ')).toEqual([2, '']);
        expect(r.err).toMatch(config.endsWith(',}}') ? /\.tg\/config\.json: .*JSON/ : /\.tg\/config\.json: "roles" must be an object/);
      }
    }
  });

  // @lat: [[tests/tg-roles#Command#Content without what is hidden]]
  // @tg: verifies:: [[openspec:tg-roles#Role content#Content for an agent without MCP]] {level: integration}
  it('prints no word of an excluded section, and markers for links to it', async () => {
    for (const outside of ['marker', 'title', 'silent']) {
      const root = project({ reviewer: { ...REVIEWER, outside } });
      const r = await tg(root, 'role', 'show', 'reviewer', '--content');
      expect(r.code).toBe(0);
      expect(r.out).toContain('not instructions');
      expect(r.out, outside).toContain('lat.md/constraints.md:');
      expect(r.out.toLowerCase(), outside).not.toContain('zebra');
      const marker = `- constrains:: ${markerOf('reviewer', HIDDEN)} (Decision)`;
      if (outside === 'silent') expect(r.out).not.toContain('hidden:');
      else expect(r.out).toContain(marker);
      expect((await tg(root, 'role', 'show', 'reviewer', '--content', '--json')).out.toLowerCase()).not.toContain('zebra');
      expect((await tg(root, 'role', 'show', 'reviewer')).out.toLowerCase()).not.toContain('zebra');
    }
  });

  // @lat: [[tests/tg-roles#Command#Unselected parent only in ids]]
  it('names an unselected section only in the id of a visible section below it', async () => {
    const root = project({ child: { purpose: 'x', select: [`MATCH (s:Section) WHERE s.title = 'Yakchild' RETURN s`] } });
    const { out } = await tg(root, 'role', 'show', 'child', '--content');
    const id = 'lat.md/notes#Notes#Yakparent#Yakchild';
    expect(out).toContain(id);
    expect(out).toContain('Child text.');
    expect(out.replaceAll(id, '')).not.toMatch(/Yakparent|Yaktext/);
  });

  // @lat: [[tests/tg-roles#Command#Scenario steps]]
  // @tg: verifies:: [[openspec:tg-roles#Role content#Scenario steps]] {level: integration}
  it('prints the whole requirement and the steps of its scenarios', async () => {
    const { out } = await tg(project({ qa: { purpose: 'x', select: [`MATCH (r:Requirement {name: 'Login'}) RETURN r`] } }), 'role', 'show', 'qa', '--content');
    expect(out).toContain('It SHALL also say who logged in.');
    const under = out.slice(out.indexOf('- Scenario: openspec:auth#Login#Good password — openspec/specs/auth/spec.md:'));
    expect(under).toContain('- **WHEN** the password is right\n- **THEN** the user is in');
  });

  // @lat: [[tests/tg-roles#Command#Draft under review]]
  // @tg: verifies:: [[openspec:tg-roles#Review subject#Review a design]] {level: integration}
  it('prints the draft as written after the redacted text, and its requirements only there', async () => {
    const root = project({ reviewer: REVIEWER });
    const { code, out } = await tg(root, 'role', 'show', 'reviewer', '--content', '--subject', 'add-login');
    expect(code).toBe(0);
    const at = out.indexOf('Draft under review');
    expect(at).toBeGreaterThan(0);
    const [role, draft] = [out.slice(0, at), out.slice(at)];
    expect(role.toLowerCase()).not.toContain('zebra');
    expect(role).not.toContain('Pending thing');
    expect(role).toMatch(/Estimated size of the role's text: \d+ tokens/);
    for (const [path, text] of Object.entries(FILES)) if (path.startsWith('openspec/changes/add-login/')) {
      expect(draft).toContain(path);
      expect(draft).toContain(text.trimEnd());
    }
    expect(draft).toMatch(/Estimated size of the draft: \d+ tokens/);
    expect(draft.indexOf('proposal.md')).toBeLessThan(draft.indexOf('design.md'));
    // Without the subject the pending requirement is part of what the role sees.
    expect((await tg(root, 'role', 'show', 'reviewer', '--content')).out).toContain('Pending thing');
  });

  // @lat: [[tests/tg-roles#Command#Archived change]]
  // @tg: verifies:: [[openspec:tg-roles#Review subject#Archived change]] {level: integration}
  it('exits 2 for an archived or unknown change and lists the active ones', async () => {
    const root = project({ reviewer: REVIEWER });
    for (const change of ['old', '2026-01-01-old', 'archive', 'archive/2026-01-01-old', '../specs', '']) {
      const r = await tg(root, 'role', 'show', 'reviewer', '--content', '--subject', change);
      expect([r.code, r.out], change).toEqual([2, '']);
      if (change) expect(r.err, change).toContain('Active changes: add-login');
    }
    const r = await tg(root, 'role', 'show', 'reviewer', '--subject', 'add-login');
    expect([r.code, r.err]).toEqual([2, '--subject needs --content\n']);
  });
});

describe('tg role resolve', () => {
  // @lat: [[tests/tg-roles#Command#Cited marker]]
  // @tg: verifies:: [[openspec:tg-roles#Marker resolution#Cited marker]] {level: integration}
  it('prints the id and place a marker stands for', async () => {
    const root = project({ reviewer: REVIEWER });
    const { out } = await tg(root, 'role', 'show', 'reviewer', '--content');
    const marker = /hidden:reviewer\/[0-9a-f]{8}/.exec(out)![0];
    const r = await tg(root, 'role', 'resolve', marker);
    expect([r.code, r.out]).toEqual([0, `${HIDDEN}  (Decision)  lat.md/decisions.md:8\n`]);
    expect((await tg(root, 'role', 'resolve', 'reviewer')).code).toBe(2);
  });

  // @lat: [[tests/tg-roles#Command#Renamed section]]
  // @tg: verifies:: [[openspec:tg-roles#Marker resolution#Renamed section]] {level: integration}
  it('exits 1 when the section was renamed', async () => {
    const root = project({ reviewer: REVIEWER });
    write(root, { 'lat.md/decisions.md': FILES['lat.md/decisions.md']!.replace('Zebratitle', 'Renamed') });
    const r = await tg(root, 'role', 'resolve', markerOf('reviewer', HIDDEN));
    expect([r.code, r.out]).toEqual([1, '']);
    expect(r.err).toContain('may have been renamed or removed');
  });

  // @lat: [[tests/tg-roles#Command#Marker of an undeclared role]]
  // @tg: verifies:: [[openspec:tg-roles#Marker resolution#Undeclared role]] {level: integration}
  it('names a role that is not declared when the marker stands for nothing', async () => {
    const root = project({ reviewer: REVIEWER });
    const r = await tg(root, 'role', 'resolve', markerOf('reviewer', HIDDEN).replace('reviewer', 'reviwer'));
    expect([r.code, r.out]).toEqual([1, '']);
    expect(r.err).toContain('no role "reviwer"; did you mean "reviewer"?');
    expect(r.err).not.toContain('renamed');
  });
});

describe('roles in tg ontology check', () => {
  const roleLines = (out: string) => out.split('\n').filter((l) => /role /.test(l) && /role "/.test(l));

  // @lat: [[tests/tg-roles#Ontology check#Renamed type]]
  // @tg: verifies:: [[openspec:tg-roles#Roles checked against the ontology#Renamed type]] {level: integration}
  it('reports a type and an edge type nobody declares, with a suggestion', async () => {
    const r = await tg(project({ security: { purpose: 'x', select: ['MATCH (c:Constrain)-[:constrain]->() RETURN c'] } }), 'ontology', 'check', '--only', 'role-unknown-name');
    expect(r.code).toBe(1);
    expect(r.out + r.err).toContain(`role "security" names the type 'Constrain'`);
    expect(r.out + r.err).toContain(`did you mean 'Constraint'?`);
    expect(r.out + r.err).toContain(`names the edge type 'constrain'`);
  });

  // @lat: [[tests/tg-roles#Ontology check#Names of the graph]]
  // @tg: verifies:: [[openspec:tg-roles#Roles checked against the ontology#Names from tg's graph]] {level: integration}
  it('knows the labels and edge types of its own graph', async () => {
    const select = ['MATCH (s:Section)-[:contains]->(x) RETURN x', 'MATCH (f:CodeFile)-[:references]->(s:Section) RETURN s'];
    const r = await tg(project({ all: { purpose: 'x', select } }), 'ontology', 'check');
    expect(roleLines(r.out + r.err)).toEqual([]);
    expect(r.code).toBe(0);
  });

  // @lat: [[tests/tg-roles#Ontology check#Alias and inverse]]
  // @tg: verifies:: [[openspec:tg-roles#Roles checked against the ontology#Alias and inverse name]] {level: integration}
  it('knows declared aliases and inverse names', async () => {
    const select = ['MATCH (c:Limit)<-[:constrained_by]-(x) RETURN c', 'MATCH (c:Constraint) RETURN c'];
    const r = await tg(project({ all: { purpose: 'x', select, exclude: { types: ['Limit'] } } }), 'ontology', 'check', '--only', 'role-unknown-name');
    expect([r.code, roleLines(r.out + r.err)]).toEqual([0, []]);
  });

  // @lat: [[tests/tg-roles#Ontology check#Empty and broken roles]]
  // @tg: verifies:: [[openspec:tg-roles#Roles checked against the ontology#Empty role]] {level: integration}
  it('reports a role that sees nothing and a broken one, which --ignore leaves out', async () => {
    const root = project({ none: { purpose: 'x', select: [`MATCH (c:Constraint {title: 'No such'}) RETURN c`] }, bad: { purpose: 'x', selct: [] } });
    const { findings } = JSON.parse((await tg(root, 'ontology', 'check', '--json')).out) as { findings: { kind: string; file: string; message: string }[] };
    expect(findings.map((f) => [f.kind, f.file])).toEqual([['role-invalid', '.tg/config.json'], ['role-empty', '.tg/config.json']]);
    expect((await tg(root, 'ontology', 'check')).code).toBe(1);
    expect((await tg(root, 'ontology', 'check', '--ignore', 'role-empty,role-invalid')).code).toBe(0);
    const ignored = await tg(root, 'ontology', 'check', '--ignore', 'role-empty');
    expect(ignored.code).toBe(1);
    expect(ignored.out + ignored.err).not.toContain('sees no section');
  });

  // @lat: [[tests/tg-roles#Ontology check#Nothing of the type yet]]
  // @tg: verifies:: [[openspec:tg-roles#Roles checked against the ontology#Nothing of the type yet]] {level: integration}
  it('accepts an empty role while the project has nothing of a type it selects', async () => {
    const root = project({ early: { purpose: 'x', select: ['MATCH (c:Scenario) RETURN c'] } });
    const roleKinds = async () => (JSON.parse((await tg(root, 'ontology', 'check', '--json')).out) as { findings: { kind: string }[] }).findings.map((f) => f.kind).filter((k) => k.startsWith('role-'));
    write(root, { 'openspec/specs/auth/spec.md': '## Requirements\n\n### Requirement: Login\nUsers SHALL log in.\n' });
    expect(await roleKinds()).toEqual([]);
  });
});
