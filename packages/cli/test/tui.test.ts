import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';
import { expect, it } from 'vitest';
import { run, type Io } from '../src/cli.mjs';
import '../src/commands/index.mjs';
import { checklist, select } from '../src/tui.mjs';

/** SGR sequences: colors and text styles, as opposed to cursor movement. */
const SGR = /\x1b\[[0-9;]*m/;

/** A fake terminal: keys typed into `input`, everything drawn collected from `output`. */
function terminal() {
  const input = Object.assign(new PassThrough(), { isRaw: false, isTTY: true, setRawMode(this: { isRaw: boolean }, on: boolean) { this.isRaw = on; return this; } });
  const output = new PassThrough();
  let drawn = '';
  output.on('data', (d: Buffer) => (drawn += d.toString()));
  return { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, drawn: () => drawn, press: (s: string) => input.write(s) };
}

// @lat: [[tests/cli-core#Color opt-out#Picker without color]]
// @tg: verifies:: [[openspec:tg-cli#Color opt-out#Interactive picker]] {level: unit}
it('draws the checklist and single choice without color codes when color is off, and with them when on', async () => {
  for (const color of [false, true]) {
    const t = terminal();
    const picked = checklist('Coding agents to set up', [{ id: 'claude', label: 'Claude Code', checked: true }, { id: 'codex', label: 'Codex', checked: false }], { color, input: t.input, output: t.output });
    t.press(' ');
    t.press('\r');
    expect(await picked).toEqual([]);
    expect(SGR.test(t.drawn())).toBe(color);
    expect(t.drawn()).toContain('Coding agents to set up');

    const s = terminal();
    const one = select('Docs folder to create', [{ id: 'lat.md', label: 'lat.md/' }, { id: 'tg.md', label: 'tg.md/' }], { color, input: s.input, output: s.output });
    s.press('\x1b[B');
    s.press('\r');
    expect(await one).toBe('tg.md');
    expect(SGR.test(s.drawn())).toBe(color);
    // Redrawing still moves the cursor, which is not color.
    expect(s.drawn()).toContain('\x1b[?25l');
  }
});

/** The rows a terminal of this size shows after `text`, with wrapping, scrolling, cursor-up and clear-below. */
function screen(text: string, columns: number, rows: number): string[] {
  const grid = Array.from({ length: rows }, () => '');
  let row = 0;
  const newline = () => (row === rows - 1 ? (grid.shift(), grid.push('')) : row++);
  for (const m of text.matchAll(/\x1b\[([?0-9;]*)([A-Za-z])|(\n)|([^\x1b\n])/gu)) {
    if (m[2] === 'A') row = Math.max(0, row - Number(m[1]));
    else if (m[2] === 'J') grid.fill('', row);
    else if (m[3]) newline();
    else if (m[4]) {
      if ([...grid[row]!].length === columns) newline();
      grid[row] += m[4];
    }
  }
  return grid.map((l) => l.trimEnd()).filter(Boolean);
}

const LONG = ['OpenSpec', 'Spec Kit', 'Kiro', 'BMAD', 'GSD', 'OpenFlow', 'ADRs'].map((name) => ({ id: name, label: `${name} — ${'words that wrap '.repeat(6)}`, checked: false }));

/** Move down `moves` times in a checklist of long labels and return the screen. */
function movedChecklist(columns: number, rows: number, moves: number): string[] {
  const t = terminal();
  Object.assign(t.output, { columns, rows });
  void checklist('Spec frameworks to use', LONG, { color: true, input: t.input, output: t.output });
  for (let i = 0; i < moves; i++) t.input.emit('keypress', '', { name: 'down' });
  t.output.read();
  return screen(t.drawn(), columns, rows);
}

// @lat: [[tests/cli-core#Picker size#Wrapped options redraw in place]]
// @tg: verifies:: [[openspec:tg-agent-integration#Interactive setup#Long options in a narrow terminal]] {level: unit}
it('redraws wrapped options in place', () => {
  const shown = movedChecklist(80, 40, 5);
  expect(shown.filter((l) => l.includes('Spec frameworks to use'))).toHaveLength(1);
  for (const { id } of LONG) expect(shown.filter((l) => l.includes(`◯ ${id} —`))).toHaveLength(1);
  expect(shown.find((l) => l.startsWith('❯'))).toContain('OpenFlow');
  expect(shown.join('')).not.toContain('…');
});

// @lat: [[tests/cli-core#Picker size#Every option shows in a short terminal]]
// @tg: verifies:: [[openspec:tg-agent-integration#Interactive setup#Long options in a narrow terminal]] {level: unit}
it('shortens options to one row when the list is taller than the terminal', () => {
  for (const moves of [0, 5]) {
    const shown = movedChecklist(80, 12, moves);
    expect(shown).toHaveLength(9);
    expect(shown[2]).toMatch(/OpenSpec — .*…$/);
    expect(shown[7]).toContain('OpenFlow');
  }
});

// @lat: [[tests/cli-core#Picker size#Options scroll with the cursor]]
// @tg: verifies:: [[openspec:tg-agent-integration#Interactive setup#Terminal shorter than the list]] {level: unit}
it('shows the options around the cursor when not even one row each fits', () => {
  for (let moves = 0; moves < LONG.length; moves++) {
    const shown = movedChecklist(80, 7, moves);
    expect(shown[0]).toBe('Spec frameworks to use');
    expect(shown).toHaveLength(6);
    expect(shown.find((l) => l.startsWith('❯'))).toContain(LONG[moves]!.id);
  }
});

/** The color setting `tg init` hands its pickers, for these arguments and environment, in a terminal that supports color unless `isTTY` is false. */
async function pickerColor(args: string[], env: Record<string, string | undefined>, isTTY = true) {
  const seen: (boolean | undefined)[] = [];
  const io: Io = {
    cwd: mkdtempSync(join(tmpdir(), 'tg-color-')),
    out: () => {},
    err: () => {},
    env: { TERM: 'xterm-256color', ...env },
    isTTY,
    interactive: true,
    stdin: () => '',
    choose: async (_, items, options) => (seen.push(options?.color), items.filter((i) => i.checked).map((i) => i.id)),
    select: async (_, items, options) => (seen.push(options?.color), items[0]!.id),
    ask: async () => '',
  };
  expect(await run(['init', ...args], io)).toBe(0);
  expect(seen.length).toBeGreaterThan(0);
  const colors = new Set(seen);
  expect(colors.size).toBe(1);
  return [...colors][0];
}

// @lat: [[tests/cli-core#Color opt-out#Pickers get the color setting]]
it('passes the command color setting to the pickers', async () => {
  expect(await pickerColor([], {})).toBe(true);
  expect(await pickerColor([], {}, false)).toBe(false);
  expect(await pickerColor([], { FORCE_COLOR: '1' }, false)).toBe(true);
});

// @lat: [[tests/cli-core#Color opt-out#No-color flag]]
// @tg: verifies:: [[openspec:tg-cli#Color opt-out#--no-color flag]] {level: unit}
it('turns color off under --no-color', async () => {
  expect(await pickerColor(['--no-color'], {})).toBe(false);
});

// @lat: [[tests/cli-core#Color override#Last color option wins]]
// @tg: verifies:: [[openspec:tg-cli#Color override#Last color option wins]] {level: unit}
it('lets the color option written last win, whatever the terminal and environment', async () => {
  for (const [isTTY, env] of [[true, {}], [false, {}], [true, { NO_COLOR: '1' }], [false, { FORCE_COLOR: '1' }]] as const) {
    expect(await pickerColor(['--color', '--no-color'], env, isTTY)).toBe(false);
    expect(await pickerColor(['--no-color', '--color'], env, isTTY)).toBe(true);
    expect(await pickerColor(['--color'], env, isTTY)).toBe(true);
  }
});

// @lat: [[tests/cli-core#Color opt-out#NO_COLOR set]]
// @tg: verifies:: [[openspec:tg-cli#Color opt-out#NO_COLOR set]] {level: unit}
it('turns color off when NO_COLOR has a value', async () => {
  expect(await pickerColor([], { NO_COLOR: '1' })).toBe(false);
  expect(await pickerColor([], { NO_COLOR: 'false' })).toBe(false);
});

// @lat: [[tests/cli-core#Color opt-out#NO_COLOR empty]]
// @tg: verifies:: [[openspec:tg-cli#Color opt-out#NO_COLOR empty]] {level: unit}
it('turns color off when NO_COLOR is empty', async () => {
  expect(await pickerColor([], { NO_COLOR: '' })).toBe(false);
});

// @lat: [[tests/cli-core#Color opt-out#Picker frame in the color preview]]
it.skipIf(!process.allowedNodeEnvironmentFlags.has('--experimental-strip-types'))('draws the checklist frame of the color preview page', () => {
  const root = join(import.meta.dirname, '..', '..', '..');
  const args = ['--experimental-strip-types', '--no-warnings', join(root, 'scripts/color-preview/picker.mjs'), join(root, 'packages/cli/src/tui.mts')];
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  expect(r.stderr).toBe('');
  expect(r.status).toBe(0);
  expect(SGR.test(r.stdout)).toBe(true);
  expect(stripVTControlCharacters(r.stdout)).toContain('  ◉ Claude Code\n❯ ◯ Cursor\n  ◉ Codex\n  ◯ OpenCode');
});
