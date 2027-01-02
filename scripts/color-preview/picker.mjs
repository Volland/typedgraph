// Draws one frame of the tg init agent checklist into a fake terminal and prints it (used by render.mjs).
// Usage: node --experimental-strip-types picker.mjs <path to packages/cli/src/tui.mts>
import { resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { pathToFileURL } from 'node:url';
const { checklist } = await import(pathToFileURL(resolve(process.argv[2])).href);
const input = Object.assign(new PassThrough(), { isRaw: false, isTTY: true, setRawMode(on) { this.isRaw = on; return this; } });
const output = new PassThrough();
let drawn = '';
output.on('data', (d) => (drawn += d));
const done = checklist('Coding agents to set up', [
  { id: 'claude', label: 'Claude Code', checked: true },
  { id: 'cursor', label: 'Cursor', checked: false },
  { id: 'codex', label: 'Codex', checked: true },
  { id: 'opencode', label: 'OpenCode', checked: false },
], { color: true, input, output });
input.write('\x1b[B');
await new Promise((r) => setTimeout(r, 20));
const frame = drawn;
input.write('\r');
await done;
// Keep only the last full frame, without cursor movement codes.
const last = frame.split(/\x1b\[\d+A\x1b\[0J/).at(-1);
process.stdout.write(last.replace(/\x1b\[\?25[lh]/g, ''));
