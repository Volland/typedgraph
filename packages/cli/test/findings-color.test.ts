import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { run } from '../src/cli.mjs';
import { createFormatter, EMPTY_STYLE_OPTIONS, resolveStyleOption, type StyleKey, type StyleOptions } from '../src/colors.mjs';
import '../src/commands/index.mjs';
import { useTestTheme } from './support/test-theme.js';

const SGR = /\x1b\[[0-9;]*m/;

/**
 * An artificial palette: every key these tests look at has a style no other one has, so an assertion fails when
 * output uses the wrong key, and a change to a shipped theme does not break the tests. Keys they do not look at
 * stay plain, from EMPTY_STYLE_OPTIONS.
 */
const TESTED = {
  location: ['blue'],
  wikiLink: ['cyan'],
  error: ['red'],
  warning: ['yellow'],
  diagnosticCode: ['magenta'],
  instructions: ['white'],
  edgeTypeRef: ['magentaBright'],
  nodeTypeRef: ['cyanBright'],
  propertyName: ['blueBright'],
  propertyValue: ['greenBright'],
  nodeTypeHeading: ['underline'],
  edgeTypeHeading: ['overlined'],
  propertyHeading: ['italic'],
  attributeHeading: ['strikethrough'],
  elementHeading: ['inverse'],
  edgeHeading: ['doubleunderline'],
  sectionHeading: ['framed'],
} satisfies Partial<Record<StyleKey, string[]>>;
const PALETTE: StyleOptions = { ...EMPTY_STYLE_OPTIONS, ...TESTED };
const F = createFormatter(PALETTE, true);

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
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (out += t), env: { FORCE_COLOR: '1' }, interactive: false });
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

// Commands take their styles from the default theme: the palette stands in for it during each test.
useTestTheme(PALETTE);
beforeEach(() => {
  // node:util styleText checks vitest's own stdout, which is not a terminal, so it needs FORCE_COLOR in the process too.
  vi.stubEnv('FORCE_COLOR', '1');
  vi.stubEnv('NO_COLOR', undefined);
});
afterEach(() => void vi.unstubAllEnvs());

it('uses a palette in which every tested key looks different', () => {
  const styles = Object.keys(TESTED).map((k) => resolveStyleOption(PALETTE, k as StyleKey).join(' '));
  expect(new Set(styles).size).toBe(styles.length);
  expect(styles.every(Boolean)).toBe(true);
});

// @lat: [[tests/cli-core#Colored findings#Colored ontology check]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored ontology check]] {level: unit}
it('colors locations, edge, type and property names, values and the count of ontology check', async () => {
  const dir = folder({ 'lat.md/lat.md': '# Project\n\nIndex.\n\n- [[dec]] — decisions\n- [[rules]] — constraints\n' });
  expect(await run(['init', '--agent', 'claude'], { cwd: dir, out: () => {}, err: () => {}, env: {}, interactive: false })).toBe(0);
  writeFileSync(join(dir, 'lat.md/dec.md'), '---\ntype: Decision\n---\n# Dec\n\nIntro.\n\n## A\n\nA.\n\n- motivatedBy:: [[dec#B]]\n- supersedes:: [[dec#B]] {ticket: "X-1"}\n\n## B\n\nB.\n');
  writeFileSync(join(dir, 'lat.md/rules.md'), '---\ntype: Concept\n---\n# Rules\n\nIntro.\n\n## Limit\n\nL.\n\n- constrains:: [[dec#A]] {strength: medium}\n');
  const r = await both(dir, 'ontology', 'check');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`- ${F.location('lat.md/dec.md:12')}: edge type '${F.edgeTypeRef('motivatedBy')}' is not in the ontology; did you mean '${F.edgeTypeRef('motivated_by')}'?`);
  expect(r.out).toContain(`'${F.edgeTypeRef('supersedes')}' declares no property '${F.propertyName('ticket')}' (declared: ${F.propertyName('since')}, ${F.propertyName('reason')})`);
  expect(r.out).toContain(`'${F.edgeTypeRef('constrains')}' starts at ${F.nodeTypeRef('Constraint')}, not ${F.nodeTypeRef('Concept')}`);
  expect(r.out).toContain(`'${F.edgeTypeRef('constrains')}' property '${F.propertyName('strength')}' is ${F.propertyValue('medium')}; allowed: ${F.propertyValue('must')}, ${F.propertyValue('should')}`);
  expect(r.out).toContain(`${F.error('4 findings.')} ${F.instructions('Run tg ontology to see the declared types and edges.')}`);
  // JSON keeps its shape: plain messages, no styled parts.
  const json = JSON.parse((await tg(dir, 'ontology', 'check', '--json')).out) as { findings: Record<string, unknown>[] };
  expect(json.findings.every((f) => !('messageParts' in f) && typeof f.message === 'string')).toBe(true);
});

// @lat: [[tests/cli-core#Colored findings#Colored OKF check]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored OKF check]] {level: unit}
it('colors locations, paths, property names and the error and warning counts of okf check', async () => {
  const dir = folder({ 'a.md': '# No frontmatter\n', 'b.md': '---\ntype: T\n---\n# B\n\nSee [x](missing.md).\n' });
  const r = await both(dir, 'okf', 'check');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`- ${F.location('a.md:1')}: concept has no YAML frontmatter block`);
  expect(r.out).toContain(`${F.warning('2 warnings')} (consumers must tolerate these):`);
  expect(r.out).toContain(`  ${F.location('b.md:6')}: link to ${F.location('missing.md')} does not resolve in the bundle`);
  expect(r.out).toContain(`no ${F.propertyName('description')}; index files and search snippets use it`);
  expect(r.out).toContain(F.error('1 conformance error'));
});

// @lat: [[tests/cli-core#Colored findings#Colored validate]]
// @tg: verifies:: [[openspec:tg-cli#Colored findings#Colored validate]] {level: unit}
it('colors severities, codes, the names in messages and the summary of validate', async () => {
  const dir = folder({
    'Types/Person.md': '---\nschema:\n  properties: {email: {required: true}, level: {values: [junior, senior]}}\n  edges: {knows: {target: Person}}\n---\n',
    'Types/Thing.md': '---\nschema:\n  edges: 5\n---\n',
    'Types/Robot.md': '---\nschema:\n  is: Machine\n---\n',
    'Bob.md': '---\ntype: Person\nlevel: lead\n---\n- knows:: [[Thing]]\n- likes:: [[Thing]]\n',
    'Thing.md': '---\ntype: Thing\n---\n',
  });
  const r = await both(dir, 'validate');
  expect(r.code).toBe(1);
  expect(r.out).toContain(`${F.location('Types/Thing.md')}: ${F.error('error')} ${F.diagnosticCode('invalid-declaration')}: `);
  expect(r.out).toContain(`${F.location('Bob.md')}: ${F.warning('warning')} ${F.diagnosticCode('missing-property')}: Missing required property '${F.propertyName('email')}' for type ${F.nodeTypeRef('Person')}`);
  expect(r.out).toContain(`Property '${F.propertyName('level')}' value '${F.propertyValue('lead')}' is not one of: ${F.propertyValue('junior')}, ${F.propertyValue('senior')}`);
  expect(r.out).toContain(`Edge '${F.edgeTypeRef('knows')}' expects target type ${F.nodeTypeRef('Person')}, found ${F.nodeTypeRef('Thing')}`);
  expect(r.out).toContain(`Edge type '${F.edgeTypeRef('likes')}' is not allowed for ${F.nodeTypeRef('Person')} (allowed: ${F.edgeTypeRef('knows')})`);
  expect(r.out).toContain(`Type '${F.nodeTypeRef('Robot')}': \`is\` names '${F.nodeTypeRef('Machine')}', which is not a declared type; ignored`);
  expect(r.out).toContain(F.error('2 errors and 4 warnings in 5 notes.'));
  // JSON keeps its shape: plain messages, no styled parts.
  const json = JSON.parse((await tg(dir, 'validate', '--json')).out) as { findings: Record<string, unknown>[] };
  expect(json.findings.every((f) => !('messageParts' in f) && typeof f.message === 'string')).toBe(true);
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
  const r = await both(dir, 'ontology');
  expect(r.code).toBe(0);
  expect(r.out).toContain(`\n${F.nodeTypeHeading('Types')}\n`);
  expect(r.out).toContain(`\n${F.edgeTypeHeading('Edge types')}\n`);
  expect(r.out).toContain(`    ${F.propertyHeading('properties:')} `);
  expect(r.out).toContain(`    ${F.propertyHeading('properties:')}\n`);
  expect(r.out).toContain(`    ${F.edgeHeading('edges:')} `);
  expect(r.out).toContain(`    ${F.sectionHeading('sections:')}\n`);
  expect(r.out).toContain(`    ${F.elementHeading('elements:')}\n`);
  expect(r.out).toContain(`${F.attributeHeading('attributes:')}`);
});
