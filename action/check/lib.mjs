// The Typed Graph pull request action: plain Node, no dependencies, so the action needs no build step.
// Everything here is a pure function or takes its `fetch` and `git` from the caller, so it runs under test.

import { execFileSync } from 'node:child_process';

/** The first line of every comment `tg review --format markdown` writes. */
export const MARKER = '<!-- tg:review v1 -->';

/** Room left under GitHub's 65,536-character comment limit for what the action adds after the review. */
export const REVIEW_MAX_BYTES = 60000;

// ---- comments -------------------------------------------------------------------------------------------------------

/**
 * The action's own comment among a pull request's comments: the first that starts with the marker and was written by a
 * bot, so a person quoting the marker is never edited.
 */
// @tg: implements:: [[openspec:tg-action#One comment per pull request]]
export function findOwnComment(comments) {
  return comments.find((c) => typeof c.body === 'string' && c.body.startsWith(MARKER) && c.user?.type === 'Bot') ?? null;
}

/** What to do with the comment: create it, update it, or leave it when its text is the same. */
export function planComment(existing, body) {
  if (!existing) return { action: 'create' };
  if (existing.body.trim() === body.trim()) return { action: 'skip', id: existing.id };
  return { action: 'update', id: existing.id };
}

// ---- approvals ------------------------------------------------------------------------------------------------------

/**
 * Logins whose latest deciding review is an approval. A plain comment review does not change a decision; a dismissed
 * approval or a request for changes takes it back. Reviews come oldest first, as the API lists them.
 */
// @tg: implements:: [[openspec:tg-action#Approvers from reviews]]
export function approversOf(reviews) {
  const latest = new Map();
  for (const r of reviews) {
    const login = r.user?.login;
    if (!login || r.state === 'COMMENTED' || r.state === 'PENDING') continue;
    latest.set(login.toLowerCase(), r.state);
  }
  return [...latest].filter(([, state]) => state === 'APPROVED').map(([login]) => login).sort();
}

// ---- the REST API ---------------------------------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** A minimal GitHub REST client over `fetch`; `request` returns parsed JSON and throws `ApiError` on a failure. */
export function github({ token, apiUrl = 'https://api.github.com', fetchImpl = fetch }) {
  const request = async (method, path, body) => {
    const res = await fetchImpl(`${apiUrl}${path}`, {
      method,
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new ApiError(res.status, `${method} ${path}: ${res.status} ${await res.text().catch(() => '')}`.trim());
    return res.status === 204 ? null : res.json();
  };
  /** Every page of a list endpoint, 100 at a time. */
  const all = async (path) => {
    const out = [];
    for (let page = 1; page <= 50; page++) {
      const items = await request('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      out.push(...items);
      if (items.length < 100) break;
    }
    return out;
  };
  return { request, all };
}

/** Create, update or leave the action's comment; returns what it did. */
export async function upsertComment(api, repo, number, body) {
  const existing = findOwnComment(await api.all(`/repos/${repo}/issues/${number}/comments`));
  const plan = planComment(existing, body);
  if (plan.action === 'create') await api.request('POST', `/repos/${repo}/issues/${number}/comments`, { body });
  if (plan.action === 'update') await api.request('PATCH', `/repos/${repo}/issues/comments/${plan.id}`, { body });
  return plan;
}

export async function fetchApprovers(api, repo, number) {
  return approversOf(await api.all(`/repos/${repo}/pulls/${number}/reviews`));
}

// ---- the pull request -----------------------------------------------------------------------------------------------

/** The pull request an event is about, from the event payload: number, base branch, and whether it comes from a fork. */
export function pullRequestOf(event) {
  const pr = event?.pull_request;
  if (!pr) return null;
  const head = pr.head?.repo?.full_name;
  const base = pr.base?.repo?.full_name ?? event.repository?.full_name;
  return { number: pr.number, base: pr.base?.ref ?? null, fork: Boolean(head && base && head !== base) };
}

// ---- history --------------------------------------------------------------------------------------------------------

/** Run git with an argument array (never a shell), returning stdout, or null when it fails. */
export function gitIn(cwd) {
  return (...args) => {
    try {
      return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch {
      return null;
    }
  };
}

/**
 * A branch name git accepts as one ref, so it can be passed to git and to `tg` without surprises. The workflow template
 * and action.yml keep the rest of the rule: inputs only through `env:`, no `pull_request_target`, three permissions.
 */
// @tg: implements:: [[openspec:tg-action#Workflow security]]
export const isBranchName = (name) => typeof name === 'string' && /^[A-Za-z0-9._/-]+$/.test(name) && !name.startsWith('-') && !name.includes('..');

/**
 * Make the merge base of `origin/<base>` and HEAD reachable. `full` fetches the whole history of a shallow clone, which
 * `tg drift` needs to date every edge; `merge-base` fetches the base branch and deepens step by step until git finds the
 * merge base, then falls back to the whole history. Returns the ref to pass as `--since`.
 */
// @tg: implements:: [[openspec:tg-action#Merge base available]] {reviewed: "fp:e17e8d097632"}
export function ensureMergeBase(git, base, mode = 'full', steps = [50, 200, 1000]) {
  if (!isBranchName(base)) throw new Error(`not a branch name: ${JSON.stringify(base)}`);
  const ref = `origin/${base}`;
  const spec = `+refs/heads/${base}:refs/remotes/origin/${base}`;
  const shallow = () => git('rev-parse', '--is-shallow-repository') === 'true';
  const found = () => git('merge-base', ref, 'HEAD') !== null;
  if (!shallow()) {
    if (git('rev-parse', '--verify', '--quiet', ref) === null) git('fetch', '--no-tags', 'origin', spec);
    if (found()) return { ref, fetched: 'none' };
  }
  if (mode === 'full' && shallow()) {
    git('fetch', '--no-tags', '--unshallow', 'origin', spec);
    if (found()) return { ref, fetched: 'full' };
  }
  // Each side is deepened by its own fetch: since git 2.5x a deepen moves only the boundary of the refs it fetches, so
  // the pull request head would stay cut at depth 1 while the base branch grows.
  const head = git('rev-parse', 'HEAD');
  git('fetch', '--no-tags', `--depth=${steps[0]}`, 'origin', spec);
  for (const n of steps) {
    if (found()) return { ref, fetched: 'merge-base' };
    git('fetch', '--no-tags', `--deepen=${n}`, 'origin', spec);
    if (head) git('fetch', '--no-tags', `--deepen=${n}`, 'origin', head);
  }
  if (found()) return { ref, fetched: 'merge-base' };
  if (shallow()) git('fetch', '--no-tags', '--unshallow', 'origin', spec);
  if (found()) return { ref, fetched: 'full' };
  throw new Error(`no merge base between ${ref} and HEAD, even with the whole history`);
}

// ---- the result -----------------------------------------------------------------------------------------------------

/**
 * Whether the job fails: on a blocking review, on errors from `tg check` or `tg validate`, and with `strict` on any
 * warning.
 */
// @tg: implements:: [[openspec:tg-action#Failure policy]]
export function verdict({ reviewExit, checkExit, validateExit, warnings, strict }) {
  const blocking = reviewExit === 1 || checkExit === 1 || validateExit === 1;
  return { blocking, fail: blocking || (strict && warnings > 0) || reviewExit === 2 || checkExit === 2 || validateExit === 2 };
}

/** Text cut to at most `max` bytes, on a line boundary, with a note when it was cut. */
export function capBytes(text, max) {
  if (Buffer.byteLength(text) <= max) return text;
  const lines = text.split('\n');
  let out = '';
  for (const line of lines) {
    if (Buffer.byteLength(`${out}${line}\n`) > max - 40) break;
    out += `${line}\n`;
  }
  return `${out}… cut; run it locally to see the rest.\n`;
}
