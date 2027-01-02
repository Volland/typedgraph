import { existsSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { NoLatDir, Project } from '../../cli/src/project.mjs';
import { findRoot, hasProject } from '../../cli/src/root.mjs';
import { buildSite, isBuild, mayWrite, writeSite } from './build.mjs';
import { CONFIG_PATH, ConfigError, readConfig, type ExplorerConfig } from './config.mjs';
import { LiveProject } from './live.mjs';
import { Model } from './model.mjs';
import { DEFAULT_COOLDOWN, Editor, editorTitle, editorUrl, parseEditor, type EditorOption } from './editor.mjs';
import { explorerServer, folderServer, type Assets } from './server.mjs';
import { AREAS, LEVELS } from './show.js';
import { banner, styledHelp, styles } from './style.mjs';
import type { Area, Level, Show } from './types.js';

export const DEFAULT_PORT = 4830;
/** Ports tried after the default one. */
const MORE_PORTS = 50;

/** Where `build` writes and `preview` looks, in the project. */
const DEFAULT_OUT = '.tg/dist/explorer';

const HELP = `Explore a project's OpenSpec requirements with the code, tests and design docs linked to them.

Usage: npx @typedgraph/explorer [command] [options]

Commands:
  dev      show the project and follow its files as they change (default)
  build    write a static site that any web host can serve, such as GitHub Pages
  preview  serve the site that build wrote, to look at it before publishing

Options:
  --dir <path>      the project's folder (default: this folder or the nearest one above it)
  --out <path>      build, preview: the site's folder (default: "out" in ${CONFIG_PATH},
                    else ${DEFAULT_OUT} in the project)
  --code <level>    dev, build: what to show of the code: full, stats (only how many places there
                    are) or off (default: "code" in ${CONFIG_PATH}, else full)
  --test <level>    dev, build: the same for the tests
  --docs <level>    dev, build: the same for the design docs
  --host [address]  dev, preview: listen on the network: on every address, or on this one
  --port <port>     dev, preview: use exactly this port (default: ${DEFAULT_PORT}, or the next free one)
  --editor <how>    dev: add a button that opens each shown file:
                      local:<command>  run this command with the file on this machine, such as
                                       "local:code"; whoever can open the page can then run it
                      url:vscode       in VS Code, by a link
                      url:github:<owner>/<repository>[:<branch>]
                                       on GitHub, to edit it there (default: the checked-out branch)
                      url:file         by a file:// link, which most browsers block
  --editor-title <text>
                    dev: what that button says (default: "Edit in VS Code", "Edit on GitHub",
                    "Edit file", or "Edit in <command> (local)")
  --editor-cooldown <seconds>
                    dev: how long local: waits before it runs again (default: ${DEFAULT_COOLDOWN}; 0: no wait)
  --version         print the version
  --help            print this help
`;

const COMMANDS = ['dev', 'build', 'preview'] as const;
type Command = (typeof COMMANDS)[number];
const ONLY: Record<string, Command[]> = { '--host': ['dev', 'preview'], '--port': ['dev', 'preview'], '--out': ['build', 'preview'], '--code': ['dev', 'build'], '--test': ['dev', 'build'], '--docs': ['dev', 'build'], '--editor': ['dev'], '--editor-title': ['dev'], '--editor-cooldown': ['dev'] };

export interface Options {
  command: Command;
  /** null: this machine only; '': every address; else the address or name to listen on. */
  host: string | null;
  port: number | null;
  dir: string | null;
  out: string | null;
  /** The levels given on the command line. */
  show: Partial<Show>;
  /** How files open in an editor. Only the command line gives it: a file of the project must not choose what runs. */
  editor: EditorOption | null;
  /** What the button for it says, other than the default. */
  editorTitle: string | null;
  /** Seconds between two starts of it. */
  editorCooldown: number | null;
}

/** An error to print without a stack; the command exits 2. */
class Failure extends Error {}
class UsageError extends Failure {}

export function parseOptions(argv: string[]): Options | 'help' | 'version' {
  const args = [...argv];
  const out: Options = { command: 'dev', host: null, port: null, dir: null, out: null, show: {}, editor: null, editorTitle: null, editorCooldown: null };
  if (args[0] !== undefined && !args[0].startsWith('-')) {
    const command = COMMANDS.find((c) => c === args[0]);
    if (!command) throw new UsageError(`unknown command ${args[0]}`);
    out.command = command;
    args.shift();
  }
  for (let arg = args.shift(); arg !== undefined; arg = args.shift()) {
    const [name, inline] = arg.startsWith('--') && arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    const value = (): string => {
      const v = inline ?? args.shift();
      if (!v || (inline === undefined && v.startsWith('-'))) throw new UsageError(`${name} needs a value`);
      return v;
    };
    if (name === '--help' || name === '-h') return 'help';
    if (name === '--version' || name === '-v') return 'version';
    if (ONLY[name] && !ONLY[name].includes(out.command)) throw new UsageError(`${out.command} has no option ${name}`);
    if (name === '--host') out.host = inline ?? (args[0] !== undefined && !args[0].startsWith('-') ? args.shift()! : '');
    else if (name === '--dir') out.dir = value();
    else if (name === '--out') out.out = value();
    else if (AREAS.some((a) => name === `--${a}`)) {
      const v = value();
      if (!LEVELS.includes(v as Level)) throw new UsageError(`${name} needs off, stats or full, not ${v}`);
      out.show[name.slice(2) as Area] = v as Level;
    } else if (name === '--editor') {
      const editor = parseEditor(value());
      if ('problem' in editor) throw new UsageError(editor.problem);
      out.editor = editor;
    } else if (name === '--editor-title') {
      out.editorTitle = value().trim();
      if (!out.editorTitle) throw new UsageError('--editor-title needs a text');
    } else if (name === '--editor-cooldown') {
      const v = value();
      if (!/^\d+(\.\d+)?$/.test(v)) throw new UsageError(`--editor-cooldown needs a number of seconds, not ${v}`);
      out.editorCooldown = Number(v);
    } else if (name === '--port') {
      const v = value();
      if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 65535) throw new UsageError(`--port needs a number from 1 to 65535, not ${v}`);
      out.port = Number(v);
    } else throw new UsageError(arg.startsWith('-') ? `unknown option ${arg}` : `unexpected ${arg}`);
  }
  if (out.editorTitle !== null && !out.editor) throw new UsageError('--editor-title needs --editor');
  if (out.editorCooldown !== null && out.editor?.kind !== 'local') throw new UsageError('--editor-cooldown needs --editor local:<command>');
  return out;
}

const listen = (server: Server, port: number, host: string | undefined): Promise<void> =>
  new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => {
      server.off('error', fail);
      done();
    });
  });

const errorCode = (e: unknown): string | undefined => (e as NodeJS.ErrnoException).code;

/** Listen on the given port, or on the first free one from the default on. */
// @tg: implements:: [[openspec:explorer#Port choice]]
async function listenOn(server: Server, port: number | null, host: string | undefined, first: number): Promise<void> {
  if (port !== null) return listen(server, port, host);
  for (let p = first; ; p++) {
    try {
      return await listen(server, p, host);
    } catch (e) {
      if (errorCode(e) !== 'EADDRINUSE' || p >= first + MORE_PORTS) throw e;
    }
  }
}

const isLoopback = (h: string): boolean => h === 'localhost' || h === '::1' || /^127\./.test(h);
const inUrl = (h: string): string => (isIP(h) === 6 ? `[${h}]` : h);

/** The links the server can be opened by, this machine's first. */
// @tg: implements:: [[openspec:explorer#Network exposure]]
export function links(host: string | null, port: number, interfaces = networkInterfaces()): { local: string[]; network: string[] } {
  const url = (h: string): string => `http://${inUrl(h)}:${port}/`;
  if (host === null) return { local: [url('localhost')], network: [] };
  if (host !== '' && isLoopback(host)) return { local: [url(host)], network: [] };
  if (host !== '' && host !== '0.0.0.0' && host !== '::') return { local: [], network: [url(host)] };
  // Link-local IPv6 addresses need a zone, which browsers do not accept in a link.
  const outside = Object.values(interfaces).flatMap((l) => l ?? []).filter((i) => !i.internal && !i.address.startsWith('fe80:') && (host !== '0.0.0.0' || i.family === 'IPv4'));
  return { local: [url('localhost')], network: outside.map((i) => url(i.address)) };
}

export interface Io {
  cwd: string;
  out(text: string): void;
  err(text: string): void;
  assets: Assets;
  version: string;
  /** Whether `out` and `err` take color; absent counts as not. */
  color?: { out: boolean; err: boolean };
  /** First port to try without `--port`; tests set it. */
  defaultPort?: number;
}

const outStyle = (io: Io) => styles(io.color?.out ?? false);

type Outcome = { server: Server; port: number } | { exit: number };

/** Run a command. Gives the running server, or the exit code when there is none. */
export async function start(argv: string[], io: Io): Promise<Outcome> {
  try {
    const options = parseOptions(argv);
    if (typeof options === 'string') {
      io.out(options === 'help' ? styledHelp(outStyle(io), HELP) : `${io.version}\n`);
      return { exit: 0 };
    }
    return await { dev, build, preview }[options.command](options, io);
  } catch (e) {
    if (!(e instanceof Failure)) throw e;
    const s = styles(io.color?.err ?? false);
    io.err(`${s.red(e.message)}\n${e instanceof UsageError ? `${s.dim('Run with --help to see the options.')}\n` : ''}`);
    return { exit: 2 };
  }
}

/** The project the options name. */
function rootOf({ dir }: Options, io: Io): string {
  const given = dir === null ? null : resolve(io.cwd, dir);
  const root = given === null ? findRoot(io.cwd) : hasProject(given) ? given : null;
  if (!root) throw new Failure(`${given ?? io.cwd} ${given ? 'has' : 'and the folders above it have'} no lat.md/, tg.md/ or .tg/ folder. Run tg init in the project first.`);
  return root;
}

/** `read` with its expected problem told plainly. */
function reading<T>(read: () => T): T {
  try {
    return read();
  } catch (e) {
    if (e instanceof NoLatDir || e instanceof ConfigError) throw new Failure(e.message);
    throw e;
  }
}

/** The site's folder: `--out` from where the command runs, as in any shell, else the configured or the default one in the project. */
function outOf(options: Options, io: Io): string {
  if (options.out !== null) return resolve(io.cwd, options.out);
  const root = rootOf(options, io);
  return resolve(root, reading(() => readConfig(root)).out ?? DEFAULT_OUT);
}

/** How much of each area to show: the command line wins over the config file. */
// @tg: implements:: [[openspec:explorer-static-site#Areas left out]] {confidence: partial}
const showOf = ({ show }: Options, config: ExplorerConfig): Show =>
  ({ code: show.code ?? config.code ?? 'full', test: show.test ?? config.test ?? 'full', docs: show.docs ?? config.docs ?? 'full' });

const NAMES: Record<Area, string> = { docs: 'docs', code: 'code', test: 'tests' };
const list = (words: string[]): string => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const named = (show: Show, level: Level): string[] => (Object.keys(NAMES) as Area[]).filter((a) => show[a] === level).map((a) => NAMES[a]);

const shown = (path: string, io: Io): string => {
  const r = relative(io.cwd, path);
  return !r || r.startsWith('..') || isAbsolute(r) ? path : r;
};
const many = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;
const quoted = (s: string): string => (/^[\w./@:-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

function editorOf(option: EditorOption, options: Options, root: string): { title: string; opens: Editor | string } {
  const title = options.editorTitle ?? editorTitle(option);
  if (option.kind === 'local') return { title, opens: new Editor(option.script, options.editorCooldown ?? undefined) };
  const url = editorUrl(option, root);
  if (!url) throw new Failure('No branch is checked out here. Name one: --editor url:github:<owner>/<repository>:<branch>');
  return { title, opens: url };
}

// @tg: implements:: [[openspec:explorer#Start command]] {reviewed: "fp:d2b6ff132ea8"}
// @tg: implements:: [[openspec:explorer-static-site#Commands]] {reviewed: "fp:d2b6ff132ea8"}
async function dev(options: Options, io: Io): Promise<Outcome> {
  const root = rootOf(options, io);
  const live = reading(() => new LiveProject(root, [], () => showOf(options, readConfig(root))));
  const editor = options.editor && editorOf(options.editor, options, root);
  return open(explorerServer(live, io.assets, options.host || null, editor), `Exploring ${basename(root)}`, `the project's ${list(['specs', ...named(live.model.show, 'full')])}`, options, io);
}

// @tg: implements:: [[openspec:explorer-static-site#Build command]] {reviewed: "fp:8ae6b4910ac9"}
async function build(options: Options, io: Io): Promise<Outcome> {
  const root = rootOf(options, io);
  const out = outOf(options, io);
  const writing = <T,>(write: () => T): T => {
    try {
      return write();
    } catch (e) {
      if (!errorCode(e)) throw e;
      throw new Failure(`Cannot write to ${shown(out, io)}: ${(e as Error).message}`);
    }
  };
  // Asked before the work, which takes a while in a large project.
  if (!writing(() => mayWrite(out))) throw new Failure(`${shown(out, io)} holds other files. Choose a new or empty folder with --out or in ${CONFIG_PATH}.`);
  const show = showOf(options, reading(() => readConfig(root)));
  const site = reading(() => buildSite(new Model(new Project(root), [], show), io.assets, io.version));
  writing(() => {
    writeSite(out, site.files);
    // A project's `.tg/.gitignore` may be older than this folder, and is the project's own: the folder ignores itself instead.
    const ignore = join(root, '.tg/dist/.gitignore');
    if (out === join(root, DEFAULT_OUT) && !existsSync(ignore)) writeFileSync(ignore, '*\n');
  });
  const size = [...site.files.values()].reduce((n, t) => n + Buffer.byteLength(t), 0);
  const [counted, off] = [named(show, 'stats'), named(show, 'off')];
  const less = [...(counted.length ? [`Only counted: ${list(counted)}.`] : []), ...(off.length ? [`Left out: ${list(off)}.`] : [])];
  const again = [...(options.dir === null ? [] : ['--dir', options.dir]), ...(options.out === null ? [] : ['--out', options.out])].map((a) => ` ${quoted(a)}`).join('');
  const s = outStyle(io);
  io.out(`${banner(s, io.version)} Built ${basename(root)} into ${s.cyan(shown(out, io))} (${(size / 1e6).toFixed(1)} MB): ${many(site.requirements, 'requirement')}, ${show.docs === 'full' ? `${many(site.sections, 'doc section')}, ` : ''}${many(site.sources, 'file')}.

${s.yellow('The site holds the full text of these files. Everyone who can open the site can read them.')}
${less.map((l) => `${l}\n`).join('')}
Look at it with: ${s.cyan(`npx @typedgraph/explorer preview${again}`)}
`);
  return { exit: 0 };
}

// @tg: implements:: [[openspec:explorer-static-site#Preview command]] {reviewed: "fp:1694c92f8763"}
async function preview(options: Options, io: Io): Promise<Outcome> {
  const out = outOf(options, io);
  if (!isBuild(out)) throw new Failure(`${shown(out, io)} holds no static build. Run the build command first, or name its folder with --out.`);
  return open(folderServer(out, options.host || null), `Previewing ${shown(out, io)}`, 'the whole site', options, io);
}

/** Who can run the editor command, and what that risks. */
// @tg: implements:: [[openspec:explorer#Editor warning]]
const editorWarning = (script: string, exposed: boolean): string =>
  exposed
    ? `Warning: anyone who can reach this machine on the network can make it run this command, with any file that the pages show: ${script}\nThere is no password. Use --editor local: with --host only in a network you trust.`
    : `Warning: the pages can run this command on this machine, with any file that they show: ${script}\nSo can any other program or user on it.`;

/** Listen as the options say and print how to open the server, and who can read `what` by it. */
// @tg: implements:: [[openspec:explorer#Colored output]]
async function open(server: Server, title: string, what: string, options: Options, io: Io): Promise<Outcome> {
  try {
    await listenOn(server, options.port, options.host === null ? '127.0.0.1' : options.host || undefined, io.defaultPort ?? DEFAULT_PORT);
  } catch (e) {
    const code = errorCode(e);
    if (code === 'EADDRINUSE') throw new Failure(options.port === null ? 'No free port found. Choose one with --port.' : `Port ${options.port} is in use. Choose another one, or leave out --port to use a free one.`);
    if (code === 'EADDRNOTAVAIL' || code === 'ENOTFOUND') throw new Failure(`This machine has no address ${options.host}.`);
    if (code === 'EACCES') throw new Failure(`Port ${options.port} needs more rights than this user has. Choose one above 1023.`);
    throw e;
  }
  const { port } = server.address() as AddressInfo;
  const { local, network } = links(options.host, port);
  const s = outStyle(io);
  const row = (name: string) => (l: string): string => `${s.dim('┃')} ${name.padEnd(8)} ${s.cyan(l)}`;
  const lines = [`${banner(s, io.version)} ${title}`, '', ...local.map(row('Local')), ...network.map(row('Network')), ''];
  const exposed = options.host !== null && !local.some((l) => l.includes(inUrl(options.host || '\0')));
  if (exposed) lines.push(s.yellow(`Warning: anyone who can reach this machine on the network can read ${what}.`), '');
  if (options.editor?.kind === 'local') lines.push(s.red(editorWarning(options.editor.script, exposed)), '');
  io.out(`${lines.join('\n')}${s.dim('Press Ctrl+C to stop.')}\n`);
  return { server, port };
}
