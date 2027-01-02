// Generate what the website copies as it is from site/public/: the demo bundles and the TGS spec pages. And the help of the tg commands.
// Astro builds the pages themselves (site/astro.config.mjs); the `build` script runs both, and `dev` runs this before the dev server.
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Paths are relative to the repository root, wherever this is started (npm runs it in site/).
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const absWorkingDir = process.cwd();

// The ontology downloads were generated here before Astro made them (site/src/ontology-downloads.ts); old ones would hide the new ones.
rmSync('site/public/ontologies', { recursive: true, force: true });

await build({
  absWorkingDir,
  entryPoints: ['site/src/demo.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  outfile: 'site/public/assets/demo.js',
  logLevel: 'info',
});

// What the documentation pages do in the browser.
await build({
  absWorkingDir,
  entryPoints: ['site/src/docs-page.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  outfile: 'site/public/assets/docs.js',
  logLevel: 'info',
});

// The help of the tg commands, for the command reference (site/markdown.mjs).
await build({
  absWorkingDir,
  entryPoints: ['site/src/cli-help.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'site/.generated/cli-help.mjs',
  define: { __TG_VERSION__: '""' },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  loader: { '.md': 'text' },
  logLevel: 'info',
});

// The ontology gallery visuals read the real ontology notes (types and examples) at build time.
const ontologies = {};
// `builtin` describes tg's own node types and is not part of the gallery.
for (const id of readdirSync('ontologies').filter((f) => !f.startsWith('.') && f !== 'builtin' && statSync(join('ontologies', f)).isDirectory())) {
  ontologies[id] = ['Types', 'Examples'].flatMap((dir) => {
    try {
      return readdirSync(join('ontologies', id, dir)).filter((f) => f.endsWith('.md')).sort().map((f) => ({ path: `${dir}/${f}`, text: readFileSync(join('ontologies', id, dir, f), 'utf8') }));
    } catch {
      return [];
    }
  });
}
await build({
  absWorkingDir,
  entryPoints: ['site/src/ontology-map.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  define: { __ONTOLOGIES__: JSON.stringify(ontologies), __REQUIRES__: readFileSync('ontologies/requires.json', 'utf8') },
  outfile: 'site/public/assets/ontology-map.js',
  logLevel: 'info',
});

await import('./build-spec.mjs');
