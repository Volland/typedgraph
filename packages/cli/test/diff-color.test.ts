import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter } from '../src/colors.mjs';
import { unifiedDiff } from '../src/diff.mjs';
import '../src/commands/index.mjs';
import { TEST_STYLE_OPTIONS, useTestTheme } from './support/test-theme.js';

// The fixed test palette, also the default theme of the commands run here, so a change to a shipped theme does not
// break these tests. It leaves context lines (diffUnchanged) plain.
const diffStyles = TEST_STYLE_OPTIONS;
useTestTheme();
const fmt = createFormatter(diffStyles, true);
const [header, added, removed, hunk] = [fmt.diffHeader, fmt.diffAdded, fmt.diffRemoved, fmt.diffHunk];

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
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' }, interactive: false });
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
  const colored = unifiedDiff('a.md', before, after, createFormatter(diffStyles, true));
  expect(plain).not.toMatch(/\x1b\[/);
  expect(stripVTControlCharacters(colored)).toBe(plain);
  expect(colored.split('\n').slice(0, 2)).toEqual([header('--- a/a.md'), header('+++ b/a.md')]);
  expect(colored).toContain(`\n${removed('-old')}\n${added('+new')}\n`);
  expect(colored).toContain(`\n${hunk('@@')}\n`);
  expect(colored).toContain(`\n${removed('-gone')}`);
  expect(colored).toContain('\n same 0\n');
  // Context lines take diffUnchanged, plain in this palette; a theme that sets it styles only them.
  const dimmed = unifiedDiff('a.md', before, after, createFormatter({ ...diffStyles, diffUnchanged: ['dim'] }, true));
  expect(dimmed).toContain('\n\x1b[2m same 0\x1b[22m\n');
  expect(dimmed).toContain(`\n${removed('-old')}\n${added('+new')}\n`);
  expect(stripVTControlCharacters(dimmed)).toBe(plain);
  // Without color the formatter changes nothing.
  expect(unifiedDiff('a.md', before, after, createFormatter(diffStyles, false))).toBe(plain);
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
  expect(init.out).toContain(`${header('--- a/CLAUDE.md')}\n${header('+++ b/CLAUDE.md')}\n # Notes\n`);
  expect(init.out).toContain(added('+%% tg:begin %%'));

  const lat = folder({
    'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[decisions]] — decisions\n',
    'lat.md/decisions.md': '# Decisions\n\nChoices.\n\n## Tokens\n\nShort-lived, see [[decisions#Gateway]].\n\n## Gateway\n\nStateless.\n',
  });
  const migrate = await tg(lat, 'migrate', '--dry-run');
  const migratePlain = await tg(lat, 'migrate', '--dry-run', '--no-color');
  expect(migrate.code).toBe(migratePlain.code);
  expect(stripVTControlCharacters(migrate.out)).toBe(migratePlain.out);
  expect(migrate.out).toContain(header('+++ b/lat.md/decisions.md'));
  expect(migrate.out).toContain(added('+type: Decision'));
});
