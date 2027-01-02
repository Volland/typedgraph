import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { helpTopics, run, type Io } from '../src/cli.mjs';
import { createFormatter, EMPTY_STYLE_OPTIONS, loadThemeFile, STYLE_KEYS, THEME_NAMES } from '../src/colors.mjs';
import { help } from '../src/commands/help.mjs';
import { commandPaths } from '../src/commands/help-topics/commands.mjs';
import { commandAliasRows } from '../src/commands/help-topics/aliases.mjs';
import { DIAGNOSTICS } from '../src/diagnostics.mjs';
import { CONFIG_KEYS } from '../src/config.mjs';
import { DRIFT_CODES } from '../src/drift.mjs';
import { REVIEW_CODES } from '../src/review.mjs';
import { command, commands } from '../src/cli.mjs';
import '../src/commands/index.mjs';

/** Runs `tg help <words>` in an empty folder; returns the exit code, stdout and stderr. */
async function tgHelp(...words: string[]): Promise<{ code: number; out: string; err: string }> {
  const outs: string[] = [];
  const errs: string[] = [];
  const io: Io = { cwd: mkdtempSync(join(tmpdir(), 'tg-topics-')), out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {}, interactive: false };
  const code = await run(['help', ...words], io);
  return { code, out: outs.join(''), err: errs.join('') };
}

describe('tg help topics', () => {
  // @lat: [[tests/cli-core#Help topics#Topics topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Topics topic]] {level: unit}
  it('lists every help topic with its summary, sorted, and the line about tg help <topic>', async () => {
    const { code, out } = await tgHelp('topics');
    expect(code).toBe(0);
    const names = helpTopics().map((t) => t.name);
    expect(names).toContain('topics');
    const listed = out.split('Additional help topics:\n')[1]!.split('\n\n')[0]!.split('\n').filter((l) => /^ {3}\S/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
    expect(listed).toEqual([...names].sort());
    expect(out.endsWith('\nRun tg help <topic> to show one of the additional help topics.\n')).toBe(true);
  });

  it('styles the topic names with cliTopic', () => {
    vi.stubEnv('FORCE_COLOR', '1');
    try {
      const fmt = createFormatter({ ...EMPTY_STYLE_OPTIONS, cliTopic: ['magenta'] }, true);
      const topic = help.subCommands!.topics!;
      const colored = topic.help!(fmt);
      expect(colored).toContain(`   ${fmt.cliTopic('topics')}`);
      expect(stripVTControlCharacters(colored)).toBe(topic.help!());
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('tg help commands', () => {
  // @lat: [[tests/cli-core#Help topics#Commands topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Commands topic]] {level: unit}
  it('lists every command and sub-command once by path, sorted, without aliases or topics', async () => {
    const { code, out } = await tgHelp('commands');
    expect(code).toBe(0);
    const listed = out.split('Commands:\n')[1]!.split('\n\n')[0]!.split('\n').filter((l) => /^ {3}\S/.test(l)).map((l) => l.trim().split(/ {2,}/)[0]);
    expect(listed).toEqual([...listed].sort());
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed).toEqual(expect.arrayContaining(['check', 'help', 'ontology', 'ontology check', 'ontology export']));
    expect(listed.length).toBe(commandPaths(commands()).length);
    expect(listed).not.toContain('topics');
  });

  it('names sub-commands by key, main commands by their parent, and skips topics and aliases', () => {
    const tree = command({
      name: 'schema',
      aliases: ['sc'],
      summary: 'schemas',
      subCommands: {
        '': command({ name: '', summary: 'main', run: () => 0 }),
        export: command({ name: 'export', aliases: ['out'], summary: 'export', run: () => 0 }),
        about: command({ name: 'about', summary: 'topic', help: () => '' }),
      },
    });
    expect(commandPaths([tree]).map(([path]) => path)).toEqual(['schema', 'schema export']);
  });
});

describe('tg help aliases', () => {
  // @lat: [[tests/cli-core#Help topics#Aliases topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Aliases topic]] {level: unit}
  it('lists command aliases by path and help topic aliases, by either name of the topic', async () => {
    const check = commands().find((c) => c.name === 'ontology')!.subCommands!.check!;
    const before = check.aliases;
    check.aliases = ['chk'];
    check.globalAliases = ['ontocheck'];
    try {
      for (const name of ['aliases', 'alias']) {
        const { code, out } = await tgHelp(name);
        expect(code).toBe(0);
        expect(out).toMatch(/Command aliases:\n(?: {3}.*\n)* {3}ontology chk +tg ontology check\n/);
        expect(out).toMatch(/Command aliases:\n(?: {3}.*\n)* {3}ontocheck +tg ontology check\n/);
        expect(out).toMatch(/Help topic aliases:\n(?: {3}.*\n)* {3}alias +tg help aliases\n/);
        expect(out).not.toContain('No command declares aliases.');
      }
    } finally {
      check.aliases = before;
      delete check.globalAliases;
    }
    // Without command aliases the topic says so.
    if (!commandAliasRows().length) expect((await tgHelp('aliases')).out).toContain('No command declares aliases.');
  });
});

describe('tg help diagnostics', () => {
  // @lat: [[tests/cli-core#Help topics#Diagnostics topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Diagnostics topic]] {level: unit}
  it('lists every code of each reporting command with what it means, by either name', async () => {
    for (const name of ['diagnostics', 'diagnostic']) {
      const { code, out } = await tgHelp(name);
      expect(code).toBe(0);
      for (const [section, code] of [['tg check', 'link'], ['tg ontology check', 'unknown-edge'], ['tg validate', 'missing-edge'], ['tg drift', 'stale-intent']] as const) {
        expect(out).toMatch(new RegExp(`\\n${section}[^\\n]*:\\n(?: {3}.*\\n)* {3}${code} +\\S`));
      }
      for (const { title, codes } of DIAGNOSTICS) {
        expect(out).toContain(`\n${title}:\n`);
        for (const c of Object.keys(codes)) expect(out).toMatch(new RegExp(`\\n {3}${c}[ \\n]`));
      }
    }
    // Every code drift and review report is described: review's own, and drift's through the drift section.
    const described = new Set(DIAGNOSTICS.flatMap(({ codes }) => Object.keys(codes)));
    for (const c of [...DRIFT_CODES, ...REVIEW_CODES]) expect(described).toContain(c);
  });
});

describe('tg help config-file', () => {
  // @lat: [[tests/cli-core#Help topics#Config file topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Config file topic]] {level: unit}
  it('describes .tg/config.json and each of its keys, by any of its names', async () => {
    for (const name of ['config-file', '.tg/config.json', 'config.json']) {
      const { code, out } = await tgHelp(name);
      expect(code).toBe(0);
      expect(out).toContain('.tg/config.json');
      const keys = out.split('Keys:\n')[1]!.split('\n\n')[0]!.split('\n').filter((l) => /^ {3}\S/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
      expect(keys).toEqual(Object.keys(CONFIG_KEYS));
      expect(keys).toEqual(['notes', 'schemaFolder', 'templatesFolder', 'parser', 'sync', 'sessions', 'harvest', 'roles']);
      expect(out).toContain('(default: Types)');
      const example = JSON.parse(out.split('Example:\n')[1]!) as Record<string, unknown>;
      expect(example.schemaFolder).toBe('Ontology');
    }
  });
});

describe('tg help embeddings', () => {
  // @lat: [[tests/cli-core#Help topics#Embeddings topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Embeddings topic]] {level: unit}
  it('names each environment variable of the embeddings, by either name', async () => {
    for (const name of ['embeddings', 'environment']) {
      const { code, out } = await tgHelp(name);
      expect(code).toBe(0);
      expect(out).toMatch(/^Topic: embeddings\n/);
      for (const v of ['TG_EMBED_PROVIDER', 'TG_EMBED_KEY', 'TG_EMBED_URL', 'TG_EMBED_MODEL', 'TG_SEARCH_MIN_SIMILARITY']) expect(out).toMatch(new RegExp(`\\n {3}${v}[ \\n]`));
      expect(out).toContain('--lexical');
    }
  });
});

describe('tg help themes', () => {
  // @lat: [[tests/cli-core#Help topics#Themes topic]]
  // @tg: verifies:: [[openspec:tg-cli#Help topics#Themes topic]] {level: unit}
  it('lists every theme and every style key once, with an example that loads, by either name', async () => {
    for (const name of ['themes', 'theme']) {
      const { code, out } = await tgHelp(name);
      expect(code).toBe(0);
      const [listed, example] = out.split('Example:\n');
      const labels = listed!.split('\n').flatMap((l) => /^ {3}(\S+) {2,}\S/.exec(l)?.[1] ?? []);
      expect(labels.sort()).toEqual([...THEME_NAMES, ...Object.keys(STYLE_KEYS)].sort());
      const file = join(mkdtempSync(join(tmpdir(), 'tg-topics-')), 'theme.json');
      writeFileSync(file, example!);
      expect(loadThemeFile(file).name).toBe('Mine');
    }
  });
});
