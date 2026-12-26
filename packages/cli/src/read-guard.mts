import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { configFolder } from '@typedgraph/core';
import { Project } from './project.mjs';
import { declaredRoles } from './roles.mjs';
import { DOCS_DIRS, existingDocsDir, findRoot } from './root.mjs';

/** What a file tool of the agent is about to do, as Claude Code passes it to a PreToolUse hook. */
interface ToolCall {
  cwd?: unknown;
  tool_name?: unknown;
  tool_input?: { file_path?: unknown; path?: unknown; pattern?: unknown };
}

/** Folders of the spec frameworks, blocked whether or not tg reads a file in them. */
const SPEC_DIRS = ['openspec', '.specify', '.kiro', '.spec-workflow', '_bmad', '.bmad-core', '_bmad-output', '.planning', '.openflow'];
const CHANGES = 'openspec/changes';
/** Where Claude Code keeps git worktrees, each with a copy of the docs. */
const WORKTREES = '.claude/worktrees';

const USE_TOOLS = 'use tg_section, tg_search or tg_context instead';

/** The path of `p` with every symlink resolved, as far as it exists. */
function real(p: string): string {
  let rest = '';
  for (let at = p; ; at = dirname(at)) {
    try {
      // The native call follows links before it applies `..`, as opening the file does.
      return join(realpathSync.native(at), rest);
    } catch {
      if (dirname(at) === at) return p;
      rest = join(basename(at), rest);
    }
  }
}

const within = (dir: string, p: string): boolean => p === dir || p.startsWith(dir.endsWith(sep) ? dir : `${dir}${sep}`);

/**
 * The folders a role excludes, in every project of the call that declares it: a role may be new in the worktree the
 * agent works in. Throws when none declares it; a broken one is an error of the config, which blocks before this.
 */
function excludedFolders(projects: readonly Project[], name: string): string[] {
  const roles = projects.flatMap((p) => declaredRoles(p).roles.get(name) ?? []);
  if (!roles.length) throw new Error(`no role "${name}" is declared`);
  return roles.flatMap((r) => r.exclude?.folders ?? []).map(configFolder);
}

/**
 * Why a call of `Read`, `Grep` or `Glob` is blocked for an agent behind a role, or null when it is allowed. Throws when
 * the input cannot be judged, which blocks as well: unlike the other hooks, this one exists to block.
 */
// @tg: implements:: [[cli#Roles]]
// @tg: implements:: [[openspec:tg-agent-integration#Role read guard]]
// @tg: implements:: [[openspec:tg-agent-integration#Read guard in worktrees]]
// @tg: implements:: [[openspec:tg-agent-integration#Draft readable behind a role]]
export function guardReason(root: string, cwd: string, role: string, input: string): string | null {
  const call = JSON.parse(input) as ToolCall | null;
  const tool = call?.tool_name;
  if (typeof tool !== 'string') throw new Error('no tool_name in the hook input');
  if (tool !== 'Read' && tool !== 'Grep' && tool !== 'Glob') return null;
  const from = typeof call!.cwd === 'string' && call!.cwd ? call!.cwd : cwd;
  const { file_path: file, path, pattern } = call!.tool_input ?? {};
  const given = tool === 'Read' ? file : (path ?? from);
  if (typeof given !== 'string' || !given) throw new Error(`no path in the input of ${tool}`);
  let asked = given;
  if (tool === 'Glob') {
    if (typeof pattern !== 'string') throw new Error('no pattern in the input of Glob');
    // The folders a pattern names before its first wildcard are part of the path.
    const parts = pattern.split('/');
    const wild = parts.findIndex((s) => /[*?[{]/.test(s));
    const fixed = parts.slice(0, wild === -1 ? undefined : wild).join('/');
    asked = isAbsolute(pattern) ? fixed || '/' : fixed ? `${asked}/${fixed}` : asked;
  }
  if (asked === '~' || asked.startsWith('~/')) asked = homedir() + asked.slice(1);
  if (asked !== asked.trim()) throw new Error('the path starts or ends with a space');
  const written = isAbsolute(asked) ? asked : `${from}/${asked}`;

  // Compared without case, so a file system that ignores it opens nothing that was not judged.
  const key = (p: string) => p.toLowerCase();
  const forms = [...new Set([resolve(written), real(resolve(written)), real(written)])];
  // The path may be in another copy of the project than the hook's, such as a git worktree.
  const roots = [...new Set([root, ...[from, ...forms].flatMap((p) => findRoot(p) ?? [])])];
  const tops = [...new Set(roots.flatMap((r) => [r, real(r)]))];
  const isDir = (p: string) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const projects = new Map(roots.map((r) => [r, existingDocsDir(r) ? new Project(r) : null]));
  for (const project of projects.values()) {
    const broken = project?.config().error ?? project?.config().rolesError;
    if (broken) throw new Error(`the config cannot be used: ${broken}`);
  }
  const excluded = excludedFolders([...projects.values()].filter((p) => p !== null), role);
  const blocked = roots.flatMap((r) => {
    const project = projects.get(r);
    const specs = project?.specPaths() ?? [];
    // A spec file of a framework without a folder of its own blocks the folder that holds it, with its plan and drafts.
    const specDirs = specs.map((p) => dirname(p)).filter((d) => d !== '.' && d !== 'docs');
    return [...DOCS_DIRS, '.tg', ...SPEC_DIRS, ...specs, ...specDirs, ...excluded, ...(project?.noteFiles() ?? [])].flatMap((p) => [r, real(r)].flatMap((t) => [join(t, p), real(join(t, p))]));
  }).map(key);
  const copies = tops.map((t) => join(t, WORKTREES)).filter(isDir).map(key);

  /** Whether a path is inside one active change: its files are the draft a reviewer reads. */
  const inDraft = (p: string): boolean => tops.some((t) => {
    const below = relative(key(join(t, CHANGES)), key(p));
    if (!below || isAbsolute(below) || /^(?:\.\.|archive)(?:[\\/]|$)/.test(below)) return false;
    // The name as written: the file system may tell cases apart.
    return isDir(join(t, CHANGES, p.slice(-below.length).split(sep)[0]!));
  });

  if (forms.every(inDraft)) return null;
  if (forms.some((f) => !inDraft(f) && blocked.some((b) => within(b, key(f))))) return `${tool} is blocked on docs, specs, notes and the folders the role excludes; ${USE_TOOLS}. Within ${CHANGES}/ only the files of one active change can be read.`;
  if (tool === 'Grep' && forms.some((f) => [...blocked, ...copies].some((b) => within(key(f), b) && !inDraft(f)))) return `Grep would search docs, specs or a folder the role excludes in ${relative(root, resolve(written)) || 'the whole project'}; give it a source folder, such as path: "src". For docs ${USE_TOOLS}.`;
  return null;
}
