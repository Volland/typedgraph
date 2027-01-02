import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { insideRoot, type AgentId } from '@typedgraph/core';
import type { Ctx } from './cli.mjs';
import { headCwd, isPruned, MANIFEST, sessionsSettings } from './sessions-cache.mjs';

/** Starts `tg <args>` detached in `cwd`, without waiting; replaced in tests. */
export type Spawner = (args: string[], cwd: string) => void;

const DAY_MS = 86_400_000;
/** The detached index gives up silently after this many seconds. */
export const GIVE_UP_SECONDS = 30;

const detached: Spawner = (args, cwd) => {
  const entry = process.argv[1];
  const child = entry ? spawn(process.execPath, [entry, ...args], { cwd, detached: true, stdio: 'ignore', windowsHide: true }) : spawn('tg', args, { cwd, detached: true, stdio: 'ignore', windowsHide: true, shell: process.platform === 'win32' });
  child.on('error', () => undefined);
  child.unref();
};

let spawner: Spawner = detached;
/** Replace how the hooks start the detached index (tests); returns the previous one. */
export function setSpawner(s: Spawner): Spawner {
  const prev = spawner;
  spawner = s;
  return prev;
}

/**
 * `SessionEnd`: index the ending session from the hook input's `transcript_path`, when sessions are enabled and the
 * transcript is one of the project's and not of a pruned session, by starting a detached `tg sessions index` that gives up after 30 seconds.
 * Reads only the head of the transcript and the manifest, prints nothing and never waits.
 */
// @tg: implements:: [[openspec:tg-sessions#Session capture hook]]
// @tg: implements:: [[openspec:tg-sessions#Pruned sessions stay out]]
export function sessionEnd(ctx: Ctx, root: string | null, agent: AgentId): void {
  if (!root) return;
  const s = sessionsSettings(root, ctx.env);
  if (!s.enabled || !s.agents.includes(agent)) return;
  let input: { transcript_path?: unknown; session_id?: unknown } = {};
  try {
    input = JSON.parse(ctx.stdin?.() ?? '{}') as typeof input;
  } catch {
    return;
  }
  if (typeof input.transcript_path !== 'string' || !input.transcript_path.endsWith('.jsonl')) return;
  const path = resolve(ctx.cwd, input.transcript_path);
  if (!insideRoot(headCwd(agent, path), s.root)) return;
  // `--source` names the session, which would bring a pruned one back.
  if (isPruned(s, { agent, path })) return;
  spawner(['sessions', 'index', '--source', path, '--give-up', String(GIVE_UP_SECONDS)], s.root);
}

/**
 * `SessionStart`: the backstop for sessions that ended without `SessionEnd` (a crash, a killed terminal). When the
 * manifest was last written more than a day ago, or never, start a detached catch-up index. Only stats one file.
 */
// @tg: implements:: [[openspec:tg-sessions#Capture backstop]]
export function sessionStart(ctx: Ctx, root: string | null, agent: AgentId, now = Date.now()): void {
  if (!root) return;
  const s = sessionsSettings(root, ctx.env);
  if (!s.enabled || !s.agents.includes(agent)) return;
  let written = 0;
  try {
    written = statSync(join(s.root, MANIFEST)).mtimeMs;
  } catch {
    // Never indexed.
  }
  if (now - written <= DAY_MS) return;
  spawner(['sessions', 'index', '--give-up', String(GIVE_UP_SECONDS)], s.root);
}
