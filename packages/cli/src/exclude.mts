import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileIgnore, type IgnoreRules } from '@typedgraph/core';
import { expandBraces } from './globs.mjs';
import { DOCS_DIRS } from './root.mjs';

/** One `exclude` entry: a glob with the `.gitignore` meaning, or (`rules: null`) every file that git ignores. */
interface Rule {
  negate: boolean;
  rules: IgnoreRules | null;
  /** Whether a `!` entry can match something below `dir`, so that an excluded folder must still be read. */
  reaches(dir: string): boolean;
}

/** What is known about a folder: which rules it matched, whether git ignores it, and the `.gitignore` files above it. */
export interface FolderState {
  matched: boolean[];
  ignored: boolean;
  scopes: { base: string; rules: IgnoreRules }[];
}

/** Folders skipped unless an entry says `!<name>`: `.tg`, which holds tg's own caches, at the root, the others at any depth. */
const ALWAYS_SKIP = ['.git', '.tg', 'node_modules'];

/** What a walk leaves out that does not follow the project config. */
const WALK_EXCLUDE = ['/.*'];
/** What `notes` leaves out without an `exclude` of its own. */
export const DEFAULT_EXCLUDE: readonly string[] = ['.*'];
/** What `code` leaves out without an `exclude` of its own, next to the files that {@link isDocsFile} names. */
export const DEFAULT_CODE_EXCLUDE: readonly string[] = [...DEFAULT_EXCLUDE, ...DOCS_DIRS.map((d) => `/${d}/`)];
/** Markdown and AsciiDoc files; no pattern, because one like `*.md` would also match a folder of that name. */
export const isDocsFile = (path: string): boolean => path.endsWith('.md') || path.toLowerCase().endsWith('.adoc');

const parse = (entry: string): { negate: boolean; glob: string } => {
  const negate = entry.startsWith('!');
  return { negate, glob: entry.slice(negate ? 1 : 0).trim().replace(/^\.\//, '') };
};
/** The folder that an entry `!<name>` brings back by its exact name, else null. */
const keptName = ({ negate, glob }: { negate: boolean; glob: string }): string | null => (negate ? glob.replace(/^\/+|\/+$/g, '') : null);

function globRule(glob: string, negate: boolean): Rule {
  const anchored = glob.replace(/\/+$/, '').includes('/');
  const literal: string[] = [];
  for (const s of glob.replace(/^\/+|\/+$/g, '').split('/')) {
    if (/[*?[\\]/.test(s)) break;
    literal.push(s);
  }
  const reaches = (dir: string) => !anchored || dir.split('/').every((s, i) => i >= literal.length || s === literal[i]);
  return { negate, rules: compileIgnore(glob), reaches };
}

/**
 * Which files under a project root are left out: what git ignores, unless `useGitignore` is false, then the `exclude`
 * entries in order, the last match winning, where an entry that matches a folder holds for everything below it. `.git`, the root's
 * `.tg` and `node_modules` are left out unless an entry is exactly `!.git`, `!.tg` or `!node_modules`.
 */
// @lat: [[cli#Excluded files]]
// @tg: implements:: [[openspec:tg-cli#Excluded files]]
// @tg: implements:: [[openspec:symbol-provider#Source walker]]
export class Exclusion {
  private readonly rules: Rule[];
  private readonly skip: Set<string>;

  constructor(private readonly root: string, exclude: readonly string[] = WALK_EXCLUDE, useGitignore = true) {
    const entries = exclude.map(parse).flatMap(({ negate, glob }) => expandBraces(glob).filter(Boolean).map((g) => ({ negate, glob: g })));
    const git: Rule[] = useGitignore ? [{ negate: false, rules: null, reaches: () => true }] : [];
    this.rules = [...git, ...entries.map(({ negate, glob }) => globRule(glob, negate))];
    const kept = new Set(entries.map(keptName));
    this.skip = new Set(ALWAYS_SKIP.filter((n) => !kept.has(n)));
  }

  /** The state of the project root. */
  start(): FolderState {
    return this.withGitignore({ matched: this.rules.map(() => false), ignored: false, scopes: [] }, '');
  }

  /** Whether `path`, in a folder with state `parent`, is left out, and its state when it is a folder worth reading. */
  step(parent: FolderState, path: string, isDir: boolean): { excluded: boolean; folder: FolderState | null } {
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (this.skip.has(name) && (name !== '.tg' || path === name)) return { excluded: true, folder: null };
    let ignored = parent.ignored;
    if (!ignored) {
      for (const s of parent.scopes) ignored = s.rules.test(s.base ? path.slice(s.base.length + 1) : path, isDir) ?? ignored;
    }
    const matched = this.rules.map((r, i) => (r.rules ? parent.matched[i]! || r.rules.test(path, isDir) === true : ignored));
    const last = matched.lastIndexOf(true);
    const excluded = last !== -1 && !this.rules[last]!.negate;
    // A later `!` entry can take back a part of an excluded folder.
    const open = isDir && (!excluded || this.rules.some((r, i) => i > last && r.negate && r.reaches(path)));
    return { excluded, folder: open ? this.withGitignore({ matched, ignored, scopes: parent.scopes }, path) : null };
  }

  /** Whether a file is left out, judged by its path alone, so also for one that was deleted. */
  excludes(path: string): boolean {
    let state = this.start();
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      const { folder } = this.step(state, parts.slice(0, i).join('/'), true);
      if (!folder) return true;
      state = folder;
    }
    return this.step(state, path, false).excluded;
  }

  private withGitignore(state: FolderState, dir: string): FolderState {
    try {
      return { ...state, scopes: [...state.scopes, { base: dir, rules: compileIgnore(readFileSync(join(this.root, dir, '.gitignore'), 'utf8')) }] };
    } catch {
      return state; // no .gitignore here
    }
  }
}
