import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { helpTopics, run, type Io } from '../src/cli.mjs';
import { createFormatter, EMPTY_STYLE_OPTIONS } from '../src/colors.mjs';
import { help } from '../src/commands/help.mjs';
import '../src/commands/index.mjs';

/** Runs `tg help <words>` in an empty folder; returns the exit code, stdout and stderr. */
async function tgHelp(...words: string[]): Promise<{ code: number; out: string; err: string }> {
  const outs: string[] = [];
  const errs: string[] = [];
  const io: Io = { cwd: mkdtempSync(join(tmpdir(), 'tg-topics-')), out: (t) => void outs.push(t), err: (t) => void errs.push(t), env: {} };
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
