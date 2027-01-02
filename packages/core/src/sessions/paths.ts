import type { TurnRecordCall } from './model.js';

/** Where a transcript was written: the project root and the home folder, both absolute and POSIX. */
export interface ReadContext {
  root: string;
  home?: string;
  /** Called before each record; a caller that runs out of time throws from it to stop the read. */
  tick?: () => void;
}

const trimSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** An absolute or root-relative path as a project-relative POSIX path, or null when it lies outside the project. */
export function projectPath(path: string, ctx: ReadContext, cwd: string | null = null): string | null {
  if (!path) return null;
  const root = trimSlash(ctx.root.replace(/\\/g, '/'));
  let p = path.replace(/\\/g, '/');
  if (!p.startsWith('/') && !/^[A-Za-z]:\//.test(p)) p = `${trimSlash((cwd ?? root).replace(/\\/g, '/'))}/${p}`;
  const parts: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  const abs = `${p.startsWith('/') ? '/' : ''}${parts.join('/')}`;
  if (abs === root) return null;
  return abs.startsWith(`${root}/`) ? abs.slice(root.length + 1) : null;
}

/** True when `dir` is the project root or a folder below it. */
export function insideRoot(dir: string | null | undefined, root: string): boolean {
  if (!dir) return false;
  const r = trimSlash(root.replace(/\\/g, '/'));
  const d = trimSlash(dir.replace(/\\/g, '/'));
  return d === r || d.startsWith(`${r}/`);
}

/** Text with the project root written as `.` and the home folder as `~`, so a quote never carries a machine's paths. */
export function localize(text: string, ctx: ReadContext): string {
  let t = text;
  const root = trimSlash(ctx.root.replace(/\\/g, '/'));
  if (root.length > 1) t = t.split(`${root}/`).join('./').split(root).join('.');
  const home = ctx.home ? trimSlash(ctx.home.replace(/\\/g, '/')) : '';
  if (home.length > 1) t = t.split(home).join('~');
  return t;
}

const PATCH_MARKER = /\*\*\* (?:Add File|Update File|Delete File|Move to): ([^\n\r"\\]+)/g;

/** The paths after `*** Add File:`, `*** Update File:`, `*** Delete File:` and `*** Move to:` markers anywhere in a text. */
export function patchFiles(text: string): string[] {
  const out: string[] = [];
  PATCH_MARKER.lastIndex = 0;
  for (let m = PATCH_MARKER.exec(text); m; m = PATCH_MARKER.exec(text)) out.push(m[1]!.trim());
  return out;
}

/** The tool name without an MCP server prefix (`mcp__tg__tg_record` is `tg_record`). */
export function bareTool(name: string): string {
  const i = name.lastIndexOf('__');
  return i === -1 ? name : name.slice(i + 2);
}

/** A `tg_record` or `tg_link` call from its tool name and input, or null for any other tool. */
export function recordCall(tool: string, input: unknown): TurnRecordCall | null {
  const bare = bareTool(tool);
  if (bare !== 'tg_record' && bare !== 'tg_link') return null;
  const a = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const s = (k: string): string | undefined => (typeof a[k] === 'string' ? a[k] : undefined);
  const call: TurnRecordCall = { tool: bare, apply: a.apply === true };
  for (const [key, from] of [['type', 'type'], ['title', 'title'], ['section', 'section'], ['edgeType', 'edgeType'], ['target', 'target']] as const) {
    const v = s(from);
    if (v !== undefined) call[key] = v;
  }
  return call;
}

/** The shell command of an `exec_command`-style call nested in a code-mode script: each `cmd: "..."` it holds. */
export function nestedCommands(script: string): string[] {
  const out: string[] = [];
  const re = /\bcmd\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  for (let m = re.exec(script); m; m = re.exec(script)) {
    try {
      out.push(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      out.push(m[1]!);
    }
  }
  return out;
}

/** The exit code a tool output reports: a JSON `exit_code`, or `Exit code: N` / `Process exited with code N`. */
export function exitCodeOf(text: string): number | undefined {
  const m = /"exit_code"\s*:\s*(-?\d+)/.exec(text) ?? /(?:^|\n)\s*(?:Exit code|Process exited with code)[: ]\s*(-?\d+)/i.exec(text);
  return m ? Number(m[1]) : undefined;
}
