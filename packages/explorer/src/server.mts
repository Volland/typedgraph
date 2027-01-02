import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isIP } from 'node:net';
import { basename, extname, join, sep } from 'node:path';
import { parseAt } from './links.js';
import { PAGES, pageHtml, POLICY } from './page.js';
import { Editor } from './editor.mjs';
import type { LiveProject, LiveState } from './live.mjs';
import type { Answer } from './types.js';

export interface Assets {
  js: string;
  css: string;
  /** Licenses of the libraries in them, which a static build has to pass on. */
  licenses?: string;
}

const HEADERS = {
  'Content-Security-Policy': POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

/** The name in a `Host` header, without its port and brackets. */
const hostName = (header: string): string => (/^\[([^\]]+)\]/.exec(header)?.[1] ?? header.replace(/:\d*$/, '')).toLowerCase();

/**
 * True for the names this server is known by. A page elsewhere can point its own domain at this address and read the
 * answers as if they were its own; its name in the `Host` header gives it away. An address cannot be rebound.
 */
// @tg: implements:: [[openspec:explorer#Foreign requests refused]]
// @tg: implements:: [[explorer#Requests by a foreign name refused]]
// @lat: [[explorer#Requests by a foreign name refused]]
export function knownHost(header: string | undefined, given: string | null): boolean {
  if (!header) return false;
  const name = hostName(header);
  return isIP(name) !== 0 || name === 'localhost' || (given !== null && name === given.toLowerCase());
}

/** A server that lets `answer` see only `GET` and `HEAD` requests made by a known name, and `post` those it takes. */
function readOnlyServer(host: string | null, answer: (req: IncomingMessage, res: ServerResponse) => void, problem: (e: unknown) => string = String, post?: (req: IncomingMessage, res: ServerResponse) => boolean): Server {
  return createServer((req, res) => {
    try {
      for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
      if (!knownHost(req.headers.host, host)) return text(res, 403, 'Open the explorer by the link it printed.\n');
      if (req.method === 'POST' && post?.(req, res)) return;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return text(res, 405, 'The explorer only shows the project.\n');
      }
      answer(req, res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: problem(e) });
      else res.end();
    }
  });
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/**
 * Serves a folder the way static hosts such as GitHub Pages do: files as they are, `index.html` for a folder, and a
 * redirect to the address with a slash for a folder without one.
 */
// @tg: implements:: [[openspec:explorer-static-site#Preview command]] {confidence: partial}
export function folderServer(dir: string, host: string | null): Server {
  return readOnlyServer(host, (req, res) => {
    const [address = '/', ...query] = (req.url ?? '/').split('?');
    try {
      const top = realpathSync(dir);
      let path = realpathSync(join(top, decodeURIComponent(address)));
      if (path !== top && !path.startsWith(top + sep)) return text(res, 404, 'Not found\n');
      if (statSync(path).isDirectory()) {
        if (!address.endsWith('/')) {
          res.setHeader('Location', [`${encodeURIComponent(basename(path))}/`, ...query].join('?'));
          return text(res, 301, 'Moved\n');
        }
        path = realpathSync(join(path, 'index.html'));
      }
      return send(res, 200, TYPES[extname(path)] ?? 'text/plain', readFileSync(path, 'utf8'));
    } catch {
      return text(res, 404, 'Not found\n');
    }
  });
}

/** The explorer's web server for one project. `host` is the name given with `--host`, if any. */
// @tg: implements:: [[openspec:explorer#Read only]] {reviewed: "fp:9a2a610f5dba"}
export function explorerServer(live: LiveProject, assets: Assets, host: string | null, editor: { title: string; opens: Editor | string } | null = null): Server {
  const local = editor?.opens instanceof Editor ? editor.opens : null;
  return readOnlyServer(host, answer, (e) => live.problem(e), local ? (req, res) => edit(local, req, res) : undefined);

  /** Open a file in the editor. Only a page of this server may ask for it, and only for files the pages show. */
  // @tg: implements:: [[openspec:explorer#Open in an editor]] {reviewed: "fp:749401b6aca9"}
  // @tg: implements:: [[openspec:explorer#Editor requests refused]] {reviewed: "fp:749401b6aca9"}
  function edit(by: Editor, req: IncomingMessage, res: ServerResponse): boolean {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/edit') return false;
    // Browsers name the asking page here, and a page elsewhere cannot change it.
    if (req.headers.origin !== `http://${req.headers.host}`) {
      json(res, 403, { error: 'Only a page of the explorer may open files.' });
      return true;
    }
    live.refresh();
    const file = url.searchParams.get('file') ?? '';
    const shown = live.model.source(file, 1, false);
    const path = live.model.pathOf(file);
    if ('missing' in shown || path === null) {
      reply(res, shown);
      return true;
    }
    void by.open(path).then((r) => {
      if ('ok' in r) return json(res, 200, {});
      if ('failed' in r) return json(res, 500, { error: r.failed });
      res.setHeader('Retry-After', r.wait);
      json(res, 429, { error: `Wait ${r.wait} more second${r.wait === 1 ? '' : 's'} before you open a file again.` });
    });
    return true;
  }

  function answer(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const p = (name: string): string => url.searchParams.get(name) ?? '';
    if (PAGES.includes(url.pathname)) return send(res, 200, 'text/html', pageHtml());
    if (url.pathname === '/app.js') return send(res, 200, 'text/javascript', assets.js);
    if (url.pathname === '/app.css') return send(res, 200, 'text/css', assets.css);
    if (!url.pathname.startsWith('/api/')) return text(res, 404, 'Not found\n');
    if (url.pathname === '/api/events') return events(req, res);
    live.refresh();
    switch (url.pathname) {
      case '/api/index':
        return json(res, 200, { ...live.model.index(live.stamp, live.error), editor: editor && { title: editor.title, url: typeof editor.opens === 'string' ? editor.opens : null } });
      case '/api/requirement':
        return reply(res, live.model.requirement(p('id'), p('change') || null));
      case '/api/capability':
        return reply(res, live.model.capability(p('id')));
      case '/api/doc':
        return reply(res, live.model.doc(p('id')));
      case '/api/source': {
        const { file, line } = parseAt(p('at'));
        return reply(res, live.model.source(file, line, p('whole') === '1'));
      }
      case '/api/markdown': {
        const { file, line } = parseAt(p('at'));
        return reply(res, live.model.markdown(file, line ?? 1));
      }
      case '/api/word':
        return reply(res, live.model.word(p('word')));
      case '/api/search':
        return json(res, 200, live.model.search(p('q')));
      default:
        return json(res, 404, { error: 'Not found' });
    }
  }

  /** Tell an open page about every change, as server-sent events. */
  function events(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (req.method === 'HEAD') return void res.end();
    const tell = (state: LiveState): void => void res.write(state === 'reading' ? 'event: reading\ndata: 1\n\n' : `data: ${live.stamp}\n\n`);
    tell('read');
    const stop = live.listen(tell);
    // Keeps proxies from closing a quiet connection, and shows the server when a page is gone.
    const beat = setInterval(() => res.write(':\n\n'), 25_000);
    res.on('close', () => {
      stop();
      clearInterval(beat);
    });
  }
}

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Content-Length': Buffer.byteLength(body) });
  res.end(body); // node leaves the body out for HEAD
}
const text = (res: ServerResponse, status: number, body: string): void => send(res, status, 'text/plain', body);
const json = (res: ServerResponse, status: number, body: unknown): void => send(res, status, 'application/json', JSON.stringify(body));
const reply = (res: ServerResponse, a: Answer<unknown>): void => ('ok' in a ? json(res, 200, a.ok) : json(res, 404, a.missing));
