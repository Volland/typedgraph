// Builds the color scheme playground: captures the real output of the colored tg commands, tagged by style key,
// on the fixtures of scripts/color-preview and injects it into page.html.
// Usage (from the repository root): node scripts/color-schemes/generate.mjs . <out.html>
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';

const [repo, outFile] = process.argv.slice(2).map((p) => resolve(p));
if (!outFile) throw new Error('usage: generate.mjs <repo> <out.html>');
const here = import.meta.dirname;
const tmp = mkdtempSync(join(tmpdir(), 'tg-color-schemes-'));

try {
  // 1. Bundle the CLI with styleText replaced, in colors.mts only, by a function that tags each styled run.
  const bundle = join(tmp, 'capture.mjs');
  await build({
    entryPoints: [join(here, 'capture.mts')],
    absWorkingDir: repo,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: bundle,
    define: { __TG_VERSION__: '"0.0.0"' },
    loader: { '.md': 'text' },
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    logLevel: 'warning',
    plugins: [{
      name: 'tag-styles',
      setup(b) {
        b.onResolve({ filter: /^node:util$/ }, (a) => (a.importer.endsWith('colors.mts') ? { path: join(here, 'shim-util.mjs') } : undefined));
      },
    }],
  });
  const capture = (cwd, ...args) => JSON.parse(execFileSync('node', [bundle, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));

  // 2. The fixtures of scripts/color-preview, built with the bundle in place of tg.
  const fixtures = join(tmp, 'fixtures');
  execFileSync(join(repo, 'scripts/color-preview/make-fixtures.sh'), [repo, fixtures], { env: { ...process.env, TG: `node ${bundle}` }, stdio: ['ignore', 'ignore', 'inherit'] });
  const at = (name) => join(fixtures, name);

  // 3. The commands the color preview shows, each tagged by style key.
  const runs = [
    ['ontology', 'tg ontology', repo, 'ontology'],
    ['ontology-check', 'tg ontology check', at('project'), 'ontology', 'check'],
    ['check', 'tg check', at('project'), 'check'],
    ['check-clean', 'tg check (clean repository)', repo, 'check'],
    ['validate', 'tg validate', at('vault'), 'validate'],
    ['okf', 'tg okf check', at('okf'), 'okf', 'check'],
    ['trace', 'tg trace', at('trace'), 'trace'],
    ['migrate', 'tg migrate --dry-run --no-setup', at('lat'), 'migrate', '--dry-run', '--no-setup'],
    ['upgrade', 'tg upgrade --dry-run', at('upgrade'), 'upgrade', '--dry-run'],
    ['init', 'tg init --agent claude --dry-run', at('fresh'), 'init', '--agent', 'claude', '--dry-run'],
    ['help', 'tg help', repo, 'help'],
    ['help-command', 'tg ontology --help', repo, 'ontology', '--help'],
  ];
  const samples = Object.fromEntries(runs.map(([id, title, cwd, ...args]) => [id, { title, segments: capture(cwd, ...args) }]));
  const themes = capture(repo, '--themes');
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const page = readFileSync(join(here, 'page.html'), 'utf8').replace('/*DATA*/null', json(samples)).replace('/*THEMES*/null', json(themes));
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, page);
  console.log(`wrote ${outFile}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
