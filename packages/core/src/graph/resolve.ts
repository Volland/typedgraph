import type { LinkResolver } from './graph.js';

const NOTE_EXT = /\.(?:mdx?|adoc)$/i;

/** Best match for one candidate file name: an exact path, else a path ending with it, nearest folder first. */
function best(all: string[], name: string, sourcePath: string): string | null {
  if (all.includes(name)) return name;
  const lower = name.toLowerCase();
  const matches = all.filter((p) => {
    const lp = p.toLowerCase();
    return lp === lower || lp.endsWith(`/${lower}`);
  });
  if (matches.length === 0) return null;
  const folder = sourcePath.includes('/') ? sourcePath.slice(0, sourcePath.lastIndexOf('/') + 1) : '';
  const local = matches.find((p) => p.toLowerCase() === `${folder}${name}`.toLowerCase());
  if (local) return local;
  return matches.sort((a, b) => a.length - b.length || a.localeCompare(b))[0]!;
}

/**
 * The Markdown note a bare link means when a `.md` and an `.mdx` file both match, ranked as {@link best} ranks files of
 * one extension: the exact path, the source note's folder, the shortest path. Both when they differ only in extension.
 */
function markdownPages(md: string | null, mdx: string | null, target: string, sourcePath: string): (string | null)[] {
  if (!md || !mdx) return [md, mdx];
  const stem = (p: string) => p.replace(/\.mdx?$/i, '');
  if (stem(md).toLowerCase() === stem(mdx).toLowerCase()) return [md, mdx];
  const folder = sourcePath.slice(0, sourcePath.lastIndexOf('/') + 1);
  const hit = [target, `${folder}${target}`].map((want) => [md, mdx].find((p) => stem(p).toLowerCase() === want.toLowerCase())).find((p) => p);
  return [hit ?? [md, mdx].sort((a, b) => stem(a).length - stem(b).length || a.localeCompare(b))[0]!];
}

const RELATIVE = /^\.\.?\//;

/**
 * A `./` or `../` link joined to the source note's folder, with `.` and `..` segments removed, or null when
 * it climbs above the vault root or ends in a folder (`.`, `..`, `/`). The last segment stays the note's
 * file name, which every resolver relies on (see lat.md/architecture.md).
 */
function anchored(target: string, sourcePath: string): string | null {
  const segs = target.split('/');
  if (['', '.', '..'].includes(segs[segs.length - 1]!)) return null;
  const parts = sourcePath.split('/').slice(0, -1);
  for (const seg of segs) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}

/** Exact, case-insensitive match for an anchored relative path; relative links never fall back to suffix matching. */
function exact(all: string[], name: string): string | null {
  if (all.includes(name)) return name;
  const lower = name.toLowerCase();
  return all.find((p) => p.toLowerCase() === lower) ?? null;
}

/**
 * Obsidian-like link resolution over a set of note paths, for hosts without
 * Obsidian (the sidecar): an exact path wins; otherwise a note whose path ends
 * with the link, preferring the source note's folder, then the shortest path.
 * A `./` or `../` link is anchored to the source note's folder and matches that exact path only.
 * A bare link matches `.md`, `.mdx` and `.adoc` notes; when one name exists in two formats it is ambiguous, resolves to
 * nothing and is reported through the resolver's `ambiguous` method. An explicit extension matches that file only,
 * except that `.md` falls back to an `.mdx` file of that name when no `.md` file has it.
 */
// @tg: implements:: [[sidecar#Shared core]] {since: "2026-10-03"}
// @lat: [[sidecar#Shared core]]
// @tg: implements:: [[openspec:asciidoc-notes#Link resolution across formats]]
// @tg: implements:: [[openspec:tg-cli#Links to MDX notes]] {confidence: partial}
// @tg: implements:: [[openspec:graph-model#Link resolution outside Obsidian]]
export function pathResolver(paths: () => Iterable<string>): LinkResolver {
  const candidates = (link: string, sourcePath: string): string[] => {
    const raw = link.trim();
    const relative = RELATIVE.test(raw);
    const target = relative ? anchored(raw, sourcePath) : raw.replace(/^\/+/, '');
    if (!target) return [];
    const all = [...paths()];
    const find = relative ? (n: string) => exact(all, n) : (n: string) => best(all, n, sourcePath);
    if (NOTE_EXT.test(target)) {
      // A Markdown link without an extension arrives as `.md`, so a page that exists only as MDX answers for it.
      const hit = find(target) ?? (/\.md$/i.test(target) ? find(`${target}x`) : null);
      return hit ? [hit] : [];
    }
    return [...markdownPages(find(`${target}.md`), find(`${target}.mdx`), target, sourcePath), find(`${target}.adoc`)].filter((p): p is string => p !== null);
  };
  const resolve: LinkResolver = (link, sourcePath) => {
    const found = candidates(link, sourcePath);
    return found.length === 1 ? found[0]! : null;
  };
  resolve.ambiguous = (link, sourcePath) => {
    const found = candidates(link, sourcePath);
    return found.length > 1 ? found : null;
  };
  return resolve;
}
