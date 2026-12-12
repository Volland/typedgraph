import { describe, expect, it } from 'vitest';
import { excludedByPerson, isDroppedFile, redactText, redactTurns, type Turn } from '../src/index.js';

const turn = (n: number, kind: Turn['kind'], text: string, extra: Partial<Turn> = {}): Turn => ({ n, role: kind === 'prompt' ? 'user' : kind === 'tool_result' ? 'tool' : 'assistant', kind, text, at: '2026-12-10T00:00:00Z', ...extra });

// Planted values, built at run time so no secret scanner flags this file.
const fake = {
  aws: `AKIA${'Q'.repeat(16)}`,
  github: `ghp_${'a1B2'.repeat(9)}`,
  gitlab: `glpat-${'x'.repeat(20)}`,
  slack: `xoxb-${'1'.repeat(12)}-abc`,
  stripe: `sk_live_${'Z'.repeat(24)}`,
  anthropic: `sk-ant-api03-${'k'.repeat(30)}`,
  openai: `sk-proj-${'o'.repeat(30)}`,
  jwt: `eyJ${'h'.repeat(12)}.eyJ${'p'.repeat(12)}.${'s'.repeat(12)}`,
  pem: `-----BEGIN RSA PRIVATE KEY-----\n${'M'.repeat(40)}\n-----END RSA PRIVATE KEY-----`,
};

describe('redaction', () => {
  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Token in a prompt]]
  // @lat: [[tests/tg-sessions#Redaction]]
  it('replaces a GitHub token in a prompt', () => {
    const { turns, counts } = redactTurns([turn(1, 'prompt', `push with ${fake.github} please`)]);
    expect(turns[0]!.text).toBe('push with [redacted:github-token] please');
    expect(counts).toEqual({ 'github-token': 1 });
  });

  it.each([
    ['aws-access-key', fake.aws],
    ['gitlab-token', fake.gitlab],
    ['slack-token', fake.slack],
    ['stripe-key', fake.stripe],
    ['anthropic-key', fake.anthropic],
    ['openai-key', fake.openai],
    ['jwt', fake.jwt],
    ['private-key', fake.pem],
  ])('replaces a %s', (kind, value) => {
    const counts: Record<string, number> = {};
    const out = redactText(`value: ${value} end`, {}, counts);
    expect(out).toContain(`[redacted:${kind}]`);
    expect(out).not.toContain(value);
    expect(counts).toEqual({ [kind]: 1 });
  });

  it('keeps the key of an assignment and the host of a URL', () => {
    expect(redactText('DB_PASSWORD=hunter2hunter export API_KEY="abcd1234efgh"')).toBe('DB_PASSWORD=[redacted:assignment] export API_KEY="[redacted:assignment]"');
    expect(redactText('git clone https://bob:s3cretpass@example.com/repo.git')).toBe('git clone https://[redacted:url-credentials]@example.com/repo.git');
  });

  it('leaves commit hashes, UUIDs, paths and ordinary code unchanged', () => {
    const text = 'commit 3f9c2a1b7e4d5c6f8a9b0c1d2e3f4a5b6c7d8e9f in 5f1c2a9e-0000-4000-8000-000000000001 at src/auth/token.ts: const token = getToken(); password = input.value;';
    expect(redactText(text)).toBe(text);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Environment file read]]
  it('drops a read of an environment file whole', () => {
    const { turns } = redactTurns([
      turn(1, 'tool_call', 'Read ./.env', { tool: 'Read', callId: 'c1', files: ['.env'] }),
      turn(2, 'tool_result', 'DATABASE_URL=postgres://u:p@h/db', { tool: 'Read', callId: 'c1', files: ['.env'] }),
    ]);
    expect(turns[1]!.text).toBe('[dropped:.env]');
    expect(JSON.stringify(turns)).not.toContain('postgres');
  });

  it('drops the output of a shell command that prints a secret file', () => {
    const { turns } = redactTurns([turn(1, 'tool_call', 'cat .env.local', { tool: 'Bash', callId: 'c1', command: 'cat .env.local' }), turn(2, 'tool_result', 'TOKEN=abc', { callId: 'c1' })]);
    expect(turns[1]!.text).toBe('[dropped:.env.local]');
  });

  it('matches the drop globs on base names', () => {
    expect(isDroppedFile('config/.env.production')).toBe(true);
    expect(isDroppedFile('certs/server.pem')).toBe(true);
    expect(isDroppedFile('home/.ssh/id_ed25519.pub')).toBe(true);
    expect(isDroppedFile('src/env.ts')).toBe(false);
    expect(isDroppedFile('secrets/vault.json', ['vault.json'])).toBe(true);
  });

  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Project pattern]]
  it('applies project patterns', () => {
    const { turns, counts } = redactTurns([turn(1, 'prompt', 'ticket ACME-123456 is open')], { patterns: ['ACME-[0-9]{6}'] });
    expect(turns[0]!.text).toBe('ticket [redacted:project] is open');
    expect(counts).toEqual({ project: 1 });
  });

  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Private marker]]
  // @lat: [[tests/tg-sessions#Private episodes]]
  it('reduces every turn of a private episode to [private], keeping tools and files', () => {
    const { turns } = redactTurns([
      turn(1, 'prompt', 'public work'),
      turn(2, 'prompt', 'tg:private: fix the salary export'),
      turn(3, 'tool_call', 'Edit', { tool: 'Edit', files: ['src/pay.ts'], command: 'x' }),
      turn(4, 'prompt', 'back to public work'),
    ]);
    expect(turns.map((t) => t.text)).toEqual(['public work', '[private]', '[private]', 'back to public work']);
    expect(turns[2]).toMatchObject({ n: 3, tool: 'Edit', files: ['src/pay.ts'], private: true });
    expect(turns[2]!.command).toBeUndefined();
  });

  // @tg: verifies:: [[openspec:tg-sessions#Redaction before caching#Session not indexed]]
  it('sees a session the person asked to keep out', () => {
    expect(excludedByPerson([turn(1, 'prompt', 'tg:no-index this is personal')])).toBe(true);
    expect(excludedByPerson([turn(1, 'text', 'tg:no-index said by the agent')])).toBe(false);
  });
});
