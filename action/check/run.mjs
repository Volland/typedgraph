// Entry point of the Typed Graph pull request action. Inputs arrive as environment variables (set from `with:` in
// action.yml), never as text inside a shell command, and every command runs from an argument array.

import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runAction } from './action.mjs';

const env = process.env;

/** The tg command: the given `tg.mjs` under node, else the pinned package through npx. */
// @tg: implements:: [[openspec:tg-action#Composite action]]
export function tgCommand(env) {
  if (env.TG_CLI) return [process.execPath, resolve(env.TG_CLI)];
  const version = (env.TG_VERSION ?? '').trim();
  if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version)) throw new Error(`version must be a release such as 0.36.0, not "${version}"`);
  return ['npx', '--yes', `@typedgraph/cli@${version}`];
}

/** Run tg with arguments from an array; never throws on a non-zero exit. */
async function tg(cwd, args) {
  const [cmd, ...pre] = tgCommand(env);
  const r = spawnSync(cmd, [...pre, '--no-color', ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...env, TG_NO_UPDATE_CHECK: '1' } });
  if (r.error) throw r.error;
  return { code: r.status ?? 2, out: r.stdout ?? '', err: r.stderr ?? '' };
}

runAction(env, { tg }).catch((e) => {
  console.log(`::error title=Typed Graph::${String(e.message ?? e).replace(/\r?\n/g, ' ')}`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'fail=true\nblocking=false\n');
  process.exitCode = 1;
});
