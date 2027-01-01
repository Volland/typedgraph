import { symlinkSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { start } from '../src/command.mjs';
import { commandWords } from '../src/editor.mjs';
import type { Index } from '../src/types.js';
import { makeEditor } from './support/editor.js';
import { ask, makeProject, removeProjects, write } from './support/project.js';

const open: Server[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await new Promise((done) => s.close(done));
  removeProjects();
});

async function explore(cwd: string, argv: string[], color = false) {
  const text = { out: '', err: '' };
  const r = await start(argv, { cwd, out: (t) => (text.out += t), err: (t) => (text.err += t), assets: { js: '', css: '' }, version: '1.2.3', color: { out: color, err: color }, defaultPort: 20000 + Math.floor(Math.random() * 30000) });
  if ('server' in r) open.push(r.server);
  const port = 'server' in r ? r.port : 0;
  const edit = (file: string, options: Parameters<typeof ask>[2] = {}) => ask(port, `/api/edit?file=${encodeURIComponent(file)}`, { method: 'POST', host: `localhost:${port}`, origin: `http://localhost:${port}`, ...options });
  return { ...text, port, edit, exit: 'exit' in r ? r.exit : null };
}

describe('the editor', () => {
  // @tg: verifies:: [[openspec:explorer#Open in an editor#File opened]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#File opened]]
  it('starts the command with its own arguments and the path of the file', async () => {
    const [root, editor] = [makeProject(), makeEditor()];
    const name = 'src/a $(touch x) & "b".ts';
    write(root, name, 'export const a = 1;\n');
    const r = await explore(root, ['--editor', editor.command, '--editor-cooldown', '0']);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor).toBe(true);
    expect((await r.edit('src/auth.ts')).status).toBe(200);
    await vi.waitFor(() => expect(editor.starts()).toEqual([['--wait', join(root, 'src/auth.ts')]]), 5000);
    // No shell reads the name.
    expect((await r.edit(name)).status).toBe(200);
    await vi.waitFor(() => expect(editor.starts()[1]).toEqual(['--wait', join(root, name)]), 5000);
  });

  // @tg: verifies:: [[openspec:explorer#Open in an editor#No editor given]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#No editor given]]
  it('opens nothing without the option, which a config file cannot give', async () => {
    const root = makeProject();
    const r = await explore(root, []);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor).toBe(false);
    expect((await r.edit('src/auth.ts')).status).toBe(405);
    expect(r.out).not.toContain('Warning');
    write(root, '.tg/explorer.json', '{"editor": "code"}');
    expect(await explore(root, [])).toMatchObject({ exit: 2, err: expect.stringContaining('unknown key "editor"') as string });
    for (const command of ['build', 'preview']) expect((await explore(root, [command, '--editor', 'code'])).err).toContain(`${command} has no option --editor`);
  });

  // @tg: verifies:: [[openspec:explorer#Open in an editor#Editor not found]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Editor not found]]
  it('tells when the command does not start', async () => {
    const r = await explore(makeProject(), ['--editor', 'no-such-editor -n']);
    const a = await r.edit('src/auth.ts');
    expect(a.status).toBe(500);
    expect(a.text).toContain('no-such-editor did not start');
  });

  // @tg: verifies:: [[openspec:explorer#Editor requests refused#File not shown]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#File not shown]]
  it('opens only the files that the pages show', async () => {
    const [root, editor] = [makeProject(), makeEditor()];
    write(root, '.gitignore', '.env\n');
    write(root, '.env', 'KEY=1\n');
    symlinkSync('/etc/hosts', join(root, 'src/out.ts'));
    const r = await explore(root, ['--editor', editor.command, '--editor-cooldown', '0', '--test', 'stats']);
    for (const file of ['', '.env', '../secret.txt', '/etc/passwd', join(root, 'src/auth.ts'), 'src', 'src/out.ts', 'src/../src/auth.ts', 'src/none.ts', 'test/auth.test.ts', '--version']) expect((await r.edit(file)).status, file).toBe(404);
    // A file that may be opened, to know that the others had time to.
    await r.edit('src/auth.ts');
    await vi.waitFor(() => expect(editor.starts()).toHaveLength(1), 5000);
    expect(editor.starts()[0]!.at(-1)).toBe(join(root, 'src/auth.ts'));
  });

  // @tg: verifies:: [[openspec:explorer#Editor requests refused#Page elsewhere]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Page elsewhere]]
  it('refuses a request that no page of the explorer made', async () => {
    const editor = makeEditor();
    const r = await explore(makeProject(), ['--editor', editor.command, '--editor-cooldown', '0']);
    for (const origin of ['http://evil.example', `http://localhost:${r.port + 1}`, `https://localhost:${r.port}`, 'null', undefined]) expect((await r.edit('src/auth.ts', { origin })).status, origin).toBe(403);
    expect((await r.edit('src/auth.ts', { host: 'evil.example', origin: 'http://evil.example' })).status).toBe(403);
    expect((await r.edit('src/auth.ts', { method: 'GET' })).status).toBe(404);
    expect((await r.edit('src/auth.ts', { method: 'PUT' })).status).toBe(405);
    expect((await ask(r.port, '/api/index', { method: 'POST', origin: `http://127.0.0.1:${r.port}` })).status).toBe(405);
    await r.edit('src/auth.ts');
    await vi.waitFor(() => expect(editor.starts()).toHaveLength(1), 5000);
  });

  // @tg: verifies:: [[openspec:explorer#Editor cooldown#Opened again too soon]] {level: integration}
  // @tg: verifies:: [[openspec:explorer#Editor cooldown#Cooldown changed]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Opened again too soon]]
  it('starts the command once in ten seconds, or as often as the option says', async () => {
    const root = makeProject();
    const editor = makeEditor();
    const r = await explore(root, ['--editor', editor.command]);
    // A refused file does not use up the turn.
    expect((await r.edit('.env')).status).toBe(404);
    const both = await Promise.all([r.edit('src/auth.ts'), r.edit('src/auth.ts')]);
    expect(both.map((a) => a.status).sort()).toEqual([200, 429]);
    const late = both.find((a) => a.status === 429)!;
    expect(late.headers['retry-after']).toBe('10');
    expect(late.text).toContain('Wait 10 more seconds');
    const short = await explore(root, ['--editor', editor.command, '--editor-cooldown', '0.5']);
    expect((await short.edit('src/auth.ts')).status).toBe(200);
    expect((await short.edit('src/auth.ts')).text).toContain('Wait 1 more second ');
    await vi.waitFor(async () => expect((await short.edit('src/auth.ts')).status).toBe(200), 5000);
    await vi.waitFor(() => expect(editor.starts()).toHaveLength(3), 5000);
  });

  // @tg: verifies:: [[openspec:explorer#Editor warning#Editor on the network]] {level: integration}
  // @tg: verifies:: [[openspec:explorer#Editor warning#Editor on this machine]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Warned about]]
  it('warns in red, below the warning about the network', async () => {
    const root = makeProject();
    const shared = (await explore(root, ['--host', '--editor', 'code -n'], true)).out;
    const [yellow, red] = ['\x1b[33mWarning: anyone who can reach', '\x1b[31mWarning: anyone who can reach this machine on the network can make it start "code"'].map((w) => shared.indexOf(w));
    expect(yellow).toBeGreaterThan(0);
    expect(red).toBeGreaterThan(yellow!);
    const local = (await explore(root, ['--editor', 'code'], true)).out;
    expect(local).toContain('\x1b[31mWarning: the pages can start "code" on this machine');
    expect(local).not.toContain('\x1b[33m');
  });

  // @lat: [[tests/tg-explorer#Editor#Command in words]]
  it('splits the command at spaces outside quotes', async () => {
    expect(commandWords('code')).toEqual(['code']);
    expect(commandWords(' code  --goto -n ')).toEqual(['code', '--goto', '-n']);
    expect(commandWords(String.raw`"C:\Program Files\Code.exe" --name='my window' ""`)).toEqual([String.raw`C:\Program Files\Code.exe`, '--name=my window', '']);
    for (const bad of ['', '  ', '""', '"code', "code 'x"]) expect(commandWords(bad), bad).toBeNull();
    for (const argv of [['--editor'], ['--editor', '"code'], ['--editor-cooldown', '5'], ['--editor', 'code', '--editor-cooldown', '-1'], ['--editor', 'code', '--editor-cooldown', 'x']]) expect(await explore(makeProject(), argv), argv.join(' ')).toMatchObject({ exit: 2 });
  });
});
