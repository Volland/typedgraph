import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { schemasFromGraph, syncInverseEdges, type SyncFiles } from '@typedgraph/core';
import { inverseSettings, needsReindex } from '../src/inverse-edges';
import { WorkspaceIndex } from '../src/workspace-index';

function workspace(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tgvs-inverse-'));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
  contributes: { commands: { command: string; title: string }[]; configuration: { properties: Record<string, { default: unknown; enum?: string[] }> } };
};

// @tg: verifies:: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]] {level: unit}
// @lat: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]]
// @tg: verifies:: [[openspec:vscode-extension#Write missing inverse edges#Same commands and settings as Obsidian]]
it('declares the Obsidian commands and the five settings with the same defaults', () => {
  const plugin = readFileSync(join(import.meta.dirname, '..', '..', 'plugin', 'src', 'main.ts'), 'utf8');
  const titles = Object.fromEntries(pkg.contributes.commands.map((c) => [c.command, c.title]));
  for (const [id, name] of [
    ['typegraph.syncInverseEdges', 'Write missing inverse edges in the vault'],
    ['typegraph.syncInverseEdgesNote', 'Write missing inverse edges of the current note'],
  ]) {
    expect(plugin).toContain(`name: '${name}'`);
    expect(titles[id!]).toBe(`Typed Graph: ${name}`);
  }
  const props = pkg.contributes.configuration.properties;
  // The reader's defaults are the declared ones, and both are the Obsidian plugin's.
  const fromDefaults = inverseSettings((key, fallback) => (props[`typegraph.${key}`]?.default ?? fallback) as never);
  expect(fromDefaults).toEqual(inverseSettings((_key, fallback) => fallback));
  expect(fromDefaults).toEqual({ inverseOnSave: false, inversePlacement: 'heading', inverseHeading: 'Relations', inversePropertyWinner: 'declared', inverseDeletionWinner: 'keep' });
  expect(props['typegraph.inverseEdges.placement']!.enum).toEqual(['heading', 'end', 'frontmatter']);
  expect(props['typegraph.inverseEdges.deletionWinner']!.enum).toEqual(['keep', 'declared', 'last-edited']);
  expect(Object.keys(props).filter((k) => k.startsWith('typegraph.inverseEdges.'))).toHaveLength(5);
});

// @tg: verifies:: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]] {level: unit}
// @lat: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]]
it('falls back to the defaults for unknown values and re-indexes only when the graph depends on a change', () => {
  const s = inverseSettings(<T>(key: string, fallback: T) => ({ 'inverseEdges.placement': 'sideways', 'inverseEdges.heading': '  ', 'inverseEdges.onSave': true, 'inverseEdges.deletionWinner': 'last-edited', 'inverseEdges.propertyWinner': 'mirror' })[key] as T ?? fallback);
  expect(s).toMatchObject({ inversePlacement: 'heading', inverseHeading: 'Relations', inverseOnSave: true, inverseDeletionWinner: 'last-edited', inversePropertyWinner: 'declared' });
  const affects = (...changed: string[]) => (section: string) => changed.some((c) => c === section || c.startsWith(`${section}.`));
  expect(needsReindex(affects('typegraph.inverseEdges.onSave'))).toBe(false);
  expect(needsReindex(affects('typegraph.inverseEdges.placement'))).toBe(true);
  expect(needsReindex(affects('typegraph.roots'))).toBe(true);
  expect(needsReindex(affects('editor.fontSize'))).toBe(false);
});

// @tg: verifies:: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]] {level: integration}
// @lat: [[tests/inverse-edges#VS Code writes inverse edges on command and on save]]
// @tg: verifies:: [[openspec:vscode-extension#Write missing inverse edges#Missing end written in the workspace]]
it('writes the missing end into the workspace, and reads frontmatter links as edges when they go there', async () => {
  const dir = workspace({
    'Types/Edges.md': '---\nedgeTypes:\n  works_at: {inverseEdge: has_employee}\n---\n',
    'People/Ada.md': '- works_at:: [[Acme]] {role: engineer}\n',
    'Companies/Acme.md': '# Acme\n',
  });
  const files: SyncFiles = {
    read: async (p) => readFileSync(join(dir, p), 'utf8'),
    mtime: () => null,
    process: async (p, fn) => writeFileSync(join(dir, p), fn(readFileSync(join(dir, p), 'utf8'))),
  };
  const idx = new WorkspaceIndex({ workspace: dir, roots: ['.'], ignore: [] });
  await idx.load();
  const settings = inverseSettings((_k, fallback) => fallback);
  const r = await syncInverseEdges(idx.graph, schemasFromGraph(idx.graph, 'Types/'), files, settings, new Set(['People/Ada.md']));
  expect(r.written).toEqual(['Companies/Acme.md']);
  expect(readFileSync(join(dir, 'Companies/Acme.md'), 'utf8')).toBe('# Acme\n\n## Relations\n\n- has_employee:: [[Ada]] {role: engineer}\n');

  writeFileSync(join(dir, 'Companies/Acme.md'), '---\nhas_employee: "[[Ada]]"\n---\n');
  const plain = new WorkspaceIndex({ workspace: dir, roots: ['.'], ignore: [] });
  await plain.load();
  expect(plain.graph.outEdges('Companies/Acme.md')).toEqual([]);
  const fm = new WorkspaceIndex({ workspace: dir, roots: ['.'], ignore: [], frontmatterEdges: true });
  await fm.load();
  expect(fm.graph.outEdges('Companies/Acme.md').map((e) => e.type)).toEqual(['has_employee']);
});
