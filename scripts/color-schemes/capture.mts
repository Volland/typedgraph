// Runs one tg command and prints its output as JSON segments, each styled run tagged with its style key.
// Bundled by generate.mjs with node:util swapped for shim-util.mjs inside colors.mts; not meant to run on its own.
// Usage of the bundle: node capture.mjs <tg args...>, in the folder tg should run in. It takes the place of tg,
// so make-fixtures.sh can build its fixtures with it; their output is then JSON, which the script discards.
import { run } from '../../packages/cli/src/cli.mjs';
import { DEFAULT_STYLE_OPTIONS, themes } from '../../packages/cli/src/colors.mjs';
import '../../packages/cli/src/commands/index.mjs';

// `--themes` prints the predefined themes as they ship (themes(): key, name, description and style options), for the
// page's built-in schemes and its list of keys. It must run before the keys are retagged below.
if (process.argv[2] === '--themes') {
  process.stdout.write(JSON.stringify(themes()));
  process.exit(0);
}

// Each key resolves to its own name behind a `=`, so the shim's tag says which key styled the run (aliases are lost on
// purpose). The bare name would read as an alias of the key itself, which resolveStyleOption rejects as a cycle.
for (const k of Object.keys(DEFAULT_STYLE_OPTIONS)) (DEFAULT_STYLE_OPTIONS as Record<string, unknown>)[k] = [`=${k}`];

let out = '';
const args = process.argv.slice(2);
await run(args, { cwd: process.cwd(), out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' } });
// Styled runs nest (fmt.optional(`--flag ${fmt.value('abc')}`)), so the tags are read with a stack of open keys.
// A segment is a stretch of text with one stack: `k` lists its keys, outermost first, and `n` says how many of
// the innermost ones begin a run there (left out when all of them do), so the page can count runs.
const segments: { t: string; k?: string[]; n?: number }[] = [];
const stack: string[] = [];
let opened = 0;
for (const m of out.matchAll(/\x01([^\x02]*)\x02|\x03|[^\x01\x03]+/g)) {
  if (m[1] !== undefined) { stack.push(m[1].replace(/^=/, '')); opened++; }
  else if (m[0] === '\x03') { stack.pop(); opened = Math.min(opened, stack.length); }
  else {
    const seg: (typeof segments)[number] = { t: m[0] };
    if (stack.length) seg.k = [...stack];
    if (stack.length && opened < stack.length) seg.n = opened;
    segments.push(seg);
    opened = 0;
  }
}
process.stdout.write(JSON.stringify(segments));
