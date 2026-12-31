import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

/** The browser app as text, so that tests serve the same bundle the package holds. */
export async function buildWeb() {
  const r = await build({
    entryPoints: [at('src/web/app.tsx'), at('src/web/app.css')],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    outdir: at('dist'),
    write: false,
    logLevel: 'warning',
  });
  const text = (ext) => r.outputFiles.find((f) => f.path.endsWith(ext)).text;
  return { js: text('.js'), css: text('.css') };
}
