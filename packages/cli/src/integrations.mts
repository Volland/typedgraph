/// <reference path="./templates.d.ts" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VERSION } from './cli.mjs';
import { AGENTS } from './commands/agents.mjs';
import { renderConditions } from './template-conditions.mjs';
import GITHUB_ACTION_WORKFLOW from '../templates/integrations/github-action.md';

/** Other tools `tg init` can fit the generated instructions, skills and spec steps to, chosen with `--integrations`. */
// @tg: implements:: [[openspec:tg-agent-integration#Integrations]] {reviewed: "fp:a611e4031470"}
export const INTEGRATIONS = [
  { id: 'lat', name: 'lat.md CLI: also require `lat check` (lat.md\'s own validator) wherever `tg check` is required' },
  { id: 'github-action', name: 'GitHub Action: a workflow that reviews every pull request with tg review, in .github/workflows/typed-graph.yml' },
] as const;

export type IntegrationId = (typeof INTEGRATIONS)[number]['id'];
export const INTEGRATION_IDS: IntegrationId[] = INTEGRATIONS.map((i) => i.id);

/** Parse an `--integrations` value: comma-separated ids or `none`; null with the message for an unknown one. */
export function parseIntegrations(flag: string[]): { ids: IntegrationId[] } | { error: string } {
  const ids = flag.map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (ids.length === 1 && ids[0] === 'none') return { ids: [] };
  const bad = ids.filter((id) => !(INTEGRATION_IDS as string[]).includes(id));
  if (bad.length || !ids.length) return { error: `unknown integration "${bad.join(', ') || flag}"; expected one or more of ${INTEGRATION_IDS.join(', ')}, comma-separated, or none` };
  return { ids: INTEGRATION_IDS.filter((id) => ids.includes(id)) };
}

/** Template text for a project using these integrations: the `{{if:lat-integration}}` sections are kept for `lat`. */
// @tg: implements:: [[openspec:tg-agent-integration#Integrations]]
export const forIntegrations = (text: string, ids: readonly IntegrationId[]): string => renderConditions(text, { 'lat-integration': ids.includes('lat') });

/**
 * Whether generated text asks the agent to run `lat check`. A sentence that
 * only mentions it (the `--keep-lat` note "for teams that still run
 * `lat check`") does not count.
 */
export const asksForLatCheck = (text: string): boolean => text.split('\n').some((line) => /`lat check`|^lat check\b/.test(line) && !line.includes('still run `lat check`'));

/**
 * The integrations an earlier `tg init` chose, judged by the agent
 * instructions and tg skills it wrote: `tg init`, `tg upgrade`, `tg gen` and
 * the hooks follow them.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Integrations]] {reviewed: "fp:e20d61105434"}
export function detectIntegrations(root: string): IntegrationId[] {
  const found = new Set<IntegrationId>();
  const files = new Set(AGENTS.flatMap((a) => [a.instructions, `${a.skills}/tg-docs/SKILL.md`]));
  for (const rel of files) {
    let text: string;
    try {
      text = readFileSync(join(root, rel), 'utf8');
    } catch {
      continue;
    }
    if (asksForLatCheck(text)) {
      found.add('lat');
      break;
    }
  }
  if (usesAction(readText(join(root, WORKFLOW_PATH)))) found.add('github-action');
  return INTEGRATION_IDS.filter((id) => found.has(id));
}

const readText = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

// ---- the GitHub Action ----------------------------------------------------------------------------------------------

/** Where `tg init --integrations github-action` writes the pull request workflow. */
export const WORKFLOW_PATH = '.github/workflows/typed-graph.yml';

const ACTION_USES = /uses:\s*Volland\/typedgraph\/action\/check@/;
const usesAction = (text: string | null): boolean => text !== null && ACTION_USES.test(text);

/** The released CLI version the workflow pins: this build's, or the package's in a development checkout. */
export function actionVersion(): string {
  if (/^\d+\.\d+\.\d+/.test(VERSION)) return VERSION;
  const pkg = readText(new URL('../package.json', import.meta.url).pathname);
  const v = pkg === null ? null : (JSON.parse(pkg) as { version?: string }).version;
  return v && /^\d+\.\d+\.\d+/.test(v) ? v : '0.0.0';
}

/**
 * The workflow text for the project: the template at this version when there is none, otherwise the project's own
 * workflow with only the action's `version:` input moved to this version, so edits the team made stay.
 */
// @tg: implements:: [[openspec:tg-action#Dogfood and setup]]
export function workflowText(existing: string | null, version: string = actionVersion()): string {
  if (existing === null || !usesAction(existing)) return existing ?? GITHUB_ACTION_WORKFLOW.replaceAll('{{version}}', version);
  const lines = existing.split('\n');
  let inAction = false;
  return lines
    .map((line) => {
      if (ACTION_USES.test(line)) inAction = true;
      else if (inAction && /^\s*-\s/.test(line)) inAction = false;
      return inAction ? line.replace(/^(\s*version:\s*)(['"]?)[^'"\s#]+\2/, `$1$2${version}$2`) : line;
    })
    .join('\n');
}
