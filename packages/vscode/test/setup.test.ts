import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run, type Io } from '../../cli/src/cli.mjs';
import '../../cli/src/commands/index.mjs';
import { needsSetup, runSetup, SETUP_FILES, setupCommand } from '../src/setup';

function deps(hasTg: boolean, answer: boolean) {
  const calls = { confirmed: [] as { files: readonly string[]; command: string }[], ran: [] as string[] };
  return {
    calls,
    deps: {
      hasGlobalTg: () => hasTg,
      confirm: async (files: readonly string[], command: string) => {
        expect(calls.ran).toEqual([]);
        calls.confirmed.push({ files, command });
        return answer;
      },
      runInTerminal: (c: string) => void calls.ran.push(c),
    },
  };
}

// @tg: verifies:: [[tests/vscode-extension#Set up Typed Graph#Confirmation first]] {since: "2026-10-04", level: unit}
// @lat: [[tests/vscode-extension#Set up Typed Graph#Confirmation first]]
// @tg: verifies:: [[openspec:vscode-extension#Set up Typed Graph#Confirmation first]]
it('lists the files before running anything and runs nothing when declined', async () => {
  const yes = deps(true, true);
  expect(await runSetup(yes.deps)).toBe(true);
  expect(yes.calls.confirmed[0]!.files).toEqual(SETUP_FILES);
  expect(yes.calls.ran).toEqual(['tg init --write']);
  const no = deps(true, false);
  expect(await runSetup(no.deps)).toBe(false);
  expect(no.calls.confirmed).toHaveLength(1);
  expect(no.calls.ran).toEqual([]);
});

// @tg: verifies:: [[tests/vscode-extension#Set up Typed Graph#Global tg preferred]] {since: "2026-10-04", level: unit}
// @lat: [[tests/vscode-extension#Set up Typed Graph#Global tg preferred]]
// @tg: verifies:: [[openspec:vscode-extension#Set up Typed Graph#Global tg preferred]]
it('uses a global tg when present and npx otherwise', () => {
  expect(setupCommand(true)).toBe('tg init --write');
  expect(setupCommand(false)).toBe('npx @typedgraph/cli init --write');
});

// @tg: verifies:: [[tests/vscode-extension#Set up Typed Graph#File list matches the CLI]] {since: "2026-10-04", level: unit}
// @lat: [[tests/vscode-extension#Set up Typed Graph#File list matches the CLI]]
it('lists exactly the files tg init plans for a fresh project', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tgvs-init-'));
  let out = '';
  const io: Io = { cwd: dir, out: (t) => (out += t), err: () => {}, env: {}, stdin: () => '' };
  expect(await run(['init', '--json', '--dry-run'], io)).toBe(0);
  const planned = (JSON.parse(out) as { changes: { path: string }[] }).changes.map((c) => c.path).sort();
  expect(planned).toEqual([...SETUP_FILES].sort());
  expect(readdirSync(dir)).toEqual([]);
});

// @tg: verifies:: [[tests/vscode-extension#Set up Typed Graph#Detects finished setup]] {since: "2026-10-04", level: unit}
// @lat: [[tests/vscode-extension#Set up Typed Graph#Detects finished setup]]
it('needs setup without lat.md or a tg block and not with both', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tgvs-need-'));
  expect(needsSetup(dir)).toBe(true);
  mkdirSync(join(dir, 'lat.md'));
  expect(needsSetup(dir)).toBe(true);
  writeFileSync(join(dir, 'CLAUDE.md'), '%% lat:begin %%\nold\n%% lat:end %%\n');
  expect(needsSetup(dir)).toBe(true);
  writeFileSync(join(dir, 'CLAUDE.md'), `${readFileSync(join(dir, 'CLAUDE.md'), 'utf8')}\n%% tg:begin %%\nx\n%% tg:end %%\n`);
  expect(needsSetup(dir)).toBe(false);
});

// @tg: verifies:: [[tests/vscode-extension#Set up Typed Graph#tg.md counts as set up]] {since: "2026-10-14", level: unit}
// @lat: [[tests/vscode-extension#Set up Typed Graph#tg.md counts as set up]]
// @tg: verifies:: [[openspec:vscode-extension#Set up Typed Graph#tg.md counts as set up]]
it('treats a tg.md docs folder with a tg block as set up', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tgvs-tgmd-'));
  mkdirSync(join(dir, 'tg.md'));
  expect(needsSetup(dir)).toBe(true);
  writeFileSync(join(dir, 'CLAUDE.md'), '%% tg:begin %%\nx\n%% tg:end %%\n');
  expect(needsSetup(dir)).toBe(false);
});
