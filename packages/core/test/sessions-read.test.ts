import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readClaudeTranscript, readCodexRollout, toEpisodes, type Turn } from '../src/index.js';

const dir = join(__dirname, 'fixtures/sessions');
const ctx = { root: '/work/app', home: '/Users/someone' };
const claude = readClaudeTranscript(readFileSync(join(dir, 'claude/basic.jsonl'), 'utf8'), ctx);
const codexFile = readdirSync(join(dir, 'codex')).find((f) => f.includes('000000000002'))!;
const codex = readCodexRollout(readFileSync(join(dir, 'codex', codexFile), 'utf8'), ctx);
const call = (turns: Turn[], tool: string, nth = 0) => turns.filter((t) => t.kind === 'tool_call' && t.tool === tool)[nth]!;
const resultOf = (turns: Turn[], c: Turn) => turns.find((t) => t.kind === 'tool_result' && t.callId === c.callId)!;

describe('session readers', () => {
  it('reads the session meta', () => {
    expect(claude.meta).toMatchObject({ agent: 'claude', id: '5f1c2a9e-0000-4000-8000-000000000001', cwd: '/work/app', branch: 'main', model: 'claude-opus-5-5', version: '2.1.0', title: 'Rotate refresh tokens' });
    expect(codex.meta).toMatchObject({ agent: 'codex', id: '01a2479d-b22d-74d1-ad7b-000000000002', cwd: '/work/app', branch: 'feature/cache', commit: 'abc1234def5678', model: 'gpt-5.5-codex', version: '0.174.0' });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Claude Code edit]]
  it('reads a Claude Code edit as a tool call with project-relative files', () => {
    const edit = call(claude.turns, 'Edit');
    expect(edit).toMatchObject({ role: 'assistant', kind: 'tool_call', tool: 'Edit', files: ['src/auth/token.ts'] });
    expect(edit.edit?.[0]?.before).toMatch(/^[0-9a-f]{64}$/);
    expect(edit.edit?.[0]?.after).toMatch(/^[0-9a-f]{64}$/);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Codex patch]]
  it('reads the files of a Codex apply_patch call', () => {
    expect(call(codex.turns, 'apply_patch')).toMatchObject({ kind: 'tool_call', files: ['src/auth/cache.ts', 'src/auth/token.ts'] });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Failing test command]]
  it('reads a failing Codex shell command with its exit code', () => {
    const shell = call(codex.turns, 'shell');
    expect(shell.command).toBe('npm test');
    expect(resultOf(codex.turns, shell)).toMatchObject({ error: true, exit: 1 });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Claude Code shell failure]]
  it('reads a Claude Code Bash failure without an exit code', () => {
    const bash = call(claude.turns, 'Bash');
    expect(bash.command).toBe('npm test');
    const r = resultOf(claude.turns, bash);
    expect(r.error).toBe(true);
    expect(r.exit).toBeUndefined();
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Codex code-mode patch]]
  it('reads the patch and command nested in a Codex code-mode exec call', () => {
    expect(call(codex.turns, 'exec')).toMatchObject({ files: ['src/auth/token.ts'], command: 'git status' });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Records outside the allowlist]]
  it('never reads records outside the allowlist, and does not count them as skipped', () => {
    const all = JSON.stringify(claude.turns);
    expect(all).not.toMatch(/acct-secret|secret attachment|private reasoning/);
    expect(Object.keys(claude.skipped)).toEqual(['checkpoint']);
    expect(JSON.stringify(codex.turns)).not.toMatch(/secret base instructions|do things|<environment_context>/);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Not a prompt]]
  it('reads slash commands, compaction summaries and meta records as what they are', () => {
    expect(claude.turns.find((t) => t.kind === 'command')?.text).toBe('/clear');
    expect(claude.turns.filter((t) => t.kind === 'summary').map((t) => t.text)).toEqual(['conversation compacted', expect.stringContaining('continued from a previous conversation')]);
    expect(claude.turns.some((t) => t.text.includes('Caveat: harness metadata'))).toBe(false);
    expect(claude.turns.find((t) => t.kind === 'interrupt')).toBeTruthy();
  });

  it('marks a refused tool call', () => {
    const refused = resultOf(claude.turns, call(claude.turns, 'Edit', 3));
    expect(refused).toMatchObject({ rejected: true, files: ['src/db.ts'] });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Tolerant readers#New record kind]]
  // @lat: [[tests/tg-sessions#Tolerant readers]]
  it('skips and counts unknown record types', () => {
    expect(claude.skipped).toEqual({ checkpoint: 1 });
    expect(codex.skipped).toEqual({ mystery_record: 1 });
    expect(claude.turns.length).toBeGreaterThan(10);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Tolerant readers#Session still being written]]
  it('reads every complete line of a transcript still being written', () => {
    const r = readClaudeTranscript(readFileSync(join(dir, 'claude/truncated.jsonl'), 'utf8'), ctx);
    expect(r.turns.map((t) => t.kind)).toEqual(['prompt', 'text']);
    expect(r.skipped).toEqual({ truncated: 1 });
  });

  it('writes the project root as . and the home folder as ~', () => {
    const r = readClaudeTranscript(JSON.stringify({ type: 'user', sessionId: 's', cwd: '/work/app', timestamp: '2026-12-10T00:00:00Z', uuid: 'x', message: { content: 'see /work/app/src/a.ts and /Users/someone/notes.md' } }), ctx);
    expect(r.turns[0]!.text).toBe('see ./src/a.ts and ~/notes.md');
  });
});

describe('episodes', () => {
  const episodes = toEpisodes(claude.turns, claude.meta);

  // @tg: verifies:: [[openspec:tg-sessions#Episodes#Two prompts]]
  // @lat: [[tests/tg-sessions#Episodes]]
  it('starts an episode at each prompt and runs it to the turn before the next', () => {
    const prompts = claude.turns.filter((t) => t.kind === 'prompt').map((t) => t.n);
    expect(episodes.map((e) => e.from)).toEqual(prompts);
    expect(episodes[0]!.to).toBe(prompts[1]! - 1);
    expect(episodes.at(-1)!.to).toBe(claude.turns.at(-1)!.n);
    const synthetic: Turn[] = Array.from({ length: 14 }, (_, i) => ({ n: i + 1, role: i === 0 || i === 8 ? 'user' : 'assistant', kind: i === 0 || i === 8 ? 'prompt' : 'text', text: `t${i + 1}`, at: '' }));
    expect(toEpisodes(synthetic).map((e) => [e.from, e.to])).toEqual([[1, 8], [9, 14]]);
  });

  // @lat: [[tests/tg-sessions#Long sessions]]
  it('reads each turn a fixed number of times, however many episodes a session has', () => {
    const reads = (length: number) => {
      let count = 0;
      const turns = Array.from({ length }, (_, i) => new Proxy<Turn>({ n: i + 1, role: 'user', kind: 'prompt', text: 'go', at: '' }, { get: (t, k) => (count++, Reflect.get(t, k)) }));
      expect(toEpisodes(turns)).toHaveLength(length);
      return count / length;
    };
    expect(reads(400)).toBe(reads(100));
  });

  // @tg: verifies:: [[openspec:tg-sessions#Episodes#Files touched]]
  it('lists the files an episode edited, not the ones it read', () => {
    const turns: Turn[] = [
      { n: 1, role: 'user', kind: 'prompt', text: 'go', at: '' },
      { n: 2, role: 'assistant', kind: 'tool_call', tool: 'Edit', files: ['src/a.ts'], text: '', at: '' },
      { n: 3, role: 'assistant', kind: 'tool_call', tool: 'Edit', files: ['src/b.ts'], text: '', at: '' },
      { n: 4, role: 'assistant', kind: 'tool_call', tool: 'Read', files: ['src/c.ts'], text: '', at: '' },
    ];
    expect(toEpisodes(turns)[0]!.files).toEqual(['src/a.ts', 'src/b.ts']);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Episodes#Compaction does not split]]
  it('keeps the work around a compaction in one episode', () => {
    const boundary = claude.turns.find((t) => t.kind === 'summary')!.n;
    const e = episodes.find((x) => x.from <= boundary && boundary <= x.to)!;
    expect(e.from).toBeLessThan(boundary);
    expect(e.to).toBeGreaterThan(boundary);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Episodes#Restore detected]]
  it('lists a file restored to its first text', () => {
    expect(episodes[0]!.restored).toEqual(['src/auth/token.ts']);
    expect(episodes[0]!.commands).toEqual([{ command: 'npm test', failed: true }]);
    expect(episodes[1]!.restored).toEqual([]);
  });

  it('records an interrupt and leaves refused edits out of the files touched', () => {
    const last = episodes.find((e) => e.interrupted)!;
    expect(last.files).not.toContain('src/db.ts');
  });

  it('cuts Codex rollouts into episodes too', () => {
    const e = toEpisodes(codex.turns, codex.meta);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ prompt: "cache tokens in memory, let's go with a Map instead of Redis", files: ['src/auth/cache.ts', 'src/auth/token.ts'], branch: 'feature/cache' });
    expect(e[0]!.commands).toEqual([{ command: 'npm test', failed: true }, { command: 'git status', failed: false }]);
  });
});
