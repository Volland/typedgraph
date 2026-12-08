import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter, resolveTheme, THEME_NAMES } from '../src/colors.mjs';
import '../src/commands/index.mjs';

/** Runs tg in this repository with output that is not a terminal and FORCE_COLOR set, so color is on unless `--no-color` is passed. */
async function tg(...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd: process.cwd(), out: (t) => (out += t), err: (t) => (err += t), env: { FORCE_COLOR: '1' } });
  return { code, out, err };
}

// node:util styleText checks vitest's own stdout, which is not a terminal, so it needs FORCE_COLOR in the process too.
beforeEach(() => {
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
});
afterEach(() => void vi.unstubAllEnvs());

// @lat: [[tests/cli-core#Color themes#Monochrome theme]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Monochrome theme]] {level: unit}
it('styles the output with the monochrome theme and keeps the text of the default one', async () => {
  const mono = await tg('--theme', 'monochrome', 'ontology');
  const plain = await tg('ontology');
  expect(mono.code).toBe(0);
  const f = createFormatter(resolveTheme('monochrome'), true);
  expect(mono.out).toContain(`\n${f.nodeTypeHeading('Types')}\n`);
  expect(f.nodeTypeHeading('Types')).toBe('\x1b[1m\x1b[4mTypes\x1b[24m\x1b[22m');
  expect(mono.out).toContain(`  ${f.nodeType('Decision')}  `);
  expect(mono.out).not.toBe(plain.out);
  expect(stripVTControlCharacters(mono.out)).toBe(stripVTControlCharacters(plain.out));
  // The option may also follow the command.
  expect((await tg('ontology', '--theme', 'monochrome')).out).toBe(mono.out);
});

// @lat: [[tests/cli-core#Color themes#Unknown theme]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Unknown theme]] {level: unit}
it('rejects an unknown theme before the command runs', async () => {
  const r = await tg('check', '--theme', 'neon');
  expect(r.code).toBe(2);
  expect(r.out).toBe('');
  expect(r.err).toBe(`unknown theme "neon"; choose one of: ${THEME_NAMES.join(', ')}\n`);
});

// @lat: [[tests/cli-core#Color themes#Theme without color]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Theme without color]] {level: unit}
it('does not turn color on when --no-color turns it off', async () => {
  const r = await tg('--theme', 'monochrome', 'ontology', '--no-color');
  expect(r.code).toBe(0);
  expect(r.out).not.toMatch(/\x1b\[/);
});
