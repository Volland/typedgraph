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
  let drawn = 0;
  const draw = () => {
    if (drawn) output.write(`\x1b[${drawn}A\x1b[0J`);
    const lines = [
      st('1', title),
      st('2', '↑/↓ move · space toggle · a all · enter confirm'),
      ...state.map((it, i) => `${i === cursor ? st('36', '❯') : ' '} ${it.checked ? st('32', '◉') : '◯'} ${it.label}`),
    ];
    output.write(`${lines.join('\n')}\n`);
    drawn = lines.length;
  };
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
        output.write(`\x1b[${drawn}A\x1b[0J${st('1', title)} ${picked.map((s) => s.label.split(/\s*[:(]/)[0]).join(', ') || '(none)'}\n`);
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
  let drawn = 0;
  const draw = () => {
    if (drawn) output.write(`\x1b[${drawn}A\x1b[0J`);
    const lines = [st('1', title), st('2', '↑/↓ move · enter pick'), ...items.map((it, i) => `${i === cursor ? st('36', '❯ ●') : '  ○'} ${it.label}`)];
    output.write(`${lines.join('\n')}\n`);
    drawn = lines.length;
  };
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
        output.write(`\x1b[${drawn}A\x1b[0J${st('1', title)} ${items[cursor]!.label.split(/\s+\(/)[0]}\n`);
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
