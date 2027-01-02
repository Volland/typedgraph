import { execFileSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { start } from '../src/command.mjs';
import { editorTitle, editorUrl, parseEditor } from '../src/editor.mjs';
import { editHref } from '../src/links.js';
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
    const r = await explore(root, ['--editor', `local:${editor.command}`, '--editor-cooldown', '0']);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor).toEqual({ title: `Edit in ${editor.command} (local)`, url: null });
    expect((await r.edit('src/auth.ts')).status).toBe(200);
    await vi.waitFor(() => expect(editor.starts()).toEqual([['--wait', join(root, 'src/auth.ts')]]), 5000);
    // The shell does not read the name.
    expect((await r.edit(name)).status).toBe(200);
    await vi.waitFor(() => expect(editor.starts()[1]).toEqual(['--wait', join(root, name)]), 5000);
  });

  // @tg: verifies:: [[openspec:explorer#Open in an editor#No editor given]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#No editor given]]
  it('opens nothing without the option, which a config file cannot give', async () => {
    const root = makeProject();
    const r = await explore(root, []);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor).toBeNull();
    expect((await r.edit('src/auth.ts')).status).toBe(405);
    expect(r.out).not.toContain('Warning');
    write(root, '.tg/explorer.json', '{"editor": "code"}');
    expect(await explore(root, [])).toMatchObject({ exit: 2, err: expect.stringContaining('unknown key "editor"') as string });
    for (const command of ['build', 'preview']) expect((await explore(root, [command, '--editor', 'local:code'])).err).toContain(`${command} has no option --editor`);
  });

  // @tg: verifies:: [[openspec:explorer#Open in an editor#Editor not found]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Editor not found]]
  it('tells when the command does not start', async () => {
    const r = await explore(makeProject(), ['--editor', 'local:no-such-editor -n']);
    const a = await r.edit('src/auth.ts');
    expect(a.status).toBe(500);
    expect(a.text).toContain('the program was not found');
  });

  // @tg: verifies:: [[openspec:explorer#Editor requests refused#File not shown]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#File not shown]]
  it('opens only the files that the pages show', async () => {
    const [root, editor] = [makeProject(), makeEditor()];
    write(root, '.gitignore', '.env\n');
    write(root, '.env', 'KEY=1\n');
    symlinkSync('/etc/hosts', join(root, 'src/out.ts'));
    const r = await explore(root, ['--editor', `local:${editor.command}`, '--editor-cooldown', '0', '--test', 'stats']);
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
    const r = await explore(makeProject(), ['--editor', `local:${editor.command}`, '--editor-cooldown', '0']);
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
    const r = await explore(root, ['--editor', `local:${editor.command}`]);
    // A refused file does not use up the turn.
    expect((await r.edit('.env')).status).toBe(404);
    const both = await Promise.all([r.edit('src/auth.ts'), r.edit('src/auth.ts')]);
    expect(both.map((a) => a.status).sort()).toEqual([200, 429]);
    const late = both.find((a) => a.status === 429)!;
    expect(late.headers['retry-after']).toBe('10');
    expect(late.text).toContain('Wait 10 more seconds');
    const short = await explore(root, ['--editor', `local:${editor.command}`, '--editor-cooldown', '2']);
    expect((await short.edit('src/auth.ts')).status).toBe(200);
    expect((await short.edit('src/auth.ts')).text).toMatch(/Wait (1 more second|2 more seconds) /);
    await vi.waitFor(async () => expect((await short.edit('src/auth.ts')).status).toBe(200), 5000);
    await vi.waitFor(() => expect(editor.starts()).toHaveLength(3), 5000);
  });

  // @tg: verifies:: [[openspec:explorer#Editor warning#Editor on the network]] {level: integration}
  // @tg: verifies:: [[openspec:explorer#Editor warning#Editor on this machine]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Warned about]]
  it('warns in red, below the warning about the network', async () => {
    const root = makeProject();
    const shared = (await explore(root, ['--host', '--editor', 'local:code -n'], true)).out;
    const [yellow, red] = ['\x1b[33mWarning: anyone who can reach', '\x1b[31mWarning: anyone who can reach this machine on the network can make it run this command, with any file that the pages show: code -n'].map((w) => shared.indexOf(w));
    expect(yellow).toBeGreaterThan(0);
    expect(red).toBeGreaterThan(yellow!);
    const local = (await explore(root, ['--editor', 'local:code'], true)).out;
    expect(local).toContain('\x1b[31mWarning: the pages can run this command on this machine, with any file that they show: code');
    expect(local).not.toContain('\x1b[33m');
  });

  // @tg: verifies:: [[openspec:explorer#Open in an editor#Command of several words]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Command of several words]]
  it('runs the command as a shell script, and tells when it ends with an error', async () => {
    const [root, editor] = [makeProject(), makeEditor()];
    const r = await explore(root, ['--editor', `local:FLAG=two; ${editor.command} "$FLAG"`]);
    expect((await r.edit('src/auth.ts')).status).toBe(200);
    expect(editor.starts()).toEqual([['--wait', 'two', join(root, 'src/auth.ts')]]);
    const bad = await explore(root, ['--editor', 'local:exit 3 #']);
    expect((await bad.edit('src/auth.ts')).text).toContain('it ended with code 3');
    const long = await explore(root, ['--editor', 'local:sleep 3 #']);
    expect((await long.edit('src/auth.ts')).status).toBe(200);
  });

  // @tg: verifies:: [[openspec:explorer#Editor links#Nothing runs]] {level: integration}
  // @tg: verifies:: [[openspec:explorer#Editor warning#Links only]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Nothing runs]]
  it('runs nothing and warns of nothing where the editor is an address', async () => {
    const root = makeProject();
    const r = await explore(root, ['--editor', 'url:vscode'], true);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor).toEqual({ title: 'Edit in VS Code', url: `vscode://file${root}/\${relativeFile}:\${lineNumber}:\${columnNumber}` });
    expect((await r.edit('src/auth.ts')).status).toBe(405);
    expect(r.out).not.toContain('Warning');
    expect((await explore(root, ['--host', '--editor', 'url:file'], true)).out).not.toContain('\x1b[31m');
  });

  // @tg: verifies:: [[openspec:explorer#Editor links#GitHub]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#GitHub]]
  it('links to the given or the checked-out branch on GitHub', async () => {
    const root = makeProject();
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    const at = (branch: string | null, of = root): string | null => editorUrl({ kind: 'github', repository: 'a/b.c', branch }, of);
    expect(at('fix/#1')).toBe('https://github.com/a/b.c/edit/fix/%231/${relativeFile}');
    expect((await explore(root, ['--editor', 'url:github:a/b'])).err).toContain('No branch is checked out');
    git('init', '-q');
    git('symbolic-ref', 'HEAD', 'refs/heads/feat/x');
    expect(at(null)).toBe('https://github.com/a/b.c/edit/feat/x/${relativeFile}');
    expect(at('main', join(root, 'src'))).toBe('https://github.com/a/b.c/edit/main/src/${relativeFile}');
  });

  // @lat: [[tests/tg-explorer#Editor#Addresses escaped]]
  it('escapes names in an address', () => {
    expect(editorUrl({ kind: 'file' }, '/a b/${relativeFile}#1')).toBe('file:///a%20b/$%7BrelativeFile%7D%231/${relativeFile}');
    expect(editHref('file:///p/${relativeFile}:${lineNumber}:${columnNumber}', 'src/a $& #?.ts', 7)).toBe('file:///p/src/a%20%24%26%20%23%3F.ts:7:1');
  });

  // @tg: verifies:: [[openspec:explorer#Editor title#Said by default]] {level: unit}
  // @tg: verifies:: [[openspec:explorer#Editor title#Chosen title]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Title of the button]]
  it('names the button after the editor, or as the option says', async () => {
    const said = ['local:code -n', 'url:vscode', 'url:github:a/b', 'url:file'].map((v) => editorTitle(parseEditor(v) as Parameters<typeof editorTitle>[0]));
    expect(said).toEqual(['Edit in code -n (local)', 'Edit in VS Code', 'Edit on GitHub', 'Edit file']);
    const r = await explore(makeProject(), ['--editor', 'url:github:a/b:main', '--editor-title', 'Propose a <b>change</b>']);
    expect((JSON.parse((await ask(r.port, '/api/index')).text) as Index).editor?.title).toBe('Propose a <b>change</b>');
    for (const argv of [['--editor-title', 'Edit'], ['--editor', 'url:file', '--editor-title', ' '], ['build', '--editor-title', 'Edit']]) expect(await explore(makeProject(), argv), argv.join(' ')).toMatchObject({ exit: 2, err: expect.stringContaining('--editor-title') as string });
  });

  // @tg: verifies:: [[openspec:explorer#Editor option#Forms]] {level: unit}
  // @tg: verifies:: [[openspec:explorer#Editor option#Not supported]] {level: integration}
  // @lat: [[tests/tg-explorer#Editor#Forms of the option]]
  it('takes a command or a known address, and names what it does not take', async () => {
    expect(parseEditor('local: code  -n ')).toEqual({ kind: 'local', script: 'code  -n' });
    expect(parseEditor('local:FOO="${HOME}" code')).toEqual({ kind: 'local', script: 'FOO="${HOME}" code' });
    expect([parseEditor('url:vscode'), parseEditor('url:file')]).toEqual([{ kind: 'vscode' }, { kind: 'file' }]);
    expect(parseEditor('url:github:a/b.c')).toEqual({ kind: 'github', repository: 'a/b.c', branch: null });
    expect(parseEditor('url:github:a/b:fix/x')).toEqual({ kind: 'github', repository: 'a/b', branch: 'fix/x' });
    const wrong: [string, string][] = [['code', 'such as "local:code"'], ['local:', 'needs a command'], ['local:code ${file}', 'cannot fill in ${file} yet'], ['url:vscode://file/${file}', 'cannot fill in ${file} yet'], ['url:idea', 'does not know url:idea'], ['url:https://example.com', 'does not know url:https'], ['url:github:a', 'url:github:<owner>/<repository>'], ['url:github:a/b/c', 'url:github:<owner>/<repository>']];
    for (const [value, told] of wrong) expect(await explore(makeProject(), ['--editor', value]), value).toMatchObject({ exit: 2, err: expect.stringContaining(told) as string });
    for (const argv of [['--editor'], ['--editor-cooldown', '5'], ['--editor', 'url:vscode', '--editor-cooldown', '5'], ['--editor', 'local:code', '--editor-cooldown', '-1'], ['--editor', 'local:code', '--editor-cooldown', 'x']]) expect(await explore(makeProject(), argv), argv.join(' ')).toMatchObject({ exit: 2 });
  });
});

