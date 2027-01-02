import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { stripVTControlCharacters, styleText } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter, loadThemeFile, resolveTheme, THEME_NAMES } from '../src/colors.mjs';
import '../src/commands/index.mjs';

/** Runs tg in this repository with output that is not a terminal and FORCE_COLOR set, so color is on unless `--no-color` is passed. */
async function tg(...args: string[]) {
  let out = '';
  let err = '';
  const code = await run(args, { cwd: process.cwd(), out: (t) => (out += t), err: (t) => (err += t), env: { FORCE_COLOR: '1' }, interactive: false });
  return { code, out, err };
}

// node:util styleText checks vitest's own stdout, which is not a terminal, so it needs FORCE_COLOR in the process too.
beforeEach(() => {
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
});
afterEach(() => void vi.unstubAllEnvs());

// @lat: [[tests/cli-core#Color themes#Monochrome theme]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Monochrome theme]] {level: unit}
it('styles the output with the monochrome theme and keeps the text of the default one', async () => {
  const mono = await tg('--theme', 'monochrome', 'ontology');
  const plain = await tg('ontology');
  expect(mono.code).toBe(0);
  const f = createFormatter(resolveTheme('monochrome'), true);
  expect(mono.out).toContain(`\n${f.nodeTypeHeading('Types')}\n`);
  expect(f.nodeTypeHeading('Types')).toBe('\x1b[1m\x1b[4mTypes\x1b[24m\x1b[22m');
  expect(mono.out).toContain(`  ${f.nodeType('Decision')}  `);
  expect(mono.out).not.toBe(plain.out);
  expect(stripVTControlCharacters(mono.out)).toBe(stripVTControlCharacters(plain.out));
  // The option may also follow the command.
  expect((await tg('ontology', '--theme', 'monochrome')).out).toBe(mono.out);
});

// @lat: [[tests/cli-core#Color themes#Unknown theme]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Unknown theme]] {level: unit}
it('rejects an unknown theme before the command runs', async () => {
  const r = await tg('check', '--theme', 'neon');
  expect(r.code).toBe(2);
  expect(r.out).toBe('');
  expect(r.err).toBe(`unknown theme "neon"; choose one of: ${THEME_NAMES.join(', ')}, or give a theme file as a path starting with ./, ../ or / (such as ./neon)\n`);
  // A bare file name is a theme name too; the error shows how to reach the file.
  expect((await tg('--theme', 'mine.json', 'ontology')).err).toContain('(such as ./mine.json)');
});

/** Writes `content` (JSON for an object) to a file in a fresh temporary folder and returns its absolute path. */
function themeFile(content: unknown, name = 'theme.json'): string {
  const file = join(mkdtempSync(join(tmpdir(), 'tg-theme-')), name);
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}

// @lat: [[tests/cli-core#Color themes#Theme file]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Theme file]] {level: unit}
it('takes the styles from a theme file given by an absolute or relative path', async () => {
  const file = themeFile({ name: 'Mine', styles: { header: ['red'], nodeType: ['bold', 'header'] } });
  const f = createFormatter(loadThemeFile(file).styles, true);
  const abs = await tg('--theme', file, 'ontology');
  expect(abs.code).toBe(0);
  // Unset keys take the base styles: nodeTypeHeading is an alias of header.
  expect(abs.out).toContain(`\n${f.nodeTypeHeading('Types')}\n`);
  expect(f.nodeTypeHeading('Types')).toBe('\x1b[31mTypes\x1b[39m');
  expect(abs.out).toContain(`  ${f.nodeType('Decision')}  `);
  expect(stripVTControlCharacters(abs.out)).toBe(stripVTControlCharacters((await tg('ontology')).out));
  // A relative path resolves against the working directory.
  const rel = relative(process.cwd(), file);
  expect(rel).toMatch(/[\\/]/);
  expect((await tg('ontology', '--theme', rel)).out).toBe(abs.out);
});

// @lat: [[tests/cli-core#Color themes#Bad theme file]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Bad theme file]] {level: unit}
it('rejects a theme file it cannot read or use before the command runs', async () => {
  const cases: [string, string][] = [
    [join(tmpdir(), 'tg-no-such-theme', 'theme.json'), 'no such file'],
    [themeFile('{ "styles": '), 'not valid JSON'],
    [themeFile([]), 'not a JSON object'],
    [themeFile({ name: 'No styles' }), '"styles" is missing or not an object'],
    [themeFile({ styles: { headr: ['red'] } }), 'unknown style key "headr"; tg help themes lists them'],
    [themeFile({ styles: { header: ['red', 'sparkly'] } }), 'style of "header": unknown format or style key "sparkly"'],
    [themeFile({ styles: { header: [1] } }), 'style of "header" is not a string or an array of strings'],
    [themeFile({ styles: { header: 'subHeader', subHeader: 'header' } }), 'recursion limit'],
  ];
  for (const [file, reason] of cases) {
    const r = await tg('check', '--theme', file);
    expect(r.code).toBe(2);
    expect(r.out).toBe('');
    expect(r.err).toContain(`cannot use theme file "${file}": `);
    expect(r.err).toContain(reason);
  }
  // Hex colors depend on the Node version: accepted where styleText takes them, rejected up front where it does not.
  const hexFile = themeFile({ styles: { header: ['#ff8800'] } });
  const hex = await tg('ontology', '--theme', hexFile);
  let hexSupported = true;
  try { styleText('#ff8800' as never, '', { validateStream: false }); } catch { hexSupported = false; }
  if (hexSupported) expect(hex.code).toBe(0);
  else {
    expect(hex.code).toBe(2);
    expect(hex.err).toContain('hex colors such as "#ff8800" need Node 26.1 or later');
  }
});

// @lat: [[tests/cli-core#Color themes#Theme without color]]
// @tg: verifies:: [[openspec:tg-cli#Color themes#Theme without color]] {level: unit}
it('does not turn color on when --no-color turns it off', async () => {
  const r = await tg('--theme', 'monochrome', 'ontology', '--no-color');
  expect(r.code).toBe(0);
  expect(r.out).not.toMatch(/\x1b\[/);
});
