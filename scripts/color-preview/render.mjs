// Runs the tg commands that gained color on the fixtures and renders their ANSI output as one HTML page.
// Usage (from the repository root): node scripts/color-preview/render.mjs . <fixtures> <out.html>
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { inspect, styleText } from 'node:util';

const [repo, fixtures, outFile] = process.argv.slice(2).map((p) => resolve(p));
const tg = join(repo, 'packages/cli/dist/tg.mjs');
// FORCE_COLOR colors output that is not a terminal; NO_COLOR is dropped so a stray one cannot turn it off.
const env = { ...process.env, FORCE_COLOR: '1', TERM: 'xterm-256color' };
delete env.NO_COLOR;

function capture(cwd, args) {
  if (!existsSync(cwd)) throw new Error(`fixture folder ${cwd} is missing; run make-fixtures.sh first`);
  try {
    return { out: execFileSync('node', [tg, ...args], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), code: 0 };
  } catch (e) {
    return { out: `${e.stdout ?? ''}${e.stderr ?? ''}`, code: e.status ?? 2 };
  }
}

const picker = () => ({
  out: execFileSync('node', ['--experimental-strip-types', '--no-warnings', join(import.meta.dirname, 'picker.mjs'), join(repo, 'packages/cli/src/tui.mts')], { encoding: 'utf8' }),
  code: null,
});

/**
 * Every format node:util styleText knows, each written in itself, plus hex colors: a check that the page renders
 * the whole styleText syntax. Before Node 26.1 styleText rejects hex, so those samples are built by hand with the
 * 24-bit sequence it emits.
 */
function styleTextFormats() {
  const say = (formats, text = [].concat(formats).join(' ')) => styleText(formats, text, { validateStream: false });
  // 'none' (a no-op since Node 22.17) is not in inspect.colors; show it where styleText takes it.
  const names = [...(() => { try { say('none'); return ['none']; } catch { return []; } })(), ...Object.keys(inspect.colors)];
  const groups = [
    ['modifiers', names.filter((n) => !/^(bg)?(black|red|green|yellow|blue|magenta|cyan|white|gray)/i.test(n))],
    ['colors', names.filter((n) => /^(black|red|green|yellow|blue|magenta|cyan|white|gray)$/.test(n))],
    ['bright colors', names.filter((n) => /^[a-z]+Bright$/.test(n))],
    ['backgrounds', names.filter((n) => /^bg(Black|Red|Green|Yellow|Blue|Magenta|Cyan|White|Gray)$/.test(n))],
    ['bright backgrounds', names.filter((n) => /^bg\w+Bright$/.test(n))],
  ];
  // Seven per line keeps the widest group inside the card.
  const lines = groups.flatMap(([title, list]) => Array.from({ length: Math.ceil(list.length / 7) }, (_, i) => `${(i ? '' : title).padEnd(19)}${list.slice(i * 7, i * 7 + 7).map((n) => say(n)).join('  ')}`));
  lines.push(`${'combined'.padEnd(19)}${[['bold', 'underline'], ['italic', 'cyan'], ['inverse', 'green'], ['dim', 'strikethrough'], ['bold', 'bgBlue', 'whiteBright']].map((f) => say(f)).join('  ')}`);
  const hex = ['#ff8800', '#3c9', '#c792ea', ['bold', '#7aa2f7'], ['underline', '#f07178']].map((f) => {
    const text = [].concat(f).join(' ');
    try { return say(f, text); } catch {
      const [r, g, b] = [].concat(f).find((x) => x.startsWith('#')).slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3').match(/../g).map((h) => parseInt(h, 16));
      const rest = [].concat(f).filter((x) => !x.startsWith('#'));
      const colored = `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`;
      return rest.length ? say(rest, colored) : colored;
    }
  });
  lines.push(`${'hex'.padEnd(19)}${hex.join('  ')}`);
  return { out: `${lines.join('\n')}\n`, code: null };
}

const runs = [
  { title: 'tg check', where: 'project', note: 'Broken links and a missing index entry: gray locations, cyan links, red error count.', ...capture(join(fixtures, 'project'), ['check']) },
  { title: 'tg check', where: 'typedgraph repository', note: 'A clean project: gray scan summary, green success line.', ...capture(repo, ['check']) },
  { title: 'tg ontology check', where: 'project', note: 'Wrong endpoint type, a value the property does not allow, an undeclared edge with a suggestion and an undeclared property: edges, types, properties, values and paths in their own colors.', ...capture(join(fixtures, 'project'), ['ontology', 'check']) },
  { title: 'tg ontology check', where: 'typedgraph repository', note: 'No findings: green success line.', ...capture(repo, ['ontology', 'check']) },
  { title: 'tg validate', where: 'vault', note: 'Red error and yellow warnings, gray codes, red summary because there is an error.', ...capture(join(fixtures, 'vault'), ['validate']) },
  { title: 'tg okf check', where: 'okf bundle', note: 'One conformance error and two warnings: red and yellow counts.', ...capture(join(fixtures, 'okf'), ['okf', 'check']) },
  { title: 'tg trace', where: 'traced project', note: 'Green ticks and titles for implemented and verified, red crosses, titles and gaps, yellow pending and removed requirements, a gray retired ADR with its title, gray locations, bold headers and totals.', ...capture(join(fixtures, 'trace'), ['trace']) },
  { title: 'tg migrate --dry-run --no-setup', where: 'plain lat.md project', note: 'The migration diff: bold file headers, green added lines, cyan hunk breaks.', ...capture(join(fixtures, 'lat'), ['migrate', '--dry-run', '--no-setup']) },
  { title: 'tg upgrade --dry-run', where: 'initialized project', note: 'A local edit to a skill file that the upgrade would undo: red removed lines.', ...capture(join(fixtures, 'upgrade'), ['upgrade', '--dry-run']) },
  { title: 'tg init --agent claude --dry-run', where: 'folder with a CLAUDE.md', note: 'Every file init would write; CLAUDE.md keeps its own lines as context and gains the tg block in green.', ...capture(join(fixtures, 'fresh'), ['init', '--agent', 'claude', '--dry-run']) },
  { title: 'tg init (agent picker)', where: 'interactive terminal', note: 'One frame of the checklist, cursor on Cursor: bold title, dim hints, cyan cursor, green ticks.', ...picker() },
  { title: 'tg ontology', where: 'project', note: 'The ontology listing, the first command that used the formatter.', ...capture(join(fixtures, 'project'), ['ontology']) },
  { title: 'tg help', where: 'typedgraph repository', note: 'The overview from the help command: headings, command names, flags, placeholders, optional brackets and descriptions in their own styles.', ...capture(repo, ['help']) },
  { title: 'tg ontology --help', where: 'typedgraph repository', note: 'Help of a command with sub-commands, arguments and options, through the --help option rather than the help command.', ...capture(repo, ['ontology', '--help']) },
  { title: 'styleText formats (reference)', where: 'node:util', note: 'Every styleText format written in itself, and hex colors (#rgb, #rrggbb; Node 26.1+, built by hand before that), to check that this page renders the full syntax.', ...styleTextFormats() },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The 16 terminal colors as CSS variables (set in the page's style): 0-7 normal, 8-15 bright (8 is gray).
const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
const PALETTE = [...ANSI, ...ANSI.map((c) => `${c}-bright`)].map((c) => `var(--${c})`);

/** CSS color of xterm 256-color index `n`: the 16 palette colors, a 6×6×6 cube, then 24 grays. */
function color256(n) {
  if (n < 16) return PALETTE[n];
  if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
  const [r, g, b] = [Math.floor((n - 16) / 36), Math.floor((n - 16) / 6) % 6, (n - 16) % 6].map((v) => (v ? 55 + v * 40 : 0));
  return `rgb(${r},${g},${b})`;
}

const plain = () => ({ fg: null, bg: null, bold: false, dim: false, italic: false, underline: 0, blink: false, inverse: false, hidden: false, strike: false, framed: false, overline: false });

/**
 * Applies the codes of one SGR sequence to `state`. Covers every code node:util styleText emits (its
 * util.inspect.colors formats, and the 24-bit `38;2;r;g;b` of #rrggbb colors from Node 26.1), plus 256 colors.
 */
function applySgr(state, codes) {
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    if (c === 0) Object.assign(state, plain());
    else if (c === 1) state.bold = true;
    else if (c === 2) state.dim = true;
    else if (c === 3) state.italic = true;
    else if (c === 4) state.underline = 1;
    else if (c === 5 || c === 6) state.blink = true;
    else if (c === 7) state.inverse = true;
    else if (c === 8) state.hidden = true;
    else if (c === 9) state.strike = true;
    else if (c === 21) state.underline = 2;
    else if (c === 22) state.bold = state.dim = false;
    else if (c === 23) state.italic = false;
    else if (c === 24) state.underline = 0;
    else if (c === 25) state.blink = false;
    else if (c === 27) state.inverse = false;
    else if (c === 28) state.hidden = false;
    else if (c === 29) state.strike = false;
    else if (c >= 30 && c <= 37) state.fg = PALETTE[c - 30];
    else if (c >= 90 && c <= 97) state.fg = PALETTE[c - 90 + 8];
    else if (c >= 40 && c <= 47) state.bg = PALETTE[c - 40];
    else if (c >= 100 && c <= 107) state.bg = PALETTE[c - 100 + 8];
    else if (c === 39) state.fg = null;
    else if (c === 49) state.bg = null;
    else if (c === 38 || c === 48) {
      const key = c === 38 ? 'fg' : 'bg';
      if (codes[i + 1] === 5) { state[key] = color256(codes[i + 2] ?? 0); i += 2; }
      else if (codes[i + 1] === 2) { state[key] = `rgb(${codes.slice(i + 2, i + 5).map((v) => v ?? 0).join(',')})`; i += 4; }
    }
    else if (c === 51 || c === 52) state.framed = true;
    else if (c === 54) state.framed = false;
    else if (c === 53) state.overline = true;
    else if (c === 55) state.overline = false;
  }
}

/** Inline CSS for a state, or '' when it is the terminal's plain text. */
function stateCss(s) {
  let fg = s.fg, bg = s.bg;
  if (s.inverse) [fg, bg] = [bg ?? 'var(--term)', fg ?? 'var(--term-text)'];
  const out = [];
  if (fg) out.push(`color:${fg}`);
  if (bg) out.push(`background:${bg}`);
  if (s.bold) out.push('font-weight:700');
  if (s.dim) out.push('opacity:.6');
  if (s.italic) out.push('font-style:italic');
  const deco = [s.underline ? 'underline' : '', s.strike ? 'line-through' : '', s.overline ? 'overline' : ''].filter(Boolean);
  if (deco.length) out.push(`text-decoration:${deco.join(' ')}${s.underline === 2 ? ' double' : ''}`);
  if (s.hidden) out.push('visibility:hidden');
  if (s.blink) out.push('animation:blink 1s step-end infinite');
  if (s.framed) out.push('outline:1px solid currentColor;outline-offset:1px');
  return out.join(';');
}

/** Converts text with SGR sequences into styled spans; other escape sequences are dropped. */
function ansiToHtml(text) {
  const state = plain();
  let html = '';
  for (const part of text.replace(/\r/g, '').split(/(\x1b\[[0-9;?]*[A-Za-z])/)) {
    const m = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (m) applySgr(state, (m[1] || '0').split(';').map((v) => (v === '' ? 0 : Number(v))));
    else if (part && !part.startsWith('\x1b[')) {
      const style = stateCss(state);
      html += style ? `<span style="${style}">${esc(part)}</span>` : esc(part);
    }
  }
  return html;
}

const blocks = runs
  .map((r, i) => {
    const exit = r.code === null ? '' : `<span class="exit ${r.code === 0 ? 'ok' : 'bad'}">exit ${r.code}</span>`;
    const long = r.out.split('\n').length > 40;
    const term = `<div class="term"><div class="prompt"><span class="fg-green">${esc(r.where)}</span> <span class="fg-gray">$</span> ${esc(r.title.replace(/ \(.*\)$/, ''))}</div><pre>${ansiToHtml(r.out.replace(/\n+$/, ''))}</pre></div>`;
    return `<section id="run-${i}">
  <header><h2>${esc(r.title)}</h2>${exit}</header>
  <p>${esc(r.note)}</p>
  ${long ? `<details><summary>Show ${r.out.split('\n').length} lines</summary>${term}</details>` : term}
</section>`;
  })
  .join('\n');

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>tg colored output</title>
<style>
  :root {
    --page: #f6f7f9; --text: #1c2026; --muted: #5d6673; --card: #ffffff; --line: #e2e5ea;
    --term: #16191f; --term-text: #d6dae1;
    --black: #3b4048; --red: #f07178; --green: #9ece6a; --yellow: #e5c07b; --blue: #7aa2f7; --magenta: #c792ea; --cyan: #7fdbca; --white: #eceff4;
    --black-bright: #7c8594; --red-bright: #ff8b92; --green-bright: #b9f27c; --yellow-bright: #ffd68a; --blue-bright: #9bbcff; --magenta-bright: #ddabff; --cyan-bright: #a1f0e1; --white-bright: #ffffff;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) { --page: #0e1014; --text: #e4e7ec; --muted: #9aa3b0; --card: #15181e; --line: #262b33; --term: #0a0c10; }
  }
  :root[data-theme="dark"] { --page: #0e1014; --text: #e4e7ec; --muted: #9aa3b0; --card: #15181e; --line: #262b33; --term: #0a0c10; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1040px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .lede { color: var(--muted); margin: 0 0 28px; max-width: 70ch; }
  code { font: 13px/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 20px; }
  section header { display: flex; align-items: baseline; gap: 10px; }
  h2 { font: 600 15px/1.3 ui-monospace, "SF Mono", Menlo, Consolas, monospace; margin: 0; }
  section p { color: var(--muted); margin: 4px 0 12px; font-size: 14px; }
  .exit { font: 12px ui-monospace, monospace; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
  .exit.ok { color: #2f9e44; border-color: #2f9e4455; }
  .exit.bad { color: #d6336c; border-color: #d6336c55; }
  .term { background: var(--term); color: var(--term-text); border-radius: 8px; overflow: hidden; }
  .prompt { font: 13px/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace; padding: 10px 14px 0; }
  pre { margin: 0; padding: 8px 14px 14px; overflow-x: auto; font: 13px/1.5 ui-monospace, "SF Mono", Menlo, Consolas, monospace; white-space: pre; }
  details summary { cursor: pointer; color: var(--muted); font-size: 14px; margin-bottom: 8px; }
  .fg-green { color: var(--green); } .fg-gray { color: var(--black-bright); }
  @keyframes blink { 50% { opacity: 0; } }
</style>
</head>
<body>
<main>
  <h1>tg colored output</h1>
  <p class="lede">The commands that gained color on the <code>claude/cli-colors</code> branch, run on small fixtures with <code>FORCE_COLOR=1</code>. Escape codes are converted to styled text; terminal colors follow a common dark theme, so exact shades depend on your terminal.</p>
${blocks}
</main>
</body>
</html>
`;
writeFileSync(outFile, page);
console.log(`wrote ${outFile} (${runs.length} runs)`);
