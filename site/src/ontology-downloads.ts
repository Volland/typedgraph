import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import { z } from 'astro/zod';
import { zipSync } from 'fflate';
import packer from './ontology-downloads.ts?raw'; // this file: a change to it makes every download again

type Files = Record<string, Uint8Array>;
const CORE = 'Types/core-types.md';

/** Every file below `folder`, by its path there. */
function read(folder: string): Files {
  const found = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  const paths = found.map((entry) => join(entry.parentPath, entry.name)).sort();
  return Object.fromEntries(paths.map((path) => [relative(folder, path).split(sep).join('/'), new Uint8Array(readFileSync(path))]));
}

const below = (files: Files, ...folders: string[]): Files => Object.fromEntries(Object.entries(files).filter(([path]) => folders.some((folder) => path.startsWith(`${folder}/`))));

const prefixed = (files: Files, prefix: string): Files => Object.fromEntries(Object.entries(files).map(([path, content]) => [prefix + path, content]));

/** What each download holds, by its path below `ontologies/` on the website. A zip has its files, a schema note only itself. */
function downloads(folder: string): Map<string, Files> {
  // `builtin` describes tg's own node types; it is not part of the gallery and is not packaged.
  const ids = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'builtin').map((entry) => entry.name).sort();
  const ontologies = Object.fromEntries(ids.map((id) => [id, read(join(folder, id))]));
  const requires = JSON.parse(readFileSync(join(folder, 'requires.json'), 'utf8')) as Record<string, string[]>;
  const core = { [CORE]: ontologies.core![CORE]! };
  const result = new Map<string, Files>();
  const all: Files = { 'README.md': new Uint8Array(readFileSync(join(folder, 'README.md'))), ...below(ontologies.core!, 'Types') };
  for (const id of ids) {
    const own = ontologies[id]!;
    for (const [path, content] of Object.entries(below(own, 'Types'))) result.set(path.replace('Types', id), { [path]: content });
    if (id === 'core') continue;
    // What it builds on comes first, so its own files win where a name is shared.
    const base = (requires[id] ?? []).map((other) => below(ontologies[other]!, 'Types', 'Templates', 'Examples'));
    result.set(`${id}.zip`, Object.assign({}, ...base, own, core));
    const examples = Object.fromEntries(Object.entries(below(own, 'Examples')).map(([path, content]) => [path.slice('Examples/'.length), content]));
    Object.assign(all, below(own, 'Types', 'Templates'), prefixed({ ...examples, 'README.md': own['README.md']! }, `Examples/${id}/`));
  }
  return result.set('all.zip', all);
}

/**
 * The downloads of the ontology gallery, one entry per file, made from `ontologies/`: a zip for each ontology with the
 * shared core and the ontologies it builds on (`requires.json`), `all.zip` with all of them in one vault, and the schema
 * notes as single files. Astro keeps them between builds; only those whose files changed are packed again.
 */
// @tg: implements:: [[openspec:ontology-gallery#Gallery downloads]]
export function ontologyDownloads(): Loader {
  return {
    name: 'ontology-downloads',
    schema: z.object({ /** Base64, as Astro stores entries as JSON. */ content: z.string() }),
    async load({ config, store, generateDigest, logger, watcher }) {
      const folder = fileURLToPath(new URL('../ontologies/', config.root));
      const update = () => {
        const current = downloads(folder);
        let packed = 0;
        for (const [id, files] of current) {
          const digest = generateDigest(JSON.stringify([packer, ...Object.entries(files).map(([path, content]) => [path, Buffer.from(content).toString('base64')])]));
          if (store.get(id)?.digest === digest) continue;
          const content = id.endsWith('.zip') ? zipSync(files, { level: 9 }) : Object.values(files)[0]!;
          store.set({ id, data: { content: Buffer.from(content).toString('base64') }, digest });
          packed++;
        }
        for (const id of store.keys()) if (!current.has(id)) store.delete(id);
        logger.info(`${packed} of ${current.size} ontology downloads made, the others are unchanged`);
      };
      update();
      watcher?.add(folder);
      watcher?.on('all', (event, path) => {
        if (event.endsWith('Dir') || !path.startsWith(folder)) return;
        try {
          update();
        } catch (error) {
          logger.error(`Ontology downloads: ${(error as Error).message}`);
        }
      });
    },
  };
}
