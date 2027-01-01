import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

export const REPO = join(__dirname, '../..');
export const DIST = join(REPO, 'site/dist');

/** Build the whole website once, the way the Pages workflow does. */
export function buildSite(): void {
  execFileSync('npm', ['run', '-s', 'site:build'], { cwd: REPO, stdio: 'pipe', env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' } });
}

/** Every file below `dir` with this ending, as paths relative to it with `/`. */
export function filesBelow(dir: string, ending: string, at = ''): string[] {
  return readdirSync(join(dir, at)).flatMap((name) => {
    const path = posix.join(at, name);
    if (statSync(join(dir, path)).isDirectory()) return filesBelow(dir, ending, path);
    return name.endsWith(ending) ? [path] : [];
  });
}

export const readPage = (path: string): string => readFileSync(join(DIST, path), 'utf8');

const unescape = (s: string): string => s.replace(/&#(\d+);|&#x([\da-f]+);/gi, (_, d, h) => String.fromCodePoint(d ? Number(d) : parseInt(h, 16))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The text a reader sees in a piece of HTML. */
export const textOf = (html: string): string => unescape(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

/** Values of an attribute on every tag of the page whose name matches `tag`. */
export function attributes(html: string, name: string, tag = '[a-z][\\w-]*'): string[] {
  return [...html.matchAll(new RegExp(`<${tag}\\s(?:[^>"]|"[^"]*")*?\\b${name}="([^"]*)"`, 'gi'))].map((m) => unescape(m[1]!));
}

/** The file a link on `from` leads to and its anchor, or null for a link out of the site. */
export function target(from: string, href: string): { file: string; anchor: string } | null {
  const url = new URL(href, `https://typedgraph.org/${from}`);
  if (url.origin !== 'https://typedgraph.org') return null;
  let file = decodeURIComponent(url.pathname).slice(1);
  if (file === '' || file.endsWith('/')) file += 'index.html';
  return { file, anchor: decodeURIComponent(url.hash.slice(1)) };
}

export const exists = (path: string): boolean => existsSync(join(DIST, path)) && statSync(join(DIST, path)).isFile();
