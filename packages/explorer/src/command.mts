import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { basename, resolve } from 'node:path';
import { NoLatDir } from '../../cli/src/project.mjs';
import { findRoot, hasProject } from '../../cli/src/root.mjs';
import { LiveProject } from './live.mjs';
import { explorerServer, type Assets } from './server.mjs';

export const DEFAULT_PORT = 4830;
/** Ports tried after the default one. */
const MORE_PORTS = 50;

const HELP = `Explore a project's OpenSpec requirements with the code, tests and design docs linked to them.

Usage: npx @typedgraph/explorer [options]

Options:
  --host [address]  listen on the network: on every address, or on this one
  --port <port>     use exactly this port (default: ${DEFAULT_PORT}, or the next free one)
  --dir <path>      the project's folder (default: this folder or the nearest one above it)
  --version         print the version
  --help            print this help
`;

export interface Options {
  /** null: this machine only; '': every address; else the address or name to listen on. */
  host: string | null;
  port: number | null;
  dir: string | null;
}

class UsageError extends Error {}

export function parseOptions(argv: string[]): Options | 'help' | 'version' {
  const out: Options = { host: null, port: null, dir: null };
  const args = [...argv];
  for (let arg = args.shift(); arg !== undefined; arg = args.shift()) {
    const [name, inline] = arg.startsWith('--') && arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    const value = (): string => {
      const v = inline ?? args.shift();
      if (!v || (inline === undefined && v.startsWith('-'))) throw new UsageError(`${name} needs a value`);
      return v;
    };
    if (name === '--help' || name === '-h') return 'help';
    if (name === '--version' || name === '-v') return 'version';
    if (name === '--host') out.host = inline ?? (args[0] !== undefined && !args[0].startsWith('-') ? args.shift()! : '');
    else if (name === '--dir') out.dir = value();
    else if (name === '--port') {
      const v = value();
      if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 65535) throw new UsageError(`--port needs a number from 1 to 65535, not ${v}`);
      out.port = Number(v);
    } else throw new UsageError(`unknown option ${arg}`);
  }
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
  /** First port to try without `--port`; tests set it. */
  defaultPort?: number;
}

/** Start the explorer. Gives the running server, or the exit code when there is nothing to run. */
// @tg: implements:: [[openspec:explorer#Start command]]
export async function start(argv: string[], io: Io): Promise<{ server: Server; port: number } | { exit: number }> {
  const fail = (message: string): { exit: number } => {
    io.err(`${message}\n`);
    return { exit: 2 };
  };
  let options: ReturnType<typeof parseOptions>;
  try {
    options = parseOptions(argv);
  } catch (e) {
    if (e instanceof UsageError) return fail(`${e.message}\nRun with --help to see the options.`);
    throw e;
  }
  if (typeof options === 'string') {
    io.out(options === 'help' ? HELP : `${io.version}\n`);
    return { exit: 0 };
  }
  const dir = options.dir === null ? null : resolve(io.cwd, options.dir);
  const root = dir === null ? findRoot(io.cwd) : hasProject(dir) ? dir : null;
  if (!root) return fail(`${dir ?? io.cwd} ${dir ? 'has' : 'and the folders above it have'} no lat.md/, tg.md/ or .tg/ folder. Run tg init in the project first.`);
  let live: LiveProject;
  try {
    live = new LiveProject(root);
  } catch (e) {
    if (e instanceof NoLatDir) return fail(e.message);
    throw e;
  }
  const server = explorerServer(live, io.assets, options.host || null);
  try {
    await listenOn(server, options.port, options.host === null ? '127.0.0.1' : options.host || undefined, io.defaultPort ?? DEFAULT_PORT);
  } catch (e) {
    const code = errorCode(e);
    if (code === 'EADDRINUSE') return fail(options.port === null ? 'No free port found. Choose one with --port.' : `Port ${options.port} is in use. Choose another one, or leave out --port to use a free one.`);
    if (code === 'EADDRNOTAVAIL' || code === 'ENOTFOUND') return fail(`This machine has no address ${options.host}.`);
    if (code === 'EACCES') return fail(`Port ${options.port} needs more rights than this user has. Choose one above 1023.`);
    throw e;
  }
  const { port } = server.address() as AddressInfo;
  const { local, network } = links(options.host, port);
  const lines = [`Exploring ${basename(root)}`, '', ...local.map((l) => `  Local:    ${l}`), ...network.map((l) => `  Network:  ${l}`), ''];
  if (options.host !== null && !local.some((l) => l.includes(inUrl(options.host || '\0')))) lines.push('Warning: anyone who can reach this machine on the network can read the project\'s docs and source.', '');
  io.out(`${lines.join('\n')}Press Ctrl+C to stop.\n`);
  return { server, port };
}
