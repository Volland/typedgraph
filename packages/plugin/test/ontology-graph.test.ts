import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathResolver, splitFrontmatter } from '@typedgraph/core';
import { nodeElement } from '@typedgraph/graph-ui';
import type { App } from 'obsidian';
import { expect, it, vi } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { VaultIndex } from '../src/vault-index';

vi.mock('obsidian', () => ({ TFile: class TFile {} }));

const ROOT = join(__dirname, '../../../example');

function markdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name.startsWith('.') ? [] : e.isDirectory() ? markdown(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : [],
  );
}

/** A read-only Obsidian app over the example vault, resolving links like the metadata cache. */
function app(): App {
  const paths = markdown(ROOT).map((f) => relative(ROOT, f).split('\\').join('/'));
  const resolve = pathResolver(() => paths);
  const file = (path: string) => ({ path, extension: 'md' });
  const vault = { getMarkdownFiles: () => paths.map(file), getFiles: () => paths.map(file), cachedRead: async (f: { path: string }) => readFileSync(join(ROOT, f.path), 'utf8') };
  const metadataCache = {
    getFirstLinkpathDest: (link: string, source: string) => {
      const p = resolve(link, source);
      return p ? file(p) : null;
    },
    getFileCache: (f: { path: string }) => {
      const { yaml } = splitFrontmatter(readFileSync(join(ROOT, f.path), 'utf8'));
      return { frontmatter: yaml ? (parseYaml(yaml) as Record<string, unknown>) : undefined };
    },
  };
  return { vault, metadataCache } as unknown as App;
}

// @tg: verifies:: [[tests/graph-query-block#Ontology graph in the vault index]] {level: unit}
// @lat: [[tests/graph-query-block#Ontology graph in the vault index]]
// @tg: verifies:: [[openspec:schema-graph#Ontology graph in Obsidian#Vault queries]]
it('queries the vault ontology as a graph, alone or joined with the notes', async () => {
  vi.stubGlobal('window', globalThis);
  const index = new VaultIndex(app(), () => 0, () => 'Types/', () => ({ nodes: {}, edges: {} }), () => true);
  await index.build();
  const rows = (q: string, mode: 'off' | 'join' | 'only') => index.run(q, {}, mode).rows;
  expect(rows("MATCH (:`tgs:SchemaType` {name: 'Engineer'})-[:`tgs:subtype_of`]->(s) RETURN s.name", 'only')).toEqual([['Person']]);
  // Notes reach their type, and the supertypes of it as inferred.
  const papers = rows('MATCH (n:Paper)-[i:`tgs:instance_of`]->(t:`tgs:SchemaType`) RETURN t.name, i.inferred, count(n) ORDER BY t.name', 'join');
  expect(papers).toEqual([
    ['Paper', false, 2],
    ['Work', true, 2],
  ]);
  // Without the ontology, the schema graph is not there.
  expect(rows('MATCH (t:`tgs:SchemaType`) RETURN count(t)', 'off')).toEqual([[0]]);
  expect(index.queryGraph('join').node('type:Engineer')?.labels).toContain('tgs:SchemaDeclaration');
  // A double-click opens the schema note; a built-in type has none, so nothing is opened or created.
  const element = (id: string) => nodeElement(index.queryGraph('only').node(id)!);
  expect(element('type:Engineer').path).toMatch(/^Types\/.+\.md$/);
  expect(element('type:Section').path).toBeNull();
  index.destroy();
  vi.unstubAllGlobals();
});
