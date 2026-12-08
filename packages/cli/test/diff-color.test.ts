import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter, DEFAULT_STYLE_OPTIONS } from '../src/colors.mjs';
import { unifiedDiff } from '../src/diff.mjs';
import '../src/commands/index.mjs';

const color = (open: number, close: number) => (text: string) => `\x1b[${open}m${text}\x1b[${close}m`;
const [bold, green, red, cyan] = [color(1, 22), color(32, 39), color(31, 39), color(36, 39)];

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-diff-color-'));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  return dir;
}

/** Runs tg with output that is not a terminal and FORCE_COLOR set, so color is on unless `--no-color` is passed. */
async function tg(cwd: string, ...args: string[]) {
  let out = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' } });
  return { code, out };
}

// node:util styleText checks vitest's own stdout, which is not a terminal, so it needs FORCE_COLOR in the process too.
beforeEach(() => {
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
});
afterEach(() => void vi.unstubAllEnvs());

// @lat: [[tests/cli-core#Colored diffs#Diff lines]]
// @tg: verifies:: [[openspec:tg-cli#Colored diffs#Diff lines]] {level: unit}
it('colors headers, added and removed lines and hunk breaks, and strips to the plain diff', () => {
  const before = ['keep 1', 'old', ...Array.from({ length: 10 }, (_, i) => `same ${i}`), 'gone'].join('\n');
  const after = ['keep 1', 'new', ...Array.from({ length: 10 }, (_, i) => `same ${i}`)].join('\n');
  const plain = unifiedDiff('a.md', before, after);
  const colored = unifiedDiff('a.md', before, after, createFormatter(DEFAULT_STYLE_OPTIONS, true));
  expect(plain).not.toMatch(/\x1b\[/);
  expect(stripVTControlCharacters(colored)).toBe(plain);
  expect(colored.split('\n').slice(0, 2)).toEqual([bold('--- a/a.md'), bold('+++ b/a.md')]);
  expect(colored).toContain(`\n${red('-old')}\n${green('+new')}\n`);
  expect(colored).toContain(`\n${cyan('@@')}\n`);
  expect(colored).toContain(`\n${red('-gone')}`);
  expect(colored).toContain('\n same 0\n');
  // Without color the formatter changes nothing.
  expect(unifiedDiff('a.md', before, after, createFormatter(DEFAULT_STYLE_OPTIONS, false))).toBe(plain);
});

// @lat: [[tests/cli-core#Colored diffs#Dry runs]]
// @tg: verifies:: [[openspec:tg-cli#Colored diffs#Dry runs]] {level: unit}
it('colors the diffs of init --dry-run and migrate --dry-run, and strips to the --no-color text', async () => {
  const fresh = folder({ 'CLAUDE.md': '# Notes\n' });
  const init = await tg(fresh, 'init', '--agent', 'claude', '--dry-run');
  const initPlain = await tg(fresh, 'init', '--agent', 'claude', '--dry-run', '--no-color');
  expect(init.code).toBe(0);
  expect(initPlain.out).not.toMatch(/\x1b\[/);
  expect(stripVTControlCharacters(init.out)).toBe(initPlain.out);
  expect(init.out).toContain(`${bold('--- a/CLAUDE.md')}\n${bold('+++ b/CLAUDE.md')}\n # Notes\n`);
  expect(init.out).toContain(green('+%% tg:begin %%'));

  const lat = folder({
    'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[decisions]] — decisions\n',
    'lat.md/decisions.md': '# Decisions\n\nChoices.\n\n## Tokens\n\nShort-lived, see [[decisions#Gateway]].\n\n## Gateway\n\nStateless.\n',
  });
  const migrate = await tg(lat, 'migrate', '--dry-run');
  const migratePlain = await tg(lat, 'migrate', '--dry-run', '--no-color');
  expect(migrate.code).toBe(migratePlain.code);
  expect(stripVTControlCharacters(migrate.out)).toBe(migratePlain.out);
  expect(migrate.out).toContain(bold('+++ b/lat.md/decisions.md'));
  expect(migrate.out).toMatch(/\x1b\[32m\+/);
});
