import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';

export interface PickerOptions {
  /** Style the title, hints and markers with ANSI colors; false prints them plain (`--no-color`, `NO_COLOR`). Defaults to true. */
  color?: boolean;
  input?: NodeJS.ReadStream;
  output?: NodeJS.WriteStream;
}

/** Wraps text in an SGR sequence when color is on, else returns it unchanged. Cursor movement is not styling and is never routed through this. */
const styler = (color: boolean) => (codes: string, text: string) => (color ? `\x1b[${codes}m${text}\x1b[0m` : text);

const SGR_ALL = /\x1b\[[0-9;]*m/g;

/** One option of a picker: its cursor and check marks, which may be styled, and its plain label. */
interface OptionLine {
  mark: string;
  label: string;
}

/**
 * Draws a picker over its last drawing. It counts the rows the terminal used, since a long label wraps, and moves up
 * by that many. With `shorten`, a list taller than the terminal gets one row per option, and only the options around
 * the cursor when even those do not fit: rows that scrolled off the top could be neither seen nor redrawn.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Interactive setup]]
function painter(output: NodeJS.WriteStream, { shorten }: { shorten: boolean }) {
  let last: string[] = [];
  // Output that is not a terminal has no size: nothing wraps and everything fits.
  const width = () => output.columns || Infinity;
  const rowsOf = (lines: string[]) => lines.reduce((n, l) => n + Math.max(1, Math.ceil([...l.replace(SGR_ALL, '')].length / width())), 0);
  const cut = (text: string, room: number) => ([...text].length > room ? `${[...text].slice(0, Math.max(0, room - 1)).join('')}…` : text);
  const clear = () => {
    if (last.length) output.write(`\x1b[${rowsOf(last)}A\x1b[0J`);
    last = [];
  };
  return {
    clear,
    draw(head: string[], options: OptionLine[], cursor: number) {
      let lines = [...head, ...options.map((o) => `${o.mark} ${o.label}`)];
      // The cursor waits on the row below the list.
      const height = (output.rows || Infinity) - 1;
      if (shorten && rowsOf(lines) > height) {
        const room = Math.max(1, height - rowsOf(head));
        const from = Math.max(0, Math.min(cursor - Math.floor(room / 2), options.length - room));
        lines = [...head, ...options.slice(from, from + room).map((o) => `${o.mark} ${cut(o.label, width() - [...o.mark.replace(SGR_ALL, '')].length - 1)}`)];
      }
      clear();
      output.write(`${lines.join('\n')}\n`);
      last = lines;
    },
  };
}

export interface ChoiceItem {
  id: string;
  label: string;
  checked: boolean;
}

/**
 * A terminal checklist: arrow keys (or j/k) move, space toggles, `a` toggles
 * all, Enter confirms. Returns the checked ids in list order. Ctrl+C restores
 * the terminal and exits with 130, as shells expect.
 */
export function checklist(title: string, items: ChoiceItem[], { color = true, input = process.stdin, output = process.stdout }: PickerOptions = {}): Promise<string[]> {
  const st = styler(color);
  const state = items.map((i) => ({ ...i }));
  let cursor = 0;
  const paint = painter(output, { shorten: true });
  const draw = () =>
    paint.draw(
      [st('1', title), st('2', '↑/↓ move · space toggle · a all · enter confirm')],
      state.map((it, i) => ({ mark: `${i === cursor ? st('36', '❯') : ' '} ${it.checked ? st('32', '◉') : '◯'}`, label: it.label })),
      cursor,
    );
  if (!input.isTTY) return Promise.reject(new Error('this question needs a terminal; run without --interactive'));
  return new Promise((resolve) => {
    emitKeypressEvents(input);
    const raw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    output.write('\x1b[?25l');
    const done = () => {
      input.off('keypress', onKey);
      input.setRawMode(raw);
      input.pause();
      output.write('\x1b[?25h');
    };
    const onKey = (_: string, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === 'c') {
        done();
        output.write('\n');
        process.exit(130);
      }
      if (key.name === 'up' || key.name === 'k') cursor = (cursor + state.length - 1) % state.length;
      else if (key.name === 'down' || key.name === 'j') cursor = (cursor + 1) % state.length;
      else if (key.name === 'space') state[cursor]!.checked = !state[cursor]!.checked;
      else if (key.name === 'a') {
        const all = state.every((s) => s.checked);
        for (const s of state) s.checked = !all;
      } else if (key.name === 'return' || key.name === 'enter') {
        done();
        const picked = state.filter((s) => s.checked);
        // Collapse the list into one summary line so the scrollback stays short.
        paint.clear();
        output.write(`${st('1', title)} ${picked.map((s) => s.label.split(/\s*[:(]| — /)[0]).join(', ') || '(none)'}\n`);
        resolve(picked.map((s) => s.id));
        return;
      }
      draw();
    };
    input.on('keypress', onKey);
    draw();
  });
}

/** A terminal single choice: arrow keys move, Enter picks; returns the picked id. Ctrl+C exits with 130. */
export function select(title: string, items: { id: string; label: string }[], { color = true, input = process.stdin, output = process.stdout }: PickerOptions = {}): Promise<string> {
  const st = styler(color);
  let cursor = 0;
  // Labels stay whole: an installer option shows the exact command a person agrees to.
  const paint = painter(output, { shorten: false });
  const draw = () => paint.draw([st('1', title), st('2', '↑/↓ move · enter pick')], items.map((it, i) => ({ mark: i === cursor ? st('36', '❯ ●') : '  ○', label: it.label })), cursor);
  if (!input.isTTY) return Promise.reject(new Error('this question needs a terminal; run without --interactive'));
  return new Promise((resolve) => {
    emitKeypressEvents(input);
    const raw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    output.write('\x1b[?25l');
    const done = () => {
      input.off('keypress', onKey);
      input.setRawMode(raw);
      input.pause();
      output.write('\x1b[?25h');
    };
    const onKey = (_: string, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === 'c') {
        done();
        output.write('\n');
        process.exit(130);
      }
      if (key.name === 'up' || key.name === 'k') cursor = (cursor + items.length - 1) % items.length;
      else if (key.name === 'down' || key.name === 'j') cursor = (cursor + 1) % items.length;
      else if (key.name === 'return' || key.name === 'enter') {
        done();
        paint.clear();
        output.write(`${st('1', title)} ${items[cursor]!.label.split(/\s+\(/)[0]}\n`);
        resolve(items[cursor]!.id);
        return;
      }
      draw();
    };
    input.on('keypress', onKey);
    draw();
  });
}

/** Ask one line of text. */
export async function askLine(question: string, input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stdout): Promise<string> {
  const rl = createInterface({ input, output });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}
