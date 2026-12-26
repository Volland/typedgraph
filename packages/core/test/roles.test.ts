import { describe, expect, it } from 'vitest';
import { BuiltinEngine, buildLatGraph, cutElements, Graph, hiddenLabel, LatIndex, limitGraph, linkDefinitions, markerOf, parseMarker, parseQuery, queryNames, readSchemaNote, redactLinks, RoleError, roleVisibility, schemaSetFromNotes, SpecIndex, type Appearance, type RoleConfig } from '../src/index.js';

const TG = '@' + 'tg:';

const DECISIONS = `---
type: Decision
---
# Decisions

Choices.

## Short-lived access tokens

Tokens expire.

<option id="redis" outcome="rejected">

Redis was slow.

</option>

### Token rotation

Tokens rotate.

## Old choice

No status here.
`;
const CONSTRAINTS = `---
type: Constraint
---
# Constraints

Rules.

## Session limit

One hour. See [[decisions#Decisions#Short-lived access tokens#Token rotation|rotating tokens]].

- constrains:: [[decisions#Decisions#Short-lived access tokens#Token rotation]]
- constrains:: [[openspec:auth#Login]]
`;
const SPEC = `# auth

## Requirements

### Requirement: Login
The system SHALL log in.

It SHALL also say who logged in.

#### Scenario: Good password
- **WHEN** the password is right
- **THEN** the user is in

#### Scenario: Bad password
- **WHEN** the password is wrong
- **THEN** it says so

### Requirement: Logout
The system SHALL log out.
`;

const schemas = schemaSetFromNotes([
  readSchemaNote('Types/t.md', { schemas: { Choice: { aliases: ['Pick'] }, Decision: { is: 'Choice' }, Constraint: {}, Requirement: {}, Scenario: {} }, edgeTypes: { constrains: {} } }),
]);
const section = (file: string, ...path: string[]) => [`lat.md/${file}`, ...path].join('#');
const SHORT = section('decisions', 'Decisions', 'Short-lived access tokens');
const ROTATION = `${SHORT}#Token rotation`;
const LIMIT = section('constraints', 'Constraints', 'Session limit');
const LOGIN = 'openspec:auth#Login';

const docs = { 'lat.md/decisions.md': DECISIONS, 'lat.md/constraints.md': CONSTRAINTS };
const index = (files: Record<string, string> = docs) => new LatIndex(Object.entries(files).map(([path, text]) => ({ path, text })));
const specs = new SpecIndex([{ path: 'openspec/specs/auth/spec.md', text: SPEC }]);
const lattice = (files: Record<string, string> = docs) =>
  buildLatGraph(index(files), { schemas, specs, code: { mode: 'annotated', files: [{ path: 'src/a.ts', text: `// ${TG} implements:: [[openspec:auth#Login]]\nexport function login() {}\n` }] } }).graph;
const graph = lattice();

const see = (role: Omit<RoleConfig, 'purpose'>, g = graph) => roleVisibility(g, { purpose: 'x', ...role }, schemas);
const isCode = (id: string, g: Graph) => g.node(id)!.labels.some((l) => l.startsWith('Code'));
const visibleIntent = (role: Omit<RoleConfig, 'purpose'>, g = graph) => [...see(role, g)].filter(([id, a]) => a === 'visible' && !isCode(id, g)).map(([id]) => id).sort();

describe('what a role sees', () => {
  // @lat: [[tests/tg-roles#Visibility#Two queries combined]]
  // @tg: verifies:: [[openspec:tg-roles#Role selection#Two queries combined]] {level: unit}
  it('combines what its queries return', () => {
    expect(visibleIntent({ select: ['MATCH (c:Constraint) RETURN c', 'MATCH (:Constraint)-[:constrains]->(x) RETURN x'] })).toEqual([LIMIT, ROTATION, LOGIN, `${LOGIN}#Good password`, `${LOGIN}#Bad password`].sort());
  });

  // @lat: [[tests/tg-roles#Visibility#Nodes, paths and lists only]]
  // @tg: verifies:: [[openspec:tg-roles#Role selection#Scalar result]] {level: unit}
  it('takes nodes, paths, lists and null, and refuses anything else', () => {
    for (const q of ['MATCH (c:Constraint) RETURN c.title', 'MATCH (:Constraint)-[r]->() RETURN r', 'MATCH (c:Constraint) RETURN count(c)', 'MATCH (c:Constraint) RETURN [c, 1]']) {
      expect(() => see({ select: [q] }), q).toThrow(/a query of a role must return nodes or paths/);
    }
    expect(() => see({ select: ['MATCH (c:Constraint) RETURN c', 'MATCH (c'] })).toThrow(RoleError);
    expect(() => see({ select: ['MATCH (c:Constraint) RETURN c', 'MATCH (c'] })).toThrow(/query 2/);
    expect(visibleIntent({ select: ['MATCH p = (:Constraint)-[:constrains]->(:Decision) RETURN p'] })).toEqual([LIMIT, ROTATION].sort());
    expect(visibleIntent({ select: ['MATCH (c:Constraint) OPTIONAL MATCH (c)-[:missing]->(x) RETURN collect(c), x'] })).toEqual([LIMIT]);
    // No query at all is not the same as no `select`.
    expect(visibleIntent({ select: [] })).toEqual([]);
  });

  // @lat: [[tests/tg-roles#Visibility#Selected requirement]]
  // @tg: verifies:: [[openspec:tg-roles#Role selection#Selected requirement]] {level: unit}
  it('brings the scenarios of a selected requirement, unless they are excluded', () => {
    const select = [`MATCH (r:Requirement {name: 'Login'}) RETURN r`];
    expect(visibleIntent({ select })).toEqual([LOGIN, `${LOGIN}#Bad password`, `${LOGIN}#Good password`]);
    expect(visibleIntent({ select, exclude: { types: ['Scenario'] } })).toEqual([LOGIN]);
  });

  // @lat: [[tests/tg-roles#Visibility#Elements and child sections]]
  it('selects the section that holds a selected element, and not its child sections', () => {
    const element = 'lat.md/decisions#^redis';
    expect(visibleIntent({ select: [`MATCH (e:Element) RETURN e`] })).toEqual([SHORT, element].sort());
    expect(see({ select: [`MATCH (d {section: '${SHORT}'}) RETURN d`] }).get(ROTATION)).toBe('marker');
  });

  // @lat: [[tests/tg-roles#Visibility#Unset property]]
  // @tg: verifies:: [[openspec:tg-roles#Role selection#Unset property]] {level: unit}
  it('does not select a node whose compared property is unset, except with coalesce', () => {
    expect(visibleIntent({ select: [`MATCH (d:Decision) WHERE d.status <> 'superseded' RETURN d`] })).toEqual([]);
    expect(visibleIntent({ select: [`MATCH (d:Decision) WHERE coalesce(d.status, '') <> 'superseded' RETURN d`] })).toContain(SHORT);
  });

  // @lat: [[tests/tg-roles#Visibility#Exclude wins over select]]
  // @tg: verifies:: [[openspec:tg-roles#Role exclusion#Exclude wins over select]] {level: unit}
  it('hides an excluded folder whatever is selected, and no path that only starts like it', () => {
    const note = (title: string) => `---\ntype: Decision\n---\n# ${title}\n\nText.\n\n## One\n\nText.\n`;
    const g = lattice({ 'lat.md/private/deals.md': note('Deals'), 'lat.md/private-api.md': note('Private API') });
    for (const folder of ['lat.md/private', './lat.md/private/', 'lat.md/Private']) {
      const seen = see({ select: ['MATCH (d:Decision) RETURN d'], exclude: { folders: [folder] } }, g);
      expect(seen.get('lat.md/private/deals#Deals#One'), folder).toBe('marker');
      expect(seen.get('lat.md/private-api#Private API#One'), folder).toBe('visible');
    }
  });

  // @lat: [[tests/tg-roles#Visibility#Exclusion passes down]]
  // @tg: verifies:: [[openspec:tg-roles#Role exclusion#Scenarios of a hidden requirement]] {level: unit}
  it('hides everything an excluded node contains', () => {
    const seen = see({ exclude: { types: ['Requirement'] } });
    expect([LOGIN, `${LOGIN}#Good password`, `${LOGIN}#Bad password`].map((id) => seen.get(id))).toEqual(['marker', 'marker', 'marker']);
    expect(seen.get(LIMIT)).toBe('visible');
  });

  // @lat: [[tests/tg-roles#Visibility#Subtypes, aliases and second labels]]
  it('hides subtypes and aliased types, and a node with two labels of which one is excluded', () => {
    for (const type of ['Choice', 'Pick', 'Decision']) expect(see({ exclude: { types: [type] } }).get(SHORT), type).toBe('marker');
    const g = lattice({ 'lat.md/mixed.md': `---\ntype: [Constraint, Decision]\n---\n# Mixed\n\nText.\n\n## Both\n\nText.\n` });
    expect(see({ select: ['MATCH (c:Constraint) RETURN c'], exclude: { types: ['Decision'] } }, g).get('lat.md/mixed#Mixed#Both')).toBe('marker');
  });

  // @lat: [[tests/tg-roles#Visibility#Code stays visible]]
  // @tg: verifies:: [[openspec:tg-roles#Code stays visible#Selecting intent only]] {level: unit}
  it('never hides code', () => {
    const seen = see({ select: ['MATCH (c:Constraint) RETURN c'], exclude: { folders: ['src'], types: ['CodeFile'] } });
    const code = [...graph.nodes()].filter((n) => isCode(n.id, graph)).map((n) => n.id);
    expect(code.length).toBeGreaterThan(0);
    expect(code.map((id) => seen.get(id))).toEqual(code.map(() => 'visible'));
  });

  // @lat: [[tests/tg-roles#Visibility#Graph of notes]]
  it('works on a graph of notes, which have no Section label', () => {
    const paths = ['deals/Acme.md', 'Team.md', 'Plan.md'];
    const g = new Graph((l) => paths.find((p) => p.endsWith(`${l}.md`)) ?? null);
    g.upsertNote({ path: 'deals/Acme.md', text: '', frontmatter: { type: 'Deal' } });
    g.upsertNote({ path: 'Team.md', text: 'knows:: [[Acme]]\nknows:: [[Plan]]', frontmatter: { type: 'Person' } });
    g.upsertNote({ path: 'Plan.md', text: '' });
    const role = { purpose: 'x', select: ['MATCH p = (:Person)-[:knows]->() RETURN p'], exclude: { folders: ['deals'] } };
    expect([...roleVisibility(g, role)].sort()).toEqual([['Plan.md', 'visible'], ['Team.md', 'visible'], ['deals/Acme.md', 'marker']]);
  });
});

describe('how hidden content appears', () => {
  // @lat: [[tests/tg-roles#Redaction#Stable markers]]
  // @tg: verifies:: [[openspec:tg-roles#Hidden content appearance#Marker for a hidden decision]] {level: unit}
  it('shows the type and the same opaque id in every run', () => {
    const marker = markerOf('reviewer', SHORT);
    expect(marker).toMatch(/^hidden:reviewer\/[0-9a-f]{8}$/);
    expect(hiddenLabel(lattice(), 'reviewer', SHORT, 'marker')).toBe(`${marker} (Decision)`);
    expect(markerOf('security', SHORT).split('/')[1]).not.toBe(marker.split('/')[1]);
    expect(parseMarker(` ${marker.toUpperCase()} `)).toEqual({ role: 'reviewer', marker });
    for (const bad of ['reviewer/3f9a2c1b', 'hidden:reviewer/3f9a', 'hidden:reviewer/3f9a2c1bz']) expect(parseMarker(bad)).toBeNull();
  });

  // @lat: [[tests/tg-roles#Redaction#Excluded under title]]
  // @tg: verifies:: [[openspec:tg-roles#Hidden content appearance#Excluded under title]] {level: unit}
  it('shows the title of what was not selected, and only a marker for what is excluded', () => {
    const seen = see({ select: ['MATCH (r:Requirement) RETURN r'], exclude: { types: ['Decision'] }, outside: 'title' });
    expect([seen.get(LIMIT), seen.get(SHORT)]).toEqual(['title', 'marker']);
    expect(hiddenLabel(graph, 'r', LIMIT, 'title')).toBe('Constraint: Session limit');
    const silent = see({ exclude: { types: ['Decision'] }, outside: 'silent' });
    expect(silent.get(SHORT)).toBe('silent');
    expect(hiddenLabel(graph, 'r', SHORT, 'silent')).toBeNull();
  });

  // @lat: [[tests/tg-roles#Redaction#Ancestor in a visible id]]
  // @tg: verifies:: [[openspec:tg-roles#Ids of visible nodes#Ancestor in a visible id]] {level: unit}
  it('keeps the whole id of a visible child of an unselected section, never of an excluded one', () => {
    const select = [`MATCH (d {section: '${ROTATION}'}) RETURN d`];
    expect(visibleIntent({ select })).toEqual([ROTATION]);
    expect(see({ select }).get(SHORT)).toBe('marker');
    for (const [id, a] of see({ exclude: { types: ['Decision'] } })) if (a === 'visible') expect(id).not.toContain('Short-lived');
  });

  const idx = index();
  const redact = (text: string, how: Appearance, hidden = ROTATION) =>
    redactLinks(text, {
      resolve: (t) => { const r = idx.resolve(t); return r.kind === 'section' ? [r.id] : []; },
      appearance: (id) => (id === hidden ? how : 'visible'),
      marker: (id) => `${markerOf('r', id)} (Decision)`,
    });
  const LINK = '[[decisions#Short-lived access tokens#Token rotation]]';
  const MARK = `${markerOf('r', ROTATION)} (Decision)`;

  // @lat: [[tests/tg-roles#Redaction#Typed edge lines]]
  // @tg: verifies:: [[openspec:tg-roles#Hidden links in visible text#Typed edge line to a hidden decision]] {level: unit}
  it('keeps the edge with a marker, and drops the edge line when silent', () => {
    expect(redact(`- constrains:: ${LINK} {strength: must}`, 'marker')).toBe(`- constrains:: ${MARK} {strength: must}`);
    expect(redact(`a\n- constrains:: ${LINK} {strength: must}\nb`, 'silent')).toBe('a\nb');
    // The other targets of a line stay.
    expect(redact(`- constrains:: ${LINK}, [[decisions#Old choice]] {strength: must}`, 'silent')).toBe('- constrains:: [[decisions#Old choice]] {strength: must}');
    expect(redact(`- constrains:: ${LINK}`, 'title')).toBe(`- constrains:: ${LINK}`);
  });

  // @lat: [[tests/tg-roles#Redaction#Alias of a hidden link]]
  // @tg: verifies:: [[openspec:tg-roles#Hidden links in visible text#Alias of a hidden link]] {level: unit}
  it('takes the alias away with the link, in prose, tables, code and source comments', () => {
    const aliased = LINK.replace(']]', '|rotating tokens]]');
    expect(redact(`We are ${aliased} daily.`, 'silent')).toBe('We are another section daily.');
    expect(redact(`We are ${aliased} daily.`, 'marker')).toBe(`We are ${MARK} daily.`);
    expect(redact(`| ${LINK.replace(']]', '\\|rotating]]')} |`, 'marker')).toBe(`| ${MARK} |`);
    expect(redact(`\`\`\`\n${LINK}\n\`\`\` and \`${LINK}\``, 'marker')).not.toContain('rotation');
    expect(redact(`x\n// ${TG} implements:: ${LINK}\ny`, 'silent')).toBe('x\ny');
    expect(redact(`// ${TG} implements:: ${LINK}`, 'marker')).toBe(`// ${TG} implements:: ${MARK}`);
  });

  // @lat: [[tests/tg-roles#Redaction#Reference and HTML links]]
  it('redacts reference links with their definitions, and HTML links', () => {
    const file = 'Uses [rotating tokens][rot], [Rot][], [rot] and [other][o].\n\n[rot]: decisions.md#token-rotation "Token rotation"\n[o]: other.md\n';
    const definitions = linkDefinitions(file);
    const as = (text: string, how: Appearance) => redactLinks(text, {
      resolve: (t) => (t === 'decisions.md#token-rotation' ? [ROTATION] : []),
      definition: (label) => definitions.get(label),
      appearance: () => how,
      marker: () => 'MARK',
    });
    expect(as(file, 'marker')).toBe('Uses MARK, MARK, MARK and [other][o].\n\nMARK\n[o]: other.md\n');
    expect(as(file, 'silent')).toBe('Uses another section, another section, another section and [other][o].\n\n[o]: other.md\n');
    expect(as(file, 'title')).toBe(file);
    expect(as(`See <a class="x" href='decisions.md#token-rotation'>rotating <b>tokens</b></a> or <a href="other.md">it</a>.`, 'marker')).toBe('See MARK or <a href="other.md">it</a>.');
    expect(as('- [ ] open, a[0] and [x](other.md)', 'marker')).toBe('- [ ] open, a[0] and [x](other.md)');
  });

  // @lat: [[tests/tg-roles#Redaction#Excluded elements]]
  it('cuts an excluded element out of the visible text around it', () => {
    const lines = ['a', '<rule>', 'secret', '</rule>', 'b'].map((text, i) => ({ line: i + 10, text }));
    expect(cutElements(lines, [{ line: 11, endLine: 13, label: 'M' }, { line: 12, endLine: 12, label: 'N' }]).map((l) => l.text)).toEqual(['a', 'M', 'b']);
    expect(cutElements(lines, [{ line: 11, endLine: 13, label: null }]).map((l) => l.text)).toEqual(['a', 'b']);
  });
});

describe('full text of spec nodes', () => {
  const text = (s: SpecIndex, id: string) => s.source(id)?.lines.map((l) => l.text).join('\n').trim();

  // @lat: [[tests/tg-roles#Full text#OpenSpec]]
  it('gives every paragraph of a requirement and the steps of a scenario, and leaves the graph as it was', () => {
    expect(text(specs, LOGIN)).toBe('### Requirement: Login\nThe system SHALL log in.\n\nIt SHALL also say who logged in.');
    expect(text(specs, `${LOGIN}#Good password`)).toBe('#### Scenario: Good password\n- **WHEN** the password is right\n- **THEN** the user is in');
    expect(specs.source(`${LOGIN}#Bad password`)!.lines[0]!.line).toBe(14);
    expect(specs.source('openspec:auth#Nothing')).toBeNull();
    expect(graph.node(LOGIN)!.props.text).toBe('The system SHALL log in.');
    expect(graph.node(`${LOGIN}#Good password`)!.props.text).toBeUndefined();
  });

  // @lat: [[tests/tg-roles#Full text#Scenario of a change]]
  it('reads a scenario a change adds to an existing requirement from the file of the change', () => {
    const s = new SpecIndex([
      { path: 'openspec/specs/auth/spec.md', text: SPEC },
      { path: 'openspec/changes/more/specs/auth/spec.md', text: '## MODIFIED Requirements\n\n### Requirement: Login\nNew.\n\n#### Scenario: Locked out\n- **WHEN** locked\n- **THEN** refused\n' },
    ]);
    expect(text(s, `${LOGIN}#Locked out`)).toBe('#### Scenario: Locked out\n- **WHEN** locked\n- **THEN** refused');
    expect(text(s, LOGIN)).not.toContain('Good password');
  });

  // @lat: [[tests/tg-roles#Full text#Other frameworks]]
  it('reads items, criteria, table rows and records of the other frameworks', () => {
    const s = new SpecIndex([
      { path: 'specs/001-auth/spec.md', text: '### User Story 1 - Sign in (Priority: P1)\n\nAs a user.\n\nWhy it matters.\n\n**Acceptance Scenarios**:\n\n1. **Given** a user,\n   **When** they sign in, **Then** they are in\n2. **Given** nobody, **Then** no\n\n### Requirements\n\n- **FR-001**: System MUST\n  sign in\n- **FR-002**: Other\n' },
      { path: '.kiro/specs/auth/requirements.md', text: '### Requirement 1: Login\n\n**User Story:** As a user.\n\n#### Acceptance Criteria\n\n1. WHEN a THEN b\n   - detail\n2. WHEN c THEN d\n\n### Requirement 2\n' },
      { path: '.planning/REQUIREMENTS.md', text: '## v1\n\n- [ ] **AUTH-01**: Sign in\n- [ ] **AUTH-02**: Sign out\n' },
      { path: 'docs/prd.md', text: 'FR1: First\nFR2: Second\nand more\n\nOther\n' },
      { path: 'docs/current/auth/requirements.md', text: '| ID | What |\n| --- | --- |\n| R1 | Sign in |\n| R2 | Sign out |\n' },
      { path: 'docs/current/auth/spec.md', text: '---\n{"scenarios": [{"id": "SC-001", "name": "In", "given": "a", "when": "b", "then": "c"}]}\n---\n' },
      { path: 'docs/adr/0001-x.md', text: '# 1. Use X\n\nContext.\n\n## Decision\n\nWe use X.\n\n## Consequences\n\nFaster.\n' },
    ]);
    expect(text(s, 'speckit:001-auth#US1#Scenario 1')).toBe('1. **Given** a user,\n   **When** they sign in, **Then** they are in');
    expect(text(s, 'speckit:001-auth#US1')).toContain('Why it matters.');
    expect(text(s, 'speckit:001-auth#US1')).not.toContain('Given');
    expect(text(s, 'speckit:001-auth#FR-001')).toBe('- **FR-001**: System MUST\n  sign in');
    expect(text(s, 'kiro:auth#Requirement 1#1.1')).toBe('1. WHEN a THEN b\n   - detail');
    expect(text(s, 'gsd:requirements#AUTH-01')).toBe('- [ ] **AUTH-01**: Sign in');
    expect(text(s, 'bmad:prd#FR1')).toBe('FR1: First');
    expect(text(s, 'bmad:prd#FR2')).toBe('FR2: Second\nand more');
    expect(text(s, 'openflow:auth#R1')).toBe('| R1 | Sign in |');
    expect(text(s, 'openflow:auth#SC-001')).toBe('In\nGiven a When b Then c');
    expect(text(s, 'adr:0001')).toContain('Faster.');
  });
});

describe('names in a query', () => {
  // @lat: [[tests/tg-roles#Ontology check#Names in a query]]
  it('finds labels and edge types in patterns, conditions and projections', () => {
    const q = `MATCH (a:Decision)-[:motivated_by|refines]->(b {x: 1}) WHERE NOT (b:Concept OR a.n IN [1]) WITH a, b ORDER BY a.x OPTIONAL MATCH (a)<-[r:contains*1..2]-(c:Section:Change) RETURN collect(c), b:Constraint`;
    const { labels, edgeTypes } = queryNames(parseQuery(q));
    expect(labels.sort()).toEqual(['Change', 'Concept', 'Constraint', 'Decision', 'Section']);
    expect(edgeTypes.sort()).toEqual(['contains', 'motivated_by', 'refines']);
  });
});

describe('the graph a role queries', () => {
  const HIDE = { select: ['MATCH (c:Constraint) RETURN c', 'MATCH (r:Requirement) RETURN r'] };
  const query = (q: string, role: Omit<RoleConfig, 'purpose'>, files = docs) => {
    const g = lattice(files);
    const seen = see(role, g);
    const limited = limitGraph(g, seen, 'r', (text, node) =>
      redactLinks(text, { resolve: (target) => { const r = index(files).resolve(target); return r.kind === 'section' ? [r.id] : []; }, appearance: (id) => seen.get(id) ?? 'visible', marker: (id) => `${markerOf('r', id)} in ${node.labels[0]}` }));
    return new BuiltinEngine(limited, () => ({ schemas })).run(q).rows;
  };

  // @lat: [[tests/tg-roles#Limited graph#Hidden decisions]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role graph queries#Query over hidden decisions]] {level: unit}
  it('gives hidden nodes a marker id and their labels only, and a title where the role shows it', () => {
    const rows = query('MATCH (d:Decision) WHERE d.hidden RETURN d.title, d.summary, d.file, d.section, labels(d), keys(d)', { ...HIDE, outside: 'marker' });
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).toEqual([null, null, null, null, expect.arrayContaining(['Decision']), ['hidden']]);
    expect(query('MATCH (d:Decision) RETURN id(d)', { ...HIDE, outside: 'marker' }).flat()).toContain(markerOf('r', ROTATION));
    expect(query('MATCH (d:Decision) RETURN d.title', { ...HIDE, outside: 'title' }).flat()).toContain('Token rotation');
    // Excluded nodes have no title whatever the role says.
    expect(query('MATCH (d:Decision) RETURN d.title', { ...HIDE, outside: 'title', exclude: { types: ['Decision'] } }).flat().filter(Boolean)).toEqual([]);
  });

  // @lat: [[tests/tg-roles#Limited graph#Link in a visible summary]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role graph queries#Link in a visible summary]] {level: unit}
  it('redacts links in the text of visible nodes, also one a shortened text cut off', () => {
    const summary = (role: object, files = docs) => String(query(`MATCH (c:Constraint {title: 'Session limit'}) RETURN c.summary`, { ...HIDE, ...role }, files)[0]![0]);
    expect(summary({ outside: 'marker' })).toBe(`One hour. See ${markerOf('r', ROTATION)} in Section.`);
    expect(summary({ outside: 'silent' })).toBe('One hour. See another section.');
    const cut = { ...docs, 'lat.md/constraints.md': CONSTRAINTS.replace(/See .*/, 'See [[decisions#Decisions#Short-lived access tokens#Token rot…') };
    expect(summary({ outside: 'marker' }, cut)).toBe('One hour. See …');
    for (const end of ['[[decisions#Token rotation]…', '![[decisions#Token…', '[the [token] rotation…', '[token rotation]…', '[token rotation](decisions.md#tok…', '[token rotation][ref…', '<a href="decisions.md#tok…', '<a href="x">token rotation…']) {
      expect(summary({ outside: 'marker' }, { ...docs, 'lat.md/constraints.md': CONSTRAINTS.replace(/See .*/, `See ${end}`) }), end).toBe('One hour. See …');
    }
  });

  // @lat: [[tests/tg-roles#Limited graph#Count behind a silent role]]
  // @tg: verifies:: [[openspec:tg-agent-integration#Role graph queries#Count behind a silent role]] {level: unit}
  it('leaves silently hidden nodes and their edges out, so counts do not see them', () => {
    const silent = { ...HIDE, outside: 'silent' as const };
    expect(query('MATCH (d:Decision) RETURN count(d)', silent)).toEqual([[0]]);
    expect(query('MATCH (:Constraint)-[r:constrains]->(x) RETURN x.name', silent)).toEqual([['Login']]);
    expect(query('MATCH (:Constraint)-[r:constrains]->(x) RETURN count(x)', { ...HIDE, outside: 'marker' })).toEqual([[2]]);
  });

  // @lat: [[tests/tg-roles#Limited graph#Edges at a hidden node]]
  it('drops the properties of an edge at a hidden node, and the id that names it', () => {
    const files = { ...docs, 'lat.md/constraints.md': CONSTRAINTS.replace('Token rotation]]\n- constrains:: [[openspec', 'Token rotation]] {reason: "zebra", id: "zebra"}\n- constrains:: [[openspec').replace('#Login]]', '#Login]] {reason: "kept"}') };
    const rows = query('MATCH (:Constraint)-[r:constrains]->(x) RETURN r, r.reason, x.hidden', { ...HIDE, outside: 'marker' }, files);
    expect(rows.map((r) => r.slice(1))).toEqual(expect.arrayContaining([['kept', null], [null, true]]));
    const text = JSON.stringify(rows);
    expect(text).not.toContain('zebra');
    expect(text).not.toContain('Token rotation');
  });
});
