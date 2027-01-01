import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { parseAt } from './links.js';
import type { LiveProject } from './live.mjs';
import type { Answer } from './model.mjs';

export interface Assets {
  js: string;
  css: string;
}

const PAGES = new Set(['/', '/requirements', '/docs', '/source']);

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Typed Graph Explorer</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 4l8 8M4 4v8' stroke='%236d4fd9' stroke-width='1.5'/%3E%3Cg fill='%236d4fd9'%3E%3Ccircle cx='4' cy='4' r='2.5'/%3E%3Ccircle cx='4' cy='12' r='2.5'/%3E%3Ccircle cx='12' cy='12' r='2.5'/%3E%3C/g%3E%3C/svg%3E">
<link rel="stylesheet" href="/app.css">
</head>
<body><div id="app"></div><noscript>The explorer needs JavaScript.</noscript><script type="module" src="/app.js"></script></body>
</html>
`;

const HEADERS = {
  // Script and style only from this server: text that slips through the renderer still runs nothing.
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'",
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

/** The explorer's web server for one project. `host` is the name given with `--host`, if any. */
// @tg: implements:: [[openspec:explorer#Read only]]
export function explorerServer(live: LiveProject, assets: Assets, host: string | null): Server {
  return createServer((req, res) => {
    try {
      answer(req, res);
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: e instanceof Error ? e.message : String(e) });
      else res.end();
    }
  });

  function answer(req: IncomingMessage, res: ServerResponse): void {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    if (!knownHost(req.headers.host, host)) return text(res, 403, 'Open the explorer by the link it printed.\n');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return text(res, 405, 'The explorer only shows the project.\n');
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const p = (name: string): string => url.searchParams.get(name) ?? '';
    if (PAGES.has(url.pathname)) return send(res, 200, 'text/html', HTML);
    if (url.pathname === '/app.js') return send(res, 200, 'text/javascript', assets.js);
    if (url.pathname === '/app.css') return send(res, 200, 'text/css', assets.css);
    if (!url.pathname.startsWith('/api/')) return text(res, 404, 'Not found\n');
    if (url.pathname === '/api/events') return events(req, res);
    live.refresh();
    switch (url.pathname) {
      case '/api/index':
        return json(res, 200, live.model.index(live.stamp, live.error));
      case '/api/requirement':
        return reply(res, live.model.requirement(p('id'), p('change') || null));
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
    const tell = (): void => void res.write(`data: ${live.stamp}\n\n`);
    tell();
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
