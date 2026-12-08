import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter, DEFAULT_STYLE_OPTIONS } from '../src/colors.mjs';
import '../src/commands/index.mjs';

const SGR = /\x1b\[[0-9;]*m/;
const GRAY = (text: string) => `\x1b[90m${text}\x1b[39m`;
const RED = (text: string) => `\x1b[31m${text}\x1b[39m`;
const YELLOW = (text: string) => `\x1b[33m${text}\x1b[39m`;

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tg-findings-color-'));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
  return dir;
}

/** Runs tg with output that is not a terminal and FORCE_COLOR set, so color is on unless `--no-color` is passed. */
async function tg(cwd: string, ...args: string[]) {
  let out = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' } });
  return { code, out };
}

/** The colored and the plain output of the same command, checking that stripping the colors gives the plain text. */
async function both(cwd: string, ...args: string[]) {
  const colored = await tg(cwd, ...args);
  const plain = await tg(cwd, ...args, '--no-color');
  expect(plain.out).not.toMatch(SGR);
  expect(colored.out).toMatch(SGR);
  expect(stripVTControlCharacters(colored.out)).toBe(plain.out);
  expect(colored.code).toBe(plain.code);
  return colored;
}

// node:util styleText checks vitest's own stdout, which is not a terminal, so it needs FORCE_COLOR in the process too.
beforeEach(() => {
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
});
afterEach(() => void vi.unstubAllEnvs());

// The styles of the `tg ontology` listing: edge types yellow, type names white, property names blue, values gray.
const EDGE = YELLOW;
const TYPE = (text: string) => `\x1b[37m${text}\x1b[39m`;
const PROPERTY = (text: string) => `\x1b[34m${text}\x1b[39m`;
const VALUE = GRAY;

// @lat: [[tests/cli-core#Colored findings#Colored ontology check]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored ontology check]] {level: unit}
it('colors locations, edge, type and property names, values and the count of ontology check', async () => {
  const dir = folder({ 'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[dec]] — decisions\n- [[rules]] — constraints\n' });
  expect(await run(['init', '--agent', 'claude'], { cwd: dir, out: () => {}, err: () => {}, env: {} })).toBe(0);
  writeFileSync(join(dir, 'lat.md/dec.md'), '---\ntype: Decision\n---\n# Dec\n\nIntro.\n\n## A\n\nA.\n\n- motivatedBy:: [[dec#B]]\n- supersedes:: [[dec#B]] {ticket: "X-1"}\n\n## B\n\nB.\n');
  writeFileSync(join(dir, 'lat.md/rules.md'), '---\ntype: Concept\n---\n# Rules\n\nIntro.\n\n## Limit\n\nL.\n\n- constrains:: [[dec#A]] {strength: medium}\n');
  const r = await both(dir, 'ontology', 'check');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`- ${GRAY('lat.md/dec.md:12')}: edge type '${EDGE('motivatedBy')}' is not in the ontology; did you mean '${EDGE('motivated_by')}'?`);
  expect(r.out).toContain(`'${EDGE('supersedes')}' declares no property '${PROPERTY('ticket')}' (declared: ${PROPERTY('since')}, ${PROPERTY('reason')})`);
  expect(r.out).toContain(`'${EDGE('constrains')}' starts at ${TYPE('Constraint')}, not ${TYPE('Concept')}`);
  expect(r.out).toContain(`'${EDGE('constrains')}' property '${PROPERTY('strength')}' is ${VALUE('medium')}; allowed: ${VALUE('must')}, ${VALUE('should')}`);
  expect(r.out).toMatch(/\x1b\[31m\d findings\.\x1b\[39m/);
  // JSON keeps its shape: plain messages, no marked parts.
  const json = JSON.parse((await tg(dir, 'ontology', 'check', '--json')).out) as { findings: Record<string, unknown>[] };
  expect(json.findings.every((f) => !('messageParts' in f) && typeof f.message === 'string')).toBe(true);
});

// @lat: [[tests/cli-core#Colored findings#Colored OKF check]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored OKF check]] {level: unit}
it('colors locations, paths, property names and the error and warning counts of okf check', async () => {
  const dir = folder({ 'a.md': '# No frontmatter\n', 'b.md': '---\ntype: T\n---\n# B\n\nSee [x](missing.md).\n' });
  const r = await both(dir, 'okf', 'check');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`- ${GRAY('a.md:1')}: concept has no YAML frontmatter block`);
  expect(r.out).toContain(`${YELLOW('2 warnings')} (consumers must tolerate these):`);
  expect(r.out).toContain(`  ${GRAY('b.md:6')}: link to ${GRAY('missing.md')} does not resolve in the bundle`);
  expect(r.out).toContain(`no ${PROPERTY('description')}; index files and search snippets use it`);
  expect(r.out).toContain(RED('1 conformance error'));
});

// @lat: [[tests/cli-core#Colored findings#Colored validate]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored validate]] {level: unit}
it('colors severities, codes and the summary of validate', async () => {
  const dir = folder({
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}}\n---\n',
    'Types/Thing.md': '---\nschema:\n  edges: 5\n---\n',
    'Bob.md': '---\ntype: Person\n---\n',
  });
  const r = await both(dir, 'validate');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`${GRAY('Types/Thing.md')}: ${RED('error')} ${GRAY('invalid-declaration')}: `);
  expect(r.out).toContain(`${GRAY('Bob.md')}: ${YELLOW('warning')} ${GRAY('missing-property')}: `);
  expect(r.out).toContain(RED('1 error and 1 warning in 3 notes.'));
});

// @lat: [[tests/cli-core#Colored ontology listing#Heading keys]]
// @tg: verifies:: [[openspec:tg-cli#Colored ontology listing#Heading keys]] {level: unit}
it('styles each heading and label of the tg ontology listing with its own style key', async () => {
  const dir = folder({
    'lat.md/lat.md': '# Project\n\nIndex.\n',
    'Types/record-types.md': [
      '---', 'tgs: "0.4"', 'schemas:', '  Record:', '    description: A record.', '    properties: {title: text}', '    edges: {cites_record: Record}',
      '    sections:', '      Summary: What it says.', '    elements:', '      note:', '        description: A note.', '        attributes: {id: text}',
      'edgeTypes:', '  cites_record:', '    description: Cites another record.', '    from: [Record]', '    to: [Record]',
      '    properties: {page: {type: text, description: Where in it.}}', '---', '',
    ].join('\n'),
  });
  // Give each key a style of its own, so the output shows which key styled which label.
  const own = { nodeTypeHeading: ['underline'], edgeTypeHeading: ['overlined'], propertyHeading: ['italic'], attributeHeading: ['strikethrough'], elementHeading: ['inverse'], edgeHeading: ['doubleunderline'], sectionHeading: ['framed'] } as const;
  const saved = Object.fromEntries(Object.keys(own).map((k) => [k, DEFAULT_STYLE_OPTIONS[k as keyof typeof own]]));
  Object.assign(DEFAULT_STYLE_OPTIONS, own);
  try {
    const f = createFormatter(DEFAULT_STYLE_OPTIONS, true);
    const r = await both(dir, 'ontology');
    expect(r.code).toBe(0);
    expect(r.out).toContain(`\n${f.nodeTypeHeading('Types')}\n`);
    expect(r.out).toContain(`\n${f.edgeTypeHeading('Edge types')}\n`);
    expect(r.out).toContain(`    ${f.propertyHeading('properties:')} `);
    expect(r.out).toContain(`    ${f.propertyHeading('properties:')}\n`);
    expect(r.out).toContain(`    ${f.edgeHeading('edges:')} `);
    expect(r.out).toContain(`    ${f.sectionHeading('sections:')}\n`);
    expect(r.out).toContain(`    ${f.elementHeading('elements:')}\n`);
    expect(r.out).toContain(`${f.attributeHeading('attributes:')}`);
  } finally {
    Object.assign(DEFAULT_STYLE_OPTIONS, saved);
  }
});
