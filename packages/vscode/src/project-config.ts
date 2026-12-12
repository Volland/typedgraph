import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TG_CONFIG_PATH, frontmatterEdgesOf, parseConfig, type InversePlacement, type TgConfig } from '@typedgraph/core';

/**
 * The workspace's `.tg/config.json`, checked, read again on every call so an edit applies at once; a missing file is
 * the empty config, and a broken key is left out with the reason in `error`. The extension reads the file, never
 * writes it: a `typegraph.*` setting the user set overrides it instead.
 */
// @tg: implements:: [[openspec:vscode-extension#Options from the project config]]
export function workspaceConfig(workspace: string): { config: TgConfig; error: string | null } {
  let text: string | null = null;
  try {
    text = readFileSync(join(workspace, TG_CONFIG_PATH), 'utf8');
  } catch {
    // A missing or unreadable file is the empty config.
  }
  return parseConfig(text);
}

/**
 * Whether the index reads frontmatter links as edges: `override` (a `typegraph.frontmatterEdges` the user set), else
 * `parser.frontmatterEdges` from the config, else off. Frontmatter placement of inverse edges always reads them, or
 * the links the sync writes would not count on the next run.
 */
// @tg: implements:: [[openspec:vscode-extension#Options from the project config]]
export function workspaceFrontmatterEdges(config: TgConfig, override: unknown, placement: InversePlacement): boolean {
  if (placement === 'frontmatter') return true;
  return typeof override === 'boolean' ? override : (frontmatterEdgesOf(config) ?? false);
}
