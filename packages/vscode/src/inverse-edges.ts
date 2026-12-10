import { DEFAULT_INVERSE_HEADING, type DeletionPolicy, type InverseEdgesConfig, type InversePlacement, type InverseSettings, type SourceOfTruth } from '@typedgraph/core';

/** Reads one `typegraph.*` setting, with a fallback; `vscode.WorkspaceConfiguration#get` in the extension. */
export type ConfigGet = <T>(key: string, fallback: T) => T;

const PLACEMENTS: readonly InversePlacement[] = ['heading', 'end', 'frontmatter'];
const TRUTHS: readonly SourceOfTruth[] = ['declared', 'last-edited'];
const DELETIONS: readonly DeletionPolicy[] = ['keep', 'declared', 'last-edited'];
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/**
 * The inverse-edge settings under `typegraph.inverseEdges.*`. `get` gives a setting's value, or the fallback it is
 * passed when the user did not set it; the fallback is the key in `sync.inverseEdges` of `.tg/config.json`
 * (`config`, already checked), else the Obsidian plugin's default: under a `Relations` heading, the declared end
 * winning property mismatches, and lone ends kept. Writing on save is not in the config and is off by default.
 * An unknown value falls back as if the setting were not set.
 */
// @tg: implements:: [[openspec:vscode-extension#Write missing inverse edges]] {reviewed: "fp:c34537cf4f0f"}
// @tg: implements:: [[openspec:vscode-extension#Options from the project config]]
export function inverseSettings(get: ConfigGet, config: InverseEdgesConfig = {}): InverseSettings {
  const fallback = {
    placement: config.placement ?? 'heading',
    heading: config.heading ?? DEFAULT_INVERSE_HEADING,
    propertyWinner: config.propertyWinner ?? 'declared',
    deletionWinner: config.deletionWinner ?? 'keep',
  };
  const heading = get<string>('inverseEdges.heading', fallback.heading);
  return {
    inverseOnSave: get<boolean>('inverseEdges.onSave', false) === true,
    inversePlacement: oneOf(get('inverseEdges.placement', fallback.placement), PLACEMENTS, fallback.placement),
    inverseHeading: typeof heading === 'string' && heading.trim() ? heading.trim() : fallback.heading,
    inversePropertyWinner: oneOf(get('inverseEdges.propertyWinner', fallback.propertyWinner), TRUTHS, fallback.propertyWinner),
    inverseDeletionWinner: oneOf(get('inverseEdges.deletionWinner', fallback.deletionWinner), DELETIONS, fallback.deletionWinner),
  };
}

/** Settings whose change needs the workspace index rebuilt: frontmatter placement reads frontmatter links as edges. */
export function needsReindex(affects: (section: string) => boolean): boolean {
  if (!affects('typegraph')) return false;
  if (!affects('typegraph.inverseEdges')) return true;
  return affects('typegraph.inverseEdges.placement') || ['roots', 'ignore', 'asciidoc', 'schemaFolder', 'fullGraphLimit'].some((k) => affects(`typegraph.${k}`));
}
