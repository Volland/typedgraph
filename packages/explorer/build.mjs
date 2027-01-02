import { build } from 'esbuild';
import sveltePlugin from 'esbuild-svelte';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

/** esbuild drops Svelte's checks for development only if their condition is a defined name, not one that is imported. */
const production = {
  name: 'production',
  setup: (b) => b.onLoad({ filter: /[\\/]svelte[\\/]src[\\/].*\.js$/ }, async ({ path }) => ({
    contents: (await readFile(path, 'utf8')).replace(/^import \{ ((?:BROWSER|DEV)(?:, (?:BROWSER|DEV))*) \} from 'esm-env';$/m, ''),
  })),
};

/** The browser app as text, so that tests serve the same bundle the package holds. */
export async function buildWeb() {
  const r = await build({
    entryPoints: [at('src/web/app.ts'), at('src/web/app.css')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    conditions: ['svelte', 'browser', 'production'],
    define: { BROWSER: 'true', DEV: 'false' },
    plugins: [production, sveltePlugin({ compilerOptions: { css: 'external' } })],
    outdir: at('dist'),
    write: false,
    logLevel: 'warning',
  });
  const text = (ext) => r.outputFiles.find((f) => f.path.endsWith(ext)).text;
  return { js: text('.js'), css: text('.css') };
}
