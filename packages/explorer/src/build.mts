import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { dataPath, MARKER } from './folder.js';
import { capabilityId } from './links.js';
import type { Model } from './model.mjs';
import { PAGES, pageHtml } from './page.js';
import type { Assets } from './server.mjs';
import type { Answer, Doc, Requirement } from './types.js';

export interface Build {
  /** Text by path in the output folder. */
  files: Map<string, string>;
  requirements: number;
  sections: number;
  /** Files whose whole text the site holds. */
  sources: number;
}

const ok = <T,>(a: Answer<T>): T[] => ('ok' in a ? [a.ok] : []);

/** The static site of a project: the app, a page per view and every answer the server would give. */
// @tg: implements:: [[openspec:explorer-static-site#Build command]] {confidence: partial, reviewed: "fp:c7fb17b4b1fd"}
// @tg: implements:: [[openspec:explorer-static-site#Works in any folder]] {confidence: partial, reviewed: "fp:c7fb17b4b1fd"}
// @tg: implements:: [[openspec:explorer-static-site#Published content]] {reviewed: "fp:c7fb17b4b1fd"}
// @tg: implements:: [[explorer#Data files instead of pages]] {reviewed: "fp:c7fb17b4b1fd"}
// @lat: [[explorer#Data files instead of pages]]
export function buildSite(model: Model, assets: Assets, version: string): Build {
  const data = new Map<string, string>();
  // The source holds annotations, and tg and lat scan JSON files: with `@` escaped they do not take the copies for code.
  const put = (path: string, value: unknown): void => void data.set(`data/${path}`, JSON.stringify(value).replace(/@/g, '\\u0040'));
  const index = model.index(1, null);
  put('index.json', index);
  put('names.json', model.names());
  put('words.json', model.wordList().flatMap((w) => ok(model.word(w))));
  const ids = new Set<string>();
  for (const c of index.capabilities) {
    const versions: Record<string, Requirement[]> = {};
    for (const { id, change } of c.items) {
      ids.add(id);
      const of = (versions[id] ??= ok(model.requirement(id, null)));
      if (change && !of.some((v) => v.change === change)) of.push(...ok(model.requirement(id, change)));
    }
    put(dataPath('requirements', c.name), versions);
    for (const view of ok(model.capability(capabilityId(c.name)))) put(dataPath('capabilities', c.name), view);
  }
  let sections = 0;
  for (const d of index.docs) {
    const docs: Record<string, Doc> = {};
    for (const id of [d.id, ...d.sections.map((s) => s.id)]) for (const doc of ok(model.doc(id))) docs[id] = doc;
    sections += Object.keys(docs).length;
    put(dataPath('docs', d.file), docs);
  }
  let sources = 0;
  for (const f of model.files()) {
    for (const view of ok(model.fileView(f))) {
      put(dataPath('source', f), view);
      sources++;
    }
  }
  const hash = createHash('sha256');
  for (const text of [assets.js, assets.css, ...[...data].flat()]) hash.update(text).update('\0');
  const stamp = hash.digest('hex').slice(0, 12);
  const pages = PAGES.map((p): [string, string] => (p === '/' ? ['index.html', pageHtml({ root: './', version: stamp })] : [`${p.slice(1)}/index.html`, pageHtml({ root: '../', version: stamp })]));
  const files = new Map<string, string>([
    [MARKER, `${JSON.stringify({ generator: '@typedgraph/explorer', version })}\n`],
    ...pages,
    ['app.js', assets.js],
    ['app.css', assets.css],
    ...(assets.licenses ? [['THIRD-PARTY-LICENSES.txt', assets.licenses] as [string, string]] : []),
    // Else GitHub Pages runs the folder through Jekyll, which leaves some files out.
    ['.nojekyll', ''],
    ...data,
  ]);
  return { files, requirements: ids.size, sections, sources };
}

export const isBuild = (dir: string): boolean => existsSync(join(dir, MARKER));

/** Whether a build may be written into `dir`: a new or empty folder, or an earlier build. */
export function mayWrite(dir: string): boolean {
  try {
    return isBuild(dir) || readdirSync(dir).length === 0;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw e;
  }
}

/** Write a build. Of an earlier one only what a build holds is removed; a `CNAME` beside it, for example, stays. */
// @tg: implements:: [[openspec:explorer-static-site#Output folder kept safe]]
// @tg: implements:: [[explorer#Only an own folder is replaced]]
// @lat: [[explorer#Only an own folder is replaced]]
export function writeSite(dir: string, files: Map<string, string>): void {
  mkdirSync(dir, { recursive: true });
  // The marker comes first, so that a build that was cut off can be repeated.
  for (const [path, text] of files) {
    if (path === MARKER) {
      writeFileSync(join(dir, path), text);
      for (const old of ['data', ...PAGES.slice(1).map((p) => p.slice(1))]) rmSync(join(dir, old), { recursive: true, force: true });
      continue;
    }
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}
