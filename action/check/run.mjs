// Entry point of the Typed Graph pull request action. Inputs arrive as environment variables (set from `with:` in
// action.yml), never as text inside a shell command, and every command runs from an argument array.

import { spawn } from 'node:child_process';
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

/** Run tg with arguments from an array, without blocking other runs; never rejects on a non-zero exit. */
async function tg(cwd, args) {
  const [cmd, ...pre] = tgCommand(env);
  const child = spawn(cmd, [...pre, '--no-color', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, TG_NO_UPDATE_CHECK: '1' } });
  let out = '';
  let err = '';
  child.stdout.setEncoding('utf8').on('data', (t) => (out += t));
  child.stderr.setEncoding('utf8').on('data', (t) => (err += t));
  const code = await new Promise((done, fail) => child.on('error', fail).on('close', done));
  return { code: code ?? 2, out, err };
}

runAction(env, { tg }).catch((e) => {
  console.log(`::error title=Typed Graph::${String(e.message ?? e).replace(/\r?\n/g, ' ')}`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'fail=true\nblocking=false\n');
  process.exitCode = 1;
});
