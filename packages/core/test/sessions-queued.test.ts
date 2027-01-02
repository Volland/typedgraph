import { describe, expect, it } from 'vitest';
import { detectCandidates, excludedByPerson, formatAnchor, numberBetween, parseAnchor, readClaudeTranscript, redactTurns, resolveAnchor, toEpisodes, turnNumber, type Turn } from '../src/index.js';

const ctx = { root: '/work/app', home: '/Users/someone' };
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;
let clock = 0;
const record = (type: string, rest: object) => ({ type, sessionId: 's1', cwd: '/work/app', uuid: `r${++clock}`, timestamp: new Date(Date.UTC(2026, 11, 10) + clock * 1000).toISOString(), ...rest });
const prompt = (content: string) => record('user', { message: { content } });
const said = (text: string) => record('assistant', { message: { content: [{ type: 'text', text }] } });
const attachment = (a: object) => record('attachment', { attachment: a });
const queued = (text: unknown, rest: object = { origin: { kind: 'human' }, humanTurn: true }) => attachment({ type: 'queued_command', commandMode: 'prompt', prompt: text, ...rest });
const call = (id: string, name: string, input: object) => record('assistant', { message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id: string, content: string, rest: object = {}, top: object = {}) => record('user', { ...top, message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...rest }] } });
const read = (...records: object[]) => readClaudeTranscript(records.map((r) => JSON.stringify(r)).join('\n'), ctx);
const REFUSED = "The user doesn't want to proceed with this tool use. The tool use was rejected.";
const ask = (body: string, rest: object = {}, top: object = {}) => read(prompt('go'), call('q1', 'AskUserQuestion', { questions: [{ question: 'Which store?' }] }), result('q1', body, rest, top)).turns[2]!;

describe('queued messages', () => {
  // @tg: verifies:: [[openspec:tg-sessions#Queued messages#Sent while the agent was working]]
  // @lat: [[tests/tg-sessions#Queued messages]]
  it('reads a message sent while the agent was working as a prompt of the person', () => {
    const r = read(prompt('go'), queued('never log the refresh token'), queued('only the origin', { origin: { kind: 'human' } }), queued('only the flag', { humanTurn: true }), said('ok'));
    expect(r.turns.map((t) => [t.role, t.kind, t.queued, t.text])).toEqual([
      ['user', 'prompt', undefined, 'go'],
      ['user', 'prompt', true, 'never log the refresh token'],
      ['user', 'prompt', true, 'only the origin'],
      ['user', 'prompt', true, 'only the flag'],
      ['assistant', 'text', undefined, 'ok'],
    ]);
    expect(r.skipped).toEqual({});
  });

  // @tg: verifies:: [[openspec:tg-sessions#Queued messages#Queued message with an image]]
  it('reads the text of a message with an image and leaves the image out', () => {
    const r = read(prompt('go'), queued([{ type: 'text', text: 'like this' }, { type: 'image', source: { data: 'aW1hZ2U=' } }]));
    expect(r.turns[1]!.text).toBe('like this');
    expect(JSON.stringify(r.turns)).not.toContain('aW1hZ2U=');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Queued messages#Notifications and agents are not the person]]
  // @lat: [[tests/tg-sessions#Other senders]]
  it('takes no notification, agent message or viewer state for the person', () => {
    const r = read(
      prompt('go'),
      queued('<task-notification>done', { commandMode: 'task-notification', origin: { kind: 'task-notification' } }),
      queued('done without an origin', { commandMode: 'task-notification' }),
      queued('report of a subagent', { origin: { kind: 'peer' } }),
      queued('claims to be a person', { origin: { kind: 'peer' }, humanTurn: true }),
      queued('<artifact-view-context>state', {}),
    );
    expect(r.turns).toHaveLength(1);
    expect(r.skipped).toEqual({});
  });

  // @tg: verifies:: [[openspec:tg-sessions#Queued messages#Same words twice]]
  it('keeps a message sent twice as two turns, and ignores the queue records that repeat it', () => {
    const op = (operation: string) => record('queue-operation', { operation, content: 'Revert this' });
    const r = read(prompt('go'), op('enqueue'), op('remove'), queued('Revert this'), said('done'), op('enqueue'), op('remove'), queued('Revert this'));
    expect(r.turns.filter((t) => t.text === 'Revert this')).toHaveLength(2);
    expect(r.skipped).toEqual({});
  });

  // @tg: verifies:: [[openspec:tg-sessions#Normalized turns#Other attachments stay out]]
  // @lat: [[tests/tg-sessions#Other attachments stay out]]
  it('never reads another attachment into a turn or a count', () => {
    const r = read(prompt('go'), ...['file', 'credential_org', 'instructions', 'hook_success'].map((type) => attachment({ type, content: `secret of ${type}`, prompt: `secret prompt of ${type}` })), queued('mine'));
    expect(r.turns.map((t) => t.text)).toEqual(['go', 'mine']);
    expect(r.skipped).toEqual({});
  });

  // @tg: verifies:: [[openspec:tg-sessions#Tolerant readers#Queued message of unknown origin]]
  // @tg: verifies:: [[openspec:tg-sessions#Tolerant readers#Person's message in a new kind of attachment]]
  // @lat: [[tests/tg-sessions#Lost messages are counted]]
  it('counts attachments that may hold a message it cannot read, without their text', () => {
    const r = read(
      prompt('go'),
      queued('who said this', { origin: { kind: 'pigeon' } }),
      queued('or this', {}),
      queued(undefined),
      attachment({ type: 'steering_message', humanTurn: true, prompt: 'new kind' }),
      record('attachment', {}),
      { ...queued('no time'), timestamp: undefined },
    );
    expect(r.turns).toHaveLength(1);
    expect(r.skipped).toEqual({ 'queued_command-unknown-origin': 2, 'queued_command-missing-field': 2, 'attachment-from-person': 1, 'attachment-missing-field': 1 });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Episodes#Queued message does not split]]
  it('keeps a queued message in the episode under way', () => {
    const { turns } = read(prompt('first'), said('working'), queued('and this'), said('done'), prompt('second'));
    expect(toEpisodes(turns).map((e) => [e.n, e.prompt, e.from, e.to])).toEqual([[1, 'first', 1, 3], [2, 'second', 4, 4]]);
  });
});

describe('answers to questions', () => {
  // @tg: verifies:: [[openspec:tg-sessions#Answers to questions#Question answered]]
  // @lat: [[tests/tg-sessions#Answers to questions]]
  it('reads answers as the words of the person, tied to the question', () => {
    expect(ask('The user answered: "Which store?"="In memory".')).toMatchObject({ n: 3, role: 'user', kind: 'answer', tool: 'AskUserQuestion', callId: 'q1', text: 'The user answered: "Which store?"="In memory".' });
    expect(ask('The user answered: "Which store?"=""Quoted" name"').kind).toBe('answer');
    expect(ask('In a new wording: in memory', {}, { toolUseResult: { answers: { 'Which store?': 'In memory' } } }).kind).toBe('answer');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Answers to questions#Question refused]]
  it('leaves a refusal without words, a failure and no answer as tool results', () => {
    expect(ask(REFUSED, { is_error: true })).toMatchObject({ role: 'tool', kind: 'tool_result', rejected: true });
    expect(ask(`${REFUSED} To tell you how to proceed, the user said:\n`, { is_error: true }).kind).toBe('tool_result');
    expect(ask(`${REFUSED} To tell you how to proceed, the user said:\nThe user wants to clarify these questions.\n- "Which store?"\n  (No answer provided)`, { is_error: true }).kind).toBe('tool_result');
    expect(ask('InputValidationError: "a"="b"', { is_error: true }).kind).toBe('tool_result');
    expect(ask('No response after 60s').kind).toBe('tool_result');
    expect(ask('The user answered: "Which store?"="".').kind).toBe('tool_result');
  });

  // @tg: verifies:: [[openspec:tg-sessions#Answers to questions#Question refused with a reason]]
  it('reads a refusal with words as an answer that refused', () => {
    expect(ask(`${REFUSED} To tell you how to proceed, the user said:\nask me tomorrow`, { is_error: true })).toMatchObject({ role: 'user', kind: 'answer', rejected: true });
    expect(ask(`${REFUSED} To tell you how to proceed, the user said:\nThe user wants to clarify these questions.\n- "Which store?"\n  Answer: In memory`, { is_error: true }).kind).toBe('answer');
  });

  it('leaves the results of other tools alone', () => {
    const r = read(prompt('go'), call('b1', 'Bash', { command: 'env' }), result('b1', 'x"="y'));
    expect(r.turns[2]!.kind).toBe('tool_result');
  });

  // @tg: verifies:: [[openspec:tg-harvest#Candidate detectors#Answer not cited]]
  it('is not cited by a harvest detector, while its refusal still counts', () => {
    const question = { questions: [{ question: 'we decided to use Redis?' }] };
    const edit = [call('e1', 'Edit', { file_path: '/work/app/a.ts', old_string: 'a', new_string: 'b' }), result('e1', 'ok')];
    const detect = (turns: Turn[]) => detectCandidates({ agent: 'claude', id: 's1', cwd: null, started: '', ended: '' }, turns, toEpisodes(turns));
    expect(detect(read(prompt('go'), call('q1', 'AskUserQuestion', question), result('q1', 'The user answered: "we decided to use Redis?"="yes"'), ...edit).turns)).toEqual([]);
    const refused = detect(read(prompt('go'), call('q1', 'AskUserQuestion', question), result('q1', `${REFUSED} the user said: no`, { is_error: true }), prompt('migrations belong to the platform team')).turns);
    expect(refused.map((d) => [d.detector, d.turns])).toEqual([['rejected', [2, 4]]]);
  });
});

describe('redaction of queued messages and answers', () => {
  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Token in a queued message or answer]]
  // @lat: [[tests/tg-sessions#Redaction of new turns]]
  it('replaces a token in both', () => {
    const { turns } = read(prompt('go'), queued(`use ${TOKEN}`), call('q1', 'AskUserQuestion', {}), result('q1', `The user answered: "Which token?"="${TOKEN}"`));
    const r = redactTurns(turns);
    expect(JSON.stringify(r.turns)).not.toContain(TOKEN);
    expect(r.counts).toEqual({ 'github-token': 2 });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Private marker in a queued message]]
  it('makes the whole episode private, and only that one', () => {
    const { turns } = read(prompt('first'), said('a'), queued('tg:private please'), queued('more'), said('b'), prompt('second'));
    expect(redactTurns(turns).turns.map((t) => t.text)).toEqual(['[private]', '[private]', '[private]', '[private]', '[private]', 'second']);
  });

  it('keeps a session out when a queued message or an answer says tg:no-index', () => {
    expect(excludedByPerson(read(prompt('go'), queued('tg:no-index')).turns)).toBe(true);
    expect(excludedByPerson([ask('The user answered: "Which store?"="tg:no-index"')])).toBe(true);
    expect(excludedByPerson([ask('No response to tg:no-index')])).toBe(false);
  });
});

describe('numbers between turns', () => {
  const session = (turns: Turn[]) => ({ agent: 'claude' as const, id: '5f1c2a9e-1', turns: turns.length, between: turns.map((t) => t.n).filter((n) => !Number.isInteger(n)), episodes: toEpisodes(turns) });

  // @tg: verifies:: [[openspec:tg-sessions#Session anchors#Anchors survive the new turns]]
  // @lat: [[tests/tg-sessions#Anchors survive new turns]]
  it('keeps the number of every other turn and episode', () => {
    const before = [prompt('one'), said('two'), prompt('three'), said('four')];
    const old = read(...before).turns;
    const now = read(before[0]!, before[1]!, queued('x'), queued('y'), before[2]!, before[3]!).turns;
    expect(now.filter((t) => !t.queued)).toEqual(old);
    expect(now.filter((t) => t.queued).map((t) => turnNumber(t.n))).toEqual(['2.01', '2.02']);
    const at = (a: string) => resolveAnchor(`session:claude/5f1c2a9e${a}`, [session(now)]);
    expect(at('#t3')).toMatchObject({ kind: 'ok', from: 3, to: 3, episode: 2 });
    expect(at('#e2')).toMatchObject({ kind: 'ok', from: 3, to: 4 });
    expect(at('#e1')).toMatchObject({ kind: 'ok', from: 1, to: 2.02 });
    expect(at('#t2.01')).toMatchObject({ kind: 'ok', from: 2.01, episode: 1 });
    expect(at('#t1-t2.02')).toMatchObject({ kind: 'ok', from: 1, to: 2.02 });
    expect(at('')).toMatchObject({ kind: 'ok', from: 1, to: 4 });
    expect(at('#t5')).toMatchObject({ kind: 'range', message: 'session 5f1c2a9e has 4 turns' });
    expect(at('#t2.03')).toMatchObject({ kind: 'range', message: 'session 5f1c2a9e has 4 turns and none numbered 2.03' });
  });

  it('covers a whole session that starts or ends with a queued message', () => {
    const { turns } = read(queued('early'), prompt('go'), queued('late'));
    expect(resolveAnchor('session:claude/5f1c2a9e', [session(turns)])).toMatchObject({ from: 0.01, to: 1.01 });
    expect(resolveAnchor('session:claude/5f1c2a9e#t0.01', [session(turns)])).toMatchObject({ kind: 'ok' });
  });

  it('writes and reads back numbers in order, past ten and past ninety-nine', () => {
    const numbers = Array.from({ length: 250 }, (_, i) => numberBetween(2952, i + 1));
    expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
    expect(new Set(numbers).size).toBe(250);
    expect(numbers.every((n) => n > 2952 && n < 2953)).toBe(true);
    for (const n of numbers) expect(parseAnchor(formatAnchor({ agent: 'claude', id: '5f1c2a9e', turns: [n, n] }))?.turns).toEqual([n, n]);
    expect(turnNumber(numbers[9]!)).toBe('2952.10');
    for (const bad of ['#t2.1', '#t0', '#t2.', '#t3-t2.01']) expect(parseAnchor(`session:claude/5f1c2a9e${bad}`)).toBeNull();
  });
});
