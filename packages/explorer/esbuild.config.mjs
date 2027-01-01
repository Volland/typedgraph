import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildWeb } from './build.mjs';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const web = await buildWeb();
mkdirSync('dist', { recursive: true });
writeFileSync('dist/app.js', web.js);
writeFileSync('dist/app.css', web.css);
// The licenses of what the bundles hold, which their terms ask to keep.
const bundled = ['highlight.js', 'marked', 'svelte', 'yaml'];
const licenseOf = (name) => {
  const dir = fileURLToPath(new URL(`../../node_modules/${name}/`, import.meta.url));
  return `${name}\n\n${readFileSync(dir + readdirSync(dir).find((f) => /^licen[sc]e/i.test(f)), 'utf8').trim()}\n`;
};
const lucide = `lucide\n\n${readFileSync('src/lucide-license.txt', 'utf8').trim()}\n`;
writeFileSync('dist/THIRD-PARTY-LICENSES.txt', [...bundled.map(licenseOf), lucide].join(`\n${'-'.repeat(80)}\n\n`));

await build({
  entryPoints: ['src/main.mts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'dist/explorer.mjs',
  define: { __EXPLORER_VERSION__: JSON.stringify(version) },
  // createRequire lets bundled CommonJS dependencies (yaml) require node builtins from ESM.
  banner: { js: "#!/usr/bin/env node\nimport { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  // The project reader is shared with the CLI, which bundles its templates as text.
  loader: { '.md': 'text' },
  logLevel: 'info',
});
