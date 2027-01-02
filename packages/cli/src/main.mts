import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { run } from './cli.mjs';
import { allowClosedPipe } from './closed-pipe.mjs';
import { askLine, checklist, select, type ChoiceItem } from './tui.mjs';
import { fetchLatestVersion } from './update.mjs';
import './commands/index.mjs';

allowClosedPipe(process.stdout);
allowClosedPipe(process.stderr);

const code = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (t) => void process.stdout.write(t),
  err: (t) => void process.stderr.write(t),
  env: process.env,
  isTTY: process.stdout.isTTY === true,
  stdin: () => {
    try {
      return readFileSync(0, 'utf8');
    } catch {
      return '';
    }
  },
  // Spec framework installers (`openspec init`, `specify init`, ...) run with the terminal attached, so their own prompts work;
  // their output goes to stderr so `tg init --json` still prints one document on stdout.
  // Asked only by init and upgrade, and only once they know a person is at a terminal or `--yes` was given.
  latestVersion: () => fetchLatestVersion(),
  exec: async (argv: string[], cwd: string) => spawnSync(argv[0]!, argv.slice(1), { cwd, stdio: [0, 2, 2], shell: process.platform === 'win32' }).status ?? 1,
  // Prompts exist only when a person is at a terminal, so scripts, CI and hooks never block.
  // This can be overridden with `--[no-]interactive` on the command line.
  interactive: process.stdin.isTTY && process.stdout.isTTY,
  ask: (q: string) => askLine(q),
  choose: (title: string, items: ChoiceItem[], options?: { color: boolean }) => checklist(title, items, options),
  select: (title: string, items: { id: string; label: string }[], options?: { color: boolean }) => select(title, items, options),
});
process.exitCode = code;
