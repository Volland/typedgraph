import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeContext } from '../../packages/cli/src/context.mjs';
import { intentGraph } from '../../packages/cli/src/intent.mjs';
import { Project } from '../../packages/cli/src/project.mjs';

export interface Labelled {
  target: string;
  must: string[];
}

export interface ContextEval {
  recall: number;
  perTarget: { target: string; found: number; must: number; missing: string[] }[];
}

export function loadTargets(root: string): Labelled[] {
  return (JSON.parse(readFileSync(join(root, 'eval/context/targets.json'), 'utf8')) as { targets: Labelled[] }).targets;
}

/** Recall of the labelled items within the default budget; no model, no network. */
// @tg: implements:: [[openspec:tg-context#Context evaluation]]
export function evaluateContext(root: string, targets: Labelled[] = loadTargets(root)): ContextEval {
  const project = new Project(root);
  const graph = intentGraph(project);
  const perTarget = targets.map((t) => {
    const shown = new Set(computeContext(project, { targets: [t.target] }, graph).items.map((i) => i.id));
    const missing = t.must.filter((m) => !shown.has(m));
    return { target: t.target, found: t.must.length - missing.length, must: t.must.length, missing };
  });
  const must = perTarget.reduce((n, t) => n + t.must, 0);
  return { recall: must ? perTarget.reduce((n, t) => n + t.found, 0) / must : 1, perTarget };
}
