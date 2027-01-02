import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The reference `lat` command, from the version package.json pins. Never the one on the PATH, which can word its findings differently. */
const manifest = createRequire(import.meta.url).resolve('lat.md/package.json');
const LAT = join(dirname(manifest), 'dist/src/cli/index.js');

/** Run the reference `lat check` in a project. */
export function latCheck(cwd: string): { status: number | null; out: string } {
  const r = spawnSync(process.execPath, [LAT, 'check', '--no-color'], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  if (r.error) throw r.error;
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}
