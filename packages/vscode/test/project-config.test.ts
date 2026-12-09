import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { inverseEdgesOf } from '@typedgraph/core';
import { inverseSettings } from '../src/inverse-edges';
import { workspaceConfig, workspaceFrontmatterEdges } from '../src/project-config';
import { WorkspaceIndex } from '../src/workspace-index';
import { workspace } from './index.test';

const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
  contributes: { configuration: { properties: Record<string, { default: unknown; markdownDescription: string }> } };
};

// @tg: verifies:: [[tests/vscode-extension#Project config#Frontmatter edges from tg config]] {level: unit}
// @lat: [[tests/vscode-extension#Project config#Frontmatter edges from tg config]]
// @tg: verifies:: [[openspec:vscode-extension#Options from the project config#Frontmatter edges from the config]]
it('reads frontmatter links as edges when the config says so, unless the user set typegraph.frontmatterEdges', async () => {
  const dir = workspace({ '.tg/config.json': '{"parser": {"frontmatterEdges": true}}', 'Task.md': '---\nrequirement: "[[Login]]"\n---\n', 'Login.md': '' });
  const config = () => workspaceConfig(dir).config;
  expect(workspaceFrontmatterEdges(config(), undefined, 'heading')).toBe(true);
  expect(workspaceFrontmatterEdges(config(), false, 'heading')).toBe(false);
  // A value that is not a boolean is not an override.
  expect(workspaceFrontmatterEdges(config(), 'yes', 'heading')).toBe(true);
  const idx = new WorkspaceIndex({ workspace: dir, roots: ['.'], ignore: [], frontmatterEdges: workspaceFrontmatterEdges(config(), undefined, 'heading') });
  await idx.load();
  expect(idx.graph.outEdges('Task.md').map((e) => e.type)).toEqual(['requirement']);

  // The file is read again on every call; a broken value reads as off and is reported.
  writeFileSync(join(dir, '.tg/config.json'), '{"parser": {"frontmatterEdges": "yes"}}');
  expect(workspaceConfig(dir).error).toBe('.tg/config.json: "parser.frontmatterEdges" must be true or false');
  expect(workspaceFrontmatterEdges(config(), undefined, 'heading')).toBe(false);
  expect(workspaceFrontmatterEdges(config(), true, 'heading')).toBe(true);
  // Frontmatter placement always reads them; without the file it is off.
  expect(workspaceFrontmatterEdges(config(), false, 'frontmatter')).toBe(true);
  expect(workspaceFrontmatterEdges(workspaceConfig(workspace({})).config, undefined, 'end')).toBe(false);
  expect(pkg.contributes.configuration.properties['typegraph.frontmatterEdges']!.default).toBe(false);
});

// @tg: verifies:: [[tests/vscode-extension#Project config#Inverse edge options from tg config]] {level: unit}
// @lat: [[tests/vscode-extension#Project config#Inverse edge options from tg config]]
// @tg: verifies:: [[openspec:vscode-extension#Options from the project config#Inverse edge options from the config]]
it('takes each inverse edge setting the user did not set from sync.inverseEdges, but never writing on save', () => {
  const dir = workspace({ '.tg/config.json': '{"sync": {"inverseEdges": {"placement": "end", "heading": "Links", "deletionWinner": "declared", "onSave": true}}}' });
  const config = inverseEdgesOf(workspaceConfig(dir).config);
  // Nothing set by the user: the config, else the defaults.
  const unset = <T,>(_key: string, fallback: T) => fallback;
  expect(inverseSettings(unset, config)).toEqual({ inverseOnSave: false, inversePlacement: 'end', inverseHeading: 'Links', inversePropertyWinner: 'declared', inverseDeletionWinner: 'declared' });
  // A value the user set wins, and an unknown one falls back to the config.
  const set = <T,>(key: string, fallback: T) => (({ 'inverseEdges.heading': 'Relations', 'inverseEdges.placement': 'sideways', 'inverseEdges.deletionWinner': 'keep' }) as Record<string, unknown>)[key] as T ?? fallback;
  expect(inverseSettings(set, config)).toMatchObject({ inversePlacement: 'end', inverseHeading: 'Relations', inverseDeletionWinner: 'keep' });
  for (const key of ['placement', 'heading', 'propertyWinner', 'deletionWinner']) {
    expect(pkg.contributes.configuration.properties[`typegraph.inverseEdges.${key}`]!.markdownDescription).toContain(`sync.inverseEdges.${key}`);
  }
});
