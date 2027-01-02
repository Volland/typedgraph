import { readFileSync } from 'node:fs';
import { shouldColorize } from '../../cli/src/should-colorize.mjs';
import { start } from './command.mjs';

declare const __EXPLORER_VERSION__: string;

const asset = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

const r = await start(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (t) => process.stdout.write(t),
  err: (t) => process.stderr.write(t),
  assets: { js: asset('app.js'), css: asset('app.css'), licenses: asset('THIRD-PARTY-LICENSES.txt') },
  color: { out: shouldColorize(undefined, process.stdout.isTTY === true, process.env), err: shouldColorize(undefined, process.stderr.isTTY === true, process.env) },
  version: __EXPLORER_VERSION__,
});
if ('exit' in r) process.exitCode = r.exit;
else for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0));
