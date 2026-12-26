import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BuiltinEngine, concreteTypes, findEmbeds, Graph, pathResolver, resolveEmbed, schemasFromGraph, splitFrontmatter, validateSchemas, viewEmbed } from '@typedgraph/core';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { parseBlock } from '../src/query/block';
import { planRender } from '../src/query/plan';
import { ViewRoles } from '../src/view/graph-roles';

const ROOT = join(__dirname, '../../../example');
const PLAYGROUND = 'Sandbox/Diagnostics playground.md';

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name.startsWith('.') ? [] : e.isDirectory() ? markdownFiles(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : [],
  );
}

const notes = markdownFiles(ROOT).map((f) => ({ path: relative(ROOT, f).split('\\').join('/'), text: readFileSync(f, 'utf8') }));

function loadGraph(): Graph {
  const graph = new Graph(pathResolver(() => notes.map((n) => n.path)));
  for (const n of notes) {
    const { yaml } = splitFrontmatter(n.text);
    graph.upsertNote({ path: n.path, text: n.text, frontmatter: yaml ? (parseYaml(yaml) as Record<string, unknown>) : null });
  }
  // As the plugin does: a Paper or Project note also carries the label of its abstract supertype, Work.
  graph.setTypeHierarchy(schemasFromGraph(graph, 'Types').supertypes);
  return graph;
}

/** `graph-query` blocks, honoring fence length so examples nested in ```` fences are skipped. */
function queryBlocks(text: string): { line: number; source: string }[] {
  const out: { line: number; source: string }[] = [];
  let open: { fence: string; lang: string; line: number; body: string[] } | null = null;
  text.split('\n').forEach((line, i) => {
    const m = /^(`{3,}|~{3,})\s*(\S*)\s*$/.exec(line);
    if (!open) {
      if (m) open = { fence: m[1]!, lang: m[2]!, line: i + 1, body: [] };
    } else if (m && m[2] === '' && m[1]![0] === open.fence[0] && m[1]!.length >= open.fence.length) {
      if (open.lang === 'graph-query') out.push({ line: open.line, source: open.body.join('\n') });
      open = null;
    } else open.body.push(line);
  });
  return out;
}

const blocks = notes.flatMap((n) => queryBlocks(n.text).map((b) => ({ ...b, path: n.path })));

describe('example vault', () => {
  const graph = loadGraph();
  const engine = new BuiltinEngine(graph);

  // @tg: verifies:: [[tests/graph-view#Role picker#Count agrees with a query]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#Count agrees with a query]]
  it('counts for a role what the same query counts', () => {
    const schemas = schemasFromGraph(graph, 'Types');
    const people = { purpose: 'People and companies', select: ['MATCH (p:Person) RETURN p', 'MATCH (c:Company) RETURN c'] };
    const roles = new ViewRoles({ graph: () => graph, schemas: () => schemas, roles: () => ({ roles: { people }, errors: new Map(), error: null }) });
    const count = engine.run('MATCH (n) WHERE n:Person OR n:Company RETURN count(n) AS n').rows[0]![0];
    expect(count).toBeGreaterThan(5);
    expect(roles.sight('people')).toMatchObject({ notes: count });
  });

  // @tg: verifies:: [[tests/example-vault#Every guide query runs]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/example-vault#Every guide query runs]]
  // @tg: verifies:: [[openspec:example-vault#Every guide query runs#Guide queries checked]]
  it.each(blocks.filter((b) => b.path !== PLAYGROUND).map((b) => [`${b.path}:${b.line}`, b] as const))('%s runs and returns rows', (_, b) => {
    const block = parseBlock(b.source);
    expect(block.errors).toEqual([]);
    expect(block.options.backend).not.toBe('ladybug');
    const result = engine.run(block.query);
    expect(result.rows.length).toBeGreaterThan(0);
    const plan = planRender(result, block.options, 500, (id) => graph.node(id));
    expect(plan).toBeTruthy();
  });

  // @tg: verifies:: [[tests/example-vault#Playground queries fail clearly]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/example-vault#Playground queries fail clearly]]
  // @tg: verifies:: [[openspec:example-vault#Playground queries fail clearly#Write query in the playground]]
  it('reports the playground queries as positioned or read-only errors', () => {
    const broken = blocks.filter((b) => b.path === PLAYGROUND);
    expect(broken).toHaveLength(2);
    const errors = broken.map((b) => {
      try {
        engine.run(parseBlock(b.source).query);
        return null;
      } catch (e) {
        return e as Error & { kind?: string };
      }
    });
    expect(errors.every((e) => e !== null)).toBe(true);
    expect(errors[1]!.message).toMatch(/read-only/i);
  });

  // @tg: verifies:: [[tests/example-vault#Embeds resolve]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/example-vault#Embeds resolve]]
  // @tg: verifies:: [[openspec:example-vault#Embeds resolve#Only the deliberate miss]]
  it('resolves every embed outside the playground, and leaves the playground miss unresolved', () => {
    for (const n of notes) {
      for (const occ of findEmbeds(n.text)) {
        expect(occ.embed, `${n.path}: ${occ.raw}`).not.toBeNull();
        const view = viewEmbed(occ.embed!, resolveEmbed(graph, occ.embed!, n.path));
        const missing = occ.raw.includes('-hates->');
        expect(view.kind === 'unresolved', `${n.path}: ${occ.raw}`).toBe(missing);
      }
    }
  });

  // @tg: verifies:: [[tests/example-vault#Abstract base type reaches its subtypes]] {level: unit}
  // @lat: [[tests/example-vault#Abstract base type reaches its subtypes]]
  it('shows type inheritance: abstract Work matches every paper and project, concrete Person every engineer', () => {
    const set = schemasFromGraph(graph, 'Types');
    expect(set.schemas.get('Work')!.abstract).toBe(true);
    expect(set.supertypes.get('Paper')).toEqual(['Work']);
    expect(set.supertypes.get('Project')).toEqual(['Work']);
    expect(set.schemas.get('Paper')!.properties.map((p) => p.name)).toContain('status');
    expect(set.edgeTypes.get('about')!.from).toEqual(['Work']);
    expect(concreteTypes(set).map((t) => t.type)).not.toContain('Work');
    const rows = engine.run('MATCH (w:Work) RETURN w.title, w.status ORDER BY w.title').rows;
    expect(rows).toEqual([
      ['Crawler', 'paused'],
      ['Learning to Rank Notes', 'published'],
      ['Ranking', 'research'],
      ['Search', 'active'],
      ['Typed Links in Practice', 'published'],
    ]);
    // A concrete supertype: Engineer is Person, so an Engineer has Person's required role and is found as a Person.
    expect(set.supertypes.get('Engineer')).toEqual(['Person']);
    expect(set.schemas.get('Engineer')!.properties.find((p) => p.name === 'role')!.required).toBe(true);
    expect(concreteTypes(set).map((t) => t.type)).toEqual(expect.arrayContaining(['Person', 'Engineer']));
    const extended = loadGraph();
    extended.upsertNote({ path: 'People/Erin.md', text: '', frontmatter: { type: 'Engineer', role: 'engineer' } });
    expect(extended.node('People/Erin.md')!.labels).toEqual(['Engineer', 'Person']);
    expect(new BuiltinEngine(extended).run('MATCH (p:Person) WHERE p.title = "Erin" RETURN labels(p)').rows).toEqual([[['Engineer', 'Person']]]);
    expect(validateSchemas(extended, schemasFromGraph(extended, 'Types')).filter((d) => d.path === 'People/Erin.md')).toEqual([]);
  });

  // @tg: verifies:: [[tests/example-vault#Deliberate diagnostics only]] {since: "2026-10-04", level: unit}
  // @lat: [[tests/example-vault#Deliberate diagnostics only]]
  // @tg: verifies:: [[openspec:example-vault#Deliberate diagnostics only#Diagnostics listed]]
  it('reports exactly the deliberate schema and syntax problems', () => {
    const issues = validateSchemas(graph, schemasFromGraph(graph, 'Types'));
    const where = issues.map((d) => d.path).sort();
    expect(where).toEqual(['People/Dave.md', 'People/Mallory.md']);
    expect(issues.map((d) => d.message).join('\n')).toMatch(/role[\s\S]*sells_to|sells_to[\s\S]*role/);
    expect(graph.diagnostics().map((d) => d.path)).toEqual([PLAYGROUND]);
    expect([...graph.nodes()].filter((n) => n.stub).map((n) => n.id).sort()).toEqual(['Eve', 'Globex', 'Property Graphs 101']);
  });
});
