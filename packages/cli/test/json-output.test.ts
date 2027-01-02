import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commands, run, type Command, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-json-'));
  mkdirSync(join(dir, 'lat.md'));
  return dir;
}

function io(cwd: string): Io & { outs: string[]; errs: string[] } {
  const outs: string[] = [];
  const errs: string[] = [];
  return { cwd, out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {}, interactive: false, outs, errs };
}

/** Every command that runs, by its path after `tg` (`ontology` for its main command), with whether it takes `--json`. */
function runnable(cmds: readonly Command[], path: string[] = []): [string, boolean][] {
  return cmds.flatMap((c) => {
    const here = c.name ? [...path, c.name] : path;
    const subs = Object.values(c.subCommands ?? {});
    return [...(c.run ? [[here.join(' '), 'json' in (c.flags ?? {})] as [string, boolean]] : []), ...runnable(subs, here)];
  });
}

// @lat: [[tests/cli-core#Output and exit codes#No JSON output]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#No JSON output]] {level: integration}
it('takes --json on exactly the commands that print JSON, and rejects it on the others', async () => {
  const all = runnable(commands());
  expect(all.filter(([, json]) => json).map(([name]) => name).sort()).toEqual([
    'check', 'context', 'cypher', 'dashboard', 'drift', 'edges', 'expand', 'export', 'harvest', 'harvest dismiss', 'impact', 'init',
    'link', 'locate', 'migrate', 'ontology', 'ontology check', 'ontology cypher', 'ontology edgeTypes', 'ontology export', 'ontology files', 'ontology import', 'ontology types', 'okf check', 'record', 'refs', 'review', 'role list', 'role resolve', 'role show',
    'search', 'section', 'sessions enable', 'sessions index', 'sessions list', 'sessions prune',
    'sessions search', 'sessions show', 'sessions status', 'sync', 'trace', 'unlink', 'upgrade', 'validate',
  ].sort());
  expect(all.filter(([, json]) => !json).map(([name]) => name).sort()).toEqual([
    'completion bash', 'completion fish', 'completion powershell', 'completion sections', 'completion zsh', 'gen', 'help',
    'hook', 'hook claude PreToolUse', 'hook claude SessionEnd', 'hook claude SessionStart', 'hook claude Stop',
    'hook claude UserPromptSubmit', 'hook codex SessionEnd', 'hook codex SessionStart', 'hook cursor stop', 'import',
    'mcp', 'reindex', 'role agent',
  ].sort());
  const dir = project();
  const rejected: [string[], string][] = [
    [['import', 'elsewhere', '--json'], 'tg import'],
    [['gen', 'agents.md', '--json=minify'], 'tg gen'],
    [['completion', 'bash', '--json'], 'tg completion bash'],
  ];
  for (const [argv, name] of rejected) {
    const h = io(dir);
    expect(await run(argv, h), argv.join(' ')).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('')).toBe(`${name} does not print JSON; leave out --json\n`);
  }
  // Help offers --json only where it does something.
  const help = async (...argv: string[]) => {
    const h = io(dir);
    expect(await run([...argv, '--help'], h)).toBe(0);
    return h.outs.join('');
  };
  expect(await help('import')).not.toContain('--json');
  expect(await help('completion', 'bash')).not.toContain('--json');
  expect(await help('check')).toContain('--json[=<format>]');
  expect(await help()).not.toContain('--json');
});

// @lat: [[tests/cli-core#Output and exit codes#Conflicting output options]]
// @tg: verifies:: [[openspec:tg-cli#Output and exit codes#Conflicting output options]] {level: integration}
it('rejects --json beside a --format that is not JSON, or with another JSON layout, before the command does any work', async () => {
  const dir = project();
  const conflicts: [string[], string][] = [
    [['context', '--json', '--format', 'md'], 'md'],
    [['harvest', '--json=minify', '--format=md'], 'md'],
    [['drift', '--json', '--format', 'sarif'], 'sarif'],
    [['review', '--json', '--format', 'markdown', '--since', 'HEAD'], 'markdown'],
    [['validate', '--json', '--format', 'text'], 'text'],
  ];
  for (const [argv, format] of conflicts) {
    const h = io(dir);
    expect(await run(argv, h), argv.join(' ')).toBe(2);
    expect(h.outs).toEqual([]);
    expect(h.errs.join('')).toBe(`--json and --format ${format} ask for different output; give one of them\n`);
  }
  // A layout written after `--json=` must match one written after `--format json:`.
  const h = io(dir);
  expect(await run(['drift', '--json=minify', '--format', 'json:pretty'], h)).toBe(2);
  expect(h.outs).toEqual([]);
  expect(h.errs.join('')).toBe('--json=minify and --format json:pretty ask for different JSON layouts; give one of them\n');
});
