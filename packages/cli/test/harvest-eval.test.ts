import { appendFileSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { evaluateHarvest, plantedSecrets, setupHarvestProject } from '../../../eval/harvest/evaluate.mjs';

const root = join(import.meta.dirname, '../../..');
const made: string[] = [];
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const setup = async (config: object = {}) => {
  const p = await setupHarvestProject(config);
  made.push(dirname(dirname(p.root)));
  return p;
};

// @lat: [[tests/tg-harvest#Harvest evaluation]]
it('keeps harvest recall and precision at or above the recorded baseline, with no planted secret in the cache', async () => {
  const baseline = JSON.parse(readFileSync(join(root, 'eval/harvest/baseline.json'), 'utf8')) as { recall: number; precision: number };
  const p = await setup();
  const r = evaluateHarvest(p.root);
  // A drop means a detector lost or invented a candidate: fix it, or relabel eval/harvest/expected.json and the baseline.
  console.log(
    `harvest recall ${r.recall.toFixed(3)} (baseline ${baseline.recall}), precision ${r.precision.toFixed(3)} (baseline ${baseline.precision})` +
      r.missing.map((m) => `\n  missing ${m.detector} ${m.session}`).join('') +
      r.unexpected.map((u) => `\n  unexpected ${u.detector} ${u.anchor}`).join(''),
  );
  expect(r.leaks).toEqual([]);
  expect(Number(r.recall.toFixed(3))).toBeGreaterThanOrEqual(baseline.recall);
  expect(Number(r.precision.toFixed(3))).toBeGreaterThanOrEqual(baseline.precision);
}, 60_000);

// @tg: verifies:: [[openspec:tg-harvest#Harvest evaluation#Precision regression]]
it('reports lower precision when the phrase detector fires on every turn', async () => {
  const baseline = JSON.parse(readFileSync(join(root, 'eval/harvest/baseline.json'), 'utf8')) as { precision: number };
  const p = await setup({ phrases: { phrase: ['the', 'a', 'to'] } });
  const r = evaluateHarvest(p.root);
  expect(r.unexpected.some((u) => u.detector === 'phrase')).toBe(true);
  expect(r.precision).toBeLessThan(baseline.precision);
}, 60_000);

// @tg: verifies:: [[openspec:tg-harvest#Harvest evaluation#Secret leak caught]]
it('names the kind of a planted secret that reaches the cache', async () => {
  const p = await setup();
  const dir = join(p.root, '.tg/sessions/claude');
  appendFileSync(join(dir, readdirSync(dir)[0]!), `${JSON.stringify({ n: 99, text: plantedSecrets()['github-token'] })}\n`);
  expect(evaluateHarvest(p.root).leaks).toEqual(['github-token']);
}, 60_000);
