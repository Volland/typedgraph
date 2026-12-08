import { DEFAULT_INVERSE_HEADING, type DeletionPolicy, type InversePlacement, type InverseSettings, type SourceOfTruth } from '@typedgraph/core';

/** Reads one `typegraph.*` setting, with a fallback; `vscode.WorkspaceConfiguration#get` in the extension. */
export type ConfigGet = <T>(key: string, fallback: T) => T;

const PLACEMENTS: readonly InversePlacement[] = ['heading', 'end', 'frontmatter'];
const TRUTHS: readonly SourceOfTruth[] = ['declared', 'last-edited'];
const DELETIONS: readonly DeletionPolicy[] = ['keep', 'declared', 'last-edited'];
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/**
 * The inverse-edge settings under `typegraph.inverseEdges.*`, with the Obsidian plugin's defaults:
 * off on save, under a `Relations` heading, the declared end winning property mismatches, and lone ends kept.
 * An unknown value falls back to the default.
 */
// @tg: implements:: [[openspec:vscode-extension#Write missing inverse edges]]
export function inverseSettings(get: ConfigGet): InverseSettings {
  const heading = get<string>('inverseEdges.heading', DEFAULT_INVERSE_HEADING);
  return {
    inverseOnSave: get<boolean>('inverseEdges.onSave', false) === true,
    inversePlacement: oneOf(get('inverseEdges.placement', 'heading'), PLACEMENTS, 'heading'),
    inverseHeading: typeof heading === 'string' && heading.trim() ? heading.trim() : DEFAULT_INVERSE_HEADING,
    inversePropertyWinner: oneOf(get('inverseEdges.propertyWinner', 'declared'), TRUTHS, 'declared'),
    inverseDeletionWinner: oneOf(get('inverseEdges.deletionWinner', 'keep'), DELETIONS, 'keep'),
  };
}

/** Settings whose change needs the workspace index rebuilt: frontmatter placement reads frontmatter links as edges. */
export function needsReindex(affects: (section: string) => boolean): boolean {
  if (!affects('typegraph')) return false;
  if (!affects('typegraph.inverseEdges')) return true;
  return affects('typegraph.inverseEdges.placement') || ['roots', 'ignore', 'asciidoc', 'schemaFolder', 'fullGraphLimit'].some((k) => affects(`typegraph.${k}`));
}
