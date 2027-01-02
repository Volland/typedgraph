import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Seconds between two starts of the editor without `--editor-cooldown`. */
export const DEFAULT_COOLDOWN = 10;

/** How long a command is watched for a failure; one that still runs then counts as started. */
const WATCHED_MS = 1000;

/** What `--editor` names: a command to run on this machine, or links that the browser opens. */
export type EditorOption =
  | { kind: 'local'; script: string }
  | { kind: 'vscode' }
  | { kind: 'file' }
  | { kind: 'github'; repository: string; branch: string | null };

const KINDS = 'local:<command>, url:vscode, url:github:<owner>/<repository>[:<branch>] or url:file';
/** Names kept for templates, so that a command written for them does not run with an empty value today. */
const VARIABLE = /\$\{(?:workspaceFolder|file|relativeFile|relativeFileDirname|fileBasename|fileBasenameNoExtension|fileExtname|fileDirname|fileDirnameBasename|lineNumber|columnNumber|colNumber)\}/;

/** Read the value of `--editor`, or tell what is wrong with it. */
// @tg: implements:: [[openspec:explorer#Editor option]]
export function parseEditor(value: string): EditorOption | { problem: string } {
  const [, scheme, rest = ''] = /^(local|url):(.*)$/s.exec(value.trim()) ?? [];
  if (!scheme) return { problem: `--editor needs ${KINDS}, such as "local:${/^[\w./ -]+$/.test(value.trim()) ? value.trim() : 'code'}"` };
  const given = rest.trim();
  const variable = VARIABLE.exec(given)?.[0];
  if (variable) return { problem: `--editor cannot fill in ${variable} yet; ${scheme === 'local' ? 'the file is added after the command' : 'use url:vscode, url:github:<owner>/<repository> or url:file'}` };
  if (scheme === 'local') return given ? { kind: 'local', script: given } : { problem: '--editor local: needs a command, such as "local:code"' };
  if (given === 'vscode' || given === 'file') return { kind: given };
  const github = /^github:([\w.-]+\/[\w.-]+)(?::([^\s:]+))?$/.exec(given);
  if (github) return { kind: 'github', repository: github[1]!, branch: github[2] ?? null };
  return { problem: given.startsWith('github:') ? '--editor needs url:github:<owner>/<repository>, with :<branch> after it if wanted' : `--editor does not know url:${given}; it takes ${KINDS}` };
}

/** What the button says without `--editor-title`. */
// @tg: implements:: [[openspec:explorer#Editor title]]
export function editorTitle(option: EditorOption): string {
  if (option.kind === 'local') return `Edit in ${option.script} (local)`;
  return { vscode: 'Edit in VS Code', github: 'Edit on GitHub', file: 'Edit file' }[option.kind];
}

const git = (root: string, ...args: string[]): string | null => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r?\n$/, '');
  } catch {
    return null;
  }
};
const inPath = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

/**
 * The address that opens a file of the project, with `${relativeFile}`, `${lineNumber}` and `${columnNumber}` for the
 * page to fill in; null when GitHub needs a branch and none is given or checked out.
 */
// @tg: implements:: [[openspec:explorer#Editor links]] {confidence: partial}
export function editorUrl(option: Exclude<EditorOption, { kind: 'local' }>, root: string): string | null {
  const folder = pathToFileURL(root).href.replace(/\/$/, '');
  if (option.kind === 'file') return `${folder}/\${relativeFile}`;
  if (option.kind === 'vscode') return `vscode://file${new URL(folder).pathname.replace(/\/$/, '')}/\${relativeFile}:\${lineNumber}:\${columnNumber}`;
  const branch = option.branch ?? git(root, 'symbolic-ref', '--short', 'HEAD');
  if (!branch) return null;
  // The project may be a folder of the repository.
  const prefix = git(root, 'rev-parse', '--show-prefix') ?? '';
  return `https://github.com/${option.repository}/edit/${inPath(branch)}/${inPath(prefix)}\${relativeFile}`;
}

export type Opened = { ok: true } | { wait: number } | { failed: string };

/** Start a script in the system's shell with the file as its last argument. The shell never reads the file's name as a script. */
function run(script: string, path: string) {
  if (process.platform !== 'win32') return spawn('/bin/sh', ['-c', `${script} "$1"`, 'tg-explorer', path], { detached: true, stdio: 'ignore' });
  // cmd.exe fills in a variable once, and no Windows file name has a quote that could end the quoted part.
  return spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/v:off', '/s', '/c', `"${script} "%TG_EXPLORER_FILE%""`], { env: { ...process.env, TG_EXPLORER_FILE: path }, windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
}

/**
 * Opens files with the command that `--editor local:` names, at most once per cooldown for all pages together. Callers
 * decide which files may be opened.
 */
// @tg: implements:: [[openspec:explorer#Editor cooldown]]
// @tg: implements:: [[explorer#Editor started on request]]
// @lat: [[explorer#Editor started on request]]
export class Editor {
  private last = -Infinity;

  constructor(private readonly script: string, private readonly cooldown = DEFAULT_COOLDOWN) {}

  async open(path: string): Promise<Opened> {
    const wait = this.last + this.cooldown * 1000 - performance.now();
    if (wait > 0) return { wait: Math.ceil(wait / 1000) };
    // A failed start counts too: the limit is there for what a request can set off.
    this.last = performance.now();
    return new Promise((done) => {
      const failed = (why: string): void => done({ failed: `The editor command did not work: ${why}` });
      try {
        // Detached where a shell is a process group of its own, so that Ctrl+C here leaves the editor open.
        const child = run(this.script, path);
        const started = setTimeout(() => done({ ok: true }), WATCHED_MS);
        child.unref();
        child.once('error', (e) => {
          clearTimeout(started);
          failed(e.message);
        });
        child.once('exit', (code) => {
          clearTimeout(started);
          if (code === 0) done({ ok: true });
          else failed(code === 127 || code === 9009 ? 'the program was not found.' : `it ended with ${code === null ? 'a signal' : `code ${code}`}.`);
        });
      } catch (e) {
        failed((e as Error).message);
      }
    });
  }
}
