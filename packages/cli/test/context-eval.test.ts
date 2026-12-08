import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { evaluateContext } from '../../../eval/context/evaluate.mjs';

const root = join(import.meta.dirname, '../../..');

// @tg: verifies:: [[openspec:tg-context#Context evaluation#Regression caught]]
// @lat: [[tests/tg-context#Context evaluation]]
it('keeps context recall within the default budget at or above the recorded baseline', () => {
  const { recall } = JSON.parse(readFileSync(join(root, 'eval/context/baseline.json'), 'utf8')) as { recall: number };
  const r = evaluateContext(root);
  // A drop means ranking or the walk lost a labelled item: fix it, or relabel eval/context/targets.json and the baseline.
  console.log(`context recall ${r.recall.toFixed(3)} (baseline ${recall})${r.perTarget.filter((t) => t.missing.length).map((t) => `\n  ${t.target} misses ${t.missing.join(', ')}`).join('')}`);
  expect(Number(r.recall.toFixed(3))).toBeGreaterThanOrEqual(recall);
});

it('detects a drop: a labelled item outside the budget lowers recall', () => {
  const r = evaluateContext(root, [{ target: 'packages/cli/src/commands/trace.mts#trace', must: ['openspec:tg-trace#Trace command', 'lat.md/roadmap#Roadmap'] }]);
  expect(r.recall).toBe(0.5);
  expect(r.perTarget[0]!.missing).toEqual(['lat.md/roadmap#Roadmap']);
});
