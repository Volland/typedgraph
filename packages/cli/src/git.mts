import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * The one git helper of Phase A (`tg impact`, `tg context --since`, `tg drift`). Every call passes an argument
 * array to `execFileSync`, never a shell string, so a ref such as `main; rm -rf /` reaches git as one argument and
 * git rejects it.
 */

export class GitError extends Error {}

const MAX_BUFFER = 256 * 1024 * 1024;

function git(root: string, args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: MAX_BUFFER });
  } catch (e) {
    const stderr = String((e as { stderr?: unknown }).stderr ?? '').trim();
    throw new GitError(stderr.split('\n')[0] || `git ${args[0]} failed`);
  }
}

export function isWorkTree(root: string): boolean {
  try {
    return git(root, ['rev-parse', '--is-inside-work-tree']).trim() === 'true';
  } catch {
    return false;
  }
}

/** The commit a ref names, or a `GitError` naming the ref git cannot resolve. */
export function resolveRef(root: string, ref: string): string {
  if (ref.startsWith('-')) throw new GitError(`not a ref: ${ref}`);
  try {
    return git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]).trim();
  } catch {
    throw new GitError(`git cannot resolve the ref "${ref}"`);
  }
}

/** The merge base of a ref and HEAD, as `git diff <ref>...` uses it. */
export function mergeBase(root: string, ref: string): string {
  const commit = resolveRef(root, ref);
  try {
    return git(root, ['merge-base', commit, 'HEAD']).trim();
  } catch {
    // An unborn HEAD or unrelated histories: compare with the ref itself.
    return commit;
  }
}

/** A file's text at a commit, or null when it did not exist there; an empty commit is the index. `path` is relative to `root`, which may be a subfolder of the repository. */
export function showFile(root: string, commit: string, path: string): string | null {
  try {
    return git(root, ['show', `${commit}:./${path}`]);
  } catch {
    return null;
  }
}

const untrackedFiles = (root: string): string[] => git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);

/** Files under `root` whose text in the working tree is not the one in the index, untracked ones included. */
export function unstagedFiles(root: string): string[] {
  return [...git(root, ['diff', '--name-only', '--relative', '-z']).split('\0').filter(Boolean), ...untrackedFiles(root)];
}

/** Inclusive 1-based line range. */
export type LineRange = [number, number];

export interface FileChange {
  /** Path in the working tree (or index); for a deleted file, its old path. */
  path: string;
  /** Path at the base; differs from `path` for a rename. */
  oldPath: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  /** Changed lines in the new text. A pure deletion is recorded as the line after it, clamped to 1. */
  newRanges: LineRange[];
  /** Changed lines in the old text. */
  oldRanges: LineRange[];
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Parse `git diff --unified=0 -M` output. */
// @tg: implements:: [[openspec:tg-impact#Changed symbols from a diff]]
export function parseDiff(text: string): FileChange[] {
  const out: FileChange[] = [];
  let cur: FileChange | null = null;
  const unquote = (p: string) => (p.startsWith('"') ? JSON.parse(p) as string : p);
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      cur = { path: '', oldPath: '', status: 'modified', newRanges: [], oldRanges: [] };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('new file mode')) cur.status = 'added';
    else if (line.startsWith('deleted file mode')) cur.status = 'deleted';
    else if (line.startsWith('rename from ')) {
      cur.status = 'renamed';
      cur.oldPath = unquote(line.slice('rename from '.length));
    } else if (line.startsWith('rename to ')) cur.path = unquote(line.slice('rename to '.length));
    else if (line.startsWith('--- ')) {
      const p = line.slice(4);
      if (p !== '/dev/null') cur.oldPath = unquote(p).replace(/^"?a\//, '');
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      if (p !== '/dev/null') cur.path = unquote(p).replace(/^"?b\//, '');
    } else {
      const m = HUNK.exec(line);
      if (!m) continue;
      const [a, b, c, d] = [Number(m[1]), m[2] === undefined ? 1 : Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      if (b > 0) cur.oldRanges.push([a, a + b - 1]);
      cur.newRanges.push(d > 0 ? [c, c + d - 1] : [Math.max(1, c + 1), Math.max(1, c + 1)]);
    }
  }
  for (const f of out) {
    if (!f.path) f.path = f.oldPath;
    if (!f.oldPath) f.oldPath = f.path;
  }
  return out.filter((f) => f.path);
}

/**
 * Changes from `base` to the working tree, untracked files included as added, or, with `staged`, from HEAD to the
 * index. Paths are relative to `root`; when it is a subfolder of the repository, changes outside it are left out.
 */
// @tg: implements:: [[openspec:tg-impact#Changed symbols from a diff]]
export function diffChanges(root: string, opts: { base: string } | { staged: true }): FileChange[] {
  const common = ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--unified=0', '-M', '--relative'];
  if ('staged' in opts) return parseDiff(git(root, [...common, '--cached', 'HEAD']));
  const changes = parseDiff(git(root, [...common, opts.base, '--']));
  for (const path of untrackedFiles(root)) {
    if (changes.some((c) => c.path === path)) continue;
    changes.push({ path, oldPath: path, status: 'added', newRanges: [[1, Number.MAX_SAFE_INTEGER]], oldRanges: [] });
  }
  return changes.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
}

/** Changed lines (added plus deleted) per tracked file under `root` since HEAD, with paths relative to `root`. */
// @tg: implements:: [[openspec:tg-agent-integration#Agent hooks]]
export function changedLineCounts(root: string): { path: string; lines: number }[] {
  return git(root, ['-c', 'core.quotePath=false', 'diff', '--numstat', '--relative', 'HEAD']).split('\n').flatMap((line) => {
    const [added, deleted, path] = line.split('\t');
    return path ? [{ path, lines: (parseInt(added!, 10) || 0) + (parseInt(deleted!, 10) || 0) }] : [];
  });
}

/** What changed since a ref: the merge base it is compared with, and the changed files. */
export interface Diff {
  base: string;
  changes: FileChange[];
}

/** The changes from the merge base of a ref and HEAD to the working tree. */
export function diffSince(root: string, ref: string): Diff {
  const base = mergeBase(root, ref);
  return { base, changes: diffChanges(root, { base }) };
}

// ---- history for tg drift -------------------------------------------------------------------------------------------

/** Commits a shallow clone cut its history at; empty for a full clone. */
export function shallowCommits(root: string): Set<string> {
  try {
    if (git(root, ['rev-parse', '--is-shallow-repository']).trim() !== 'true') return new Set();
    const file = git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'shallow']).trim();
    return new Set(readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

/** The commit that last changed a line: its id and committer time in seconds; `working tree` lines are newest. */
export interface LineOrigin {
  commit: string;
  time: number;
  /** The commit is where a shallow clone cut history, so the line may be older than it looks. */
  boundary: boolean;
}

export const WORKING_TREE = 'working tree';
const ZERO = /^0{40}$/;

/** Parse `git blame --porcelain` into one origin per line (index 0 is line 1). */
export function parseBlame(text: string, shallow: ReadonlySet<string> = new Set()): LineOrigin[] {
  const out: LineOrigin[] = [];
  const times = new Map<string, number>();
  let commit = '';
  let line = 0;
  for (const l of text.split('\n')) {
    const head = /^([0-9a-f]{40}) \d+ (\d+)/.exec(l);
    if (head) {
      commit = head[1]!;
      line = Number(head[2]);
    } else if (l.startsWith('committer-time ')) times.set(commit, Number(l.slice('committer-time '.length)));
    else if (l.startsWith('\t')) {
      out[line - 1] = ZERO.test(commit)
        ? { commit: WORKING_TREE, time: Number.POSITIVE_INFINITY, boundary: false }
        : { commit, time: times.get(commit) ?? 0, boundary: shallow.has(commit) };
    }
  }
  return out;
}

/**
 * Who last changed each line of a file in the working tree, ignoring whitespace-only changes and the commits listed
 * in `.git-blame-ignore-revs`. A file git does not track yet is all working tree; null when the file is not there.
 */
export async function blameFile(root: string, path: string, shallow: ReadonlySet<string>): Promise<LineOrigin[] | null> {
  if (!existsSync(join(root, path))) return null;
  const ignore = existsSync(join(root, '.git-blame-ignore-revs')) ? ['--ignore-revs-file', '.git-blame-ignore-revs'] : [];
  try {
    const { stdout } = await execFileAsync('git', ['blame', '--porcelain', '-w', '--root', ...ignore, '--', path], { cwd: root, encoding: 'utf8', maxBuffer: MAX_BUFFER });
    return parseBlame(stdout, shallow);
  } catch {
    const lines = readFileSync(join(root, path), 'utf8').split('\n').length;
    return Array.from({ length: lines }, () => ({ commit: WORKING_TREE, time: Number.POSITIVE_INFINITY, boundary: false }));
  }
}
