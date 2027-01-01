import { sha256Hex } from '../code/fingerprint.js';
import { tally, type ReadResult, type SessionMeta, type Turn, type TurnEdit, type TurnKind } from './model.js';
import { bareTool, localize, projectPath, recordCall, type ReadContext } from './paths.js';

/**
 * Record types Claude Code writes that carry no conversation, or carry account and credential data. They are
 * ignored, not counted as skipped, so the skipped count shows format drift and not noise.
 */
const IGNORED_TYPES = new Set([
  'attachment', 'data-flow-records', 'last-prompt', 'mode', 'permission-mode', 'session-owner', 'atis-latch', 'tools-used',
  'queue-operation', 'summary', 'custom-title', 'tag', 'agent-name', 'agent-setting', 'pr-link', 'progress', 'worktree-state',
]);
const IGNORED_PREFIXES = ['api-request', 'file-history'];

/** Tools whose input names a file, and the input keys that hold it. */
const FILE_TOOLS: Record<string, readonly string[]> = {
  Edit: ['file_path'],
  Write: ['file_path'],
  MultiEdit: ['file_path'],
  NotebookEdit: ['notebook_path'],
  Read: ['file_path'],
};
/** Tools that change files. */
export const CLAUDE_EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/** User text that is the harness talking, not the person: never a turn. */
const HARNESS_TEXT = /^\s*<(local-command-stdout|local-command-stderr|local-command-caveat|task-notification|system-reminder|bash-input|bash-stdout|bash-stderr|user-memory-input)\b/;
const COMMAND_TEXT = /<command-name>\s*([^<]*)<\/command-name>/;
const INTERRUPT_TEXT = /^\s*\[Request interrupted by user/;
const REJECTED_TEXT = /(The user doesn't want to proceed with this tool use|tool use was rejected)/i;

/** The kind of a user record's typed text, or null when it is not a turn. */
function userTextKind(text: string, compactSummary: boolean): { kind: TurnKind; text: string } | null {
  if (compactSummary) return { kind: 'summary', text };
  if (HARNESS_TEXT.test(text)) return null;
  const cmd = COMMAND_TEXT.exec(text);
  if (cmd) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1]?.trim();
    return { kind: 'command', text: `${cmd[1]!.trim()}${args ? ` ${args}` : ''}` };
  }
  if (INTERRUPT_TEXT.test(text)) return { kind: 'interrupt', text: text.trim() };
  if (!text.trim()) return null;
  return { kind: 'prompt', text };
}

/** Text of a tool result's content: a string, or the text blocks of a list. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b) => (b && typeof b === 'object' && (b as { type?: string }).type === 'text' ? String((b as { text?: unknown }).text ?? '') : '')).filter(Boolean).join('\n');
  return '';
}

/** A compact, readable form of a tool call's input: the command, the file, or the input as JSON cut to 2,000 characters. */
function callText(tool: string, input: Record<string, unknown>): string {
  if (typeof input.command === 'string') return input.command;
  const file = FILE_TOOLS[tool]?.map((k) => input[k]).find((v) => typeof v === 'string');
  if (typeof file === 'string' && tool === 'Read') return `${tool} ${file}`;
  const json = JSON.stringify(input);
  return json.length > 2000 ? `${json.slice(0, 2000)}…` : json;
}

/** The hashes of the file text before and after an Edit, Write or MultiEdit, from the result record. */
function editHashes(tool: string, input: Record<string, unknown>, result: Record<string, unknown> | null, file: string): TurnEdit {
  const edit: TurnEdit = { file };
  if (!result) return edit;
  const original = typeof result.originalFile === 'string' ? result.originalFile : null;
  if (original !== null) edit.before = sha256Hex(original);
  let after: string | null = null;
  if (tool === 'Write' && typeof input.content === 'string') after = input.content;
  else if (original !== null) {
    const edits = tool === 'MultiEdit' && Array.isArray(input.edits) ? (input.edits as Record<string, unknown>[]) : [input];
    after = original;
    for (const e of edits) {
      const from = typeof e.old_string === 'string' ? e.old_string : null;
      const to = typeof e.new_string === 'string' ? e.new_string : null;
      if (from === null || to === null) {
        after = null;
        break;
      }
      after = e.replace_all === true ? after.split(from).join(to) : after.replace(from, () => to);
    }
  }
  if (after !== null) edit.after = sha256Hex(after);
  return edit;
}

/**
 * Read a Claude Code transcript (`~/.claude/projects/<slug>/<session>.jsonl`) into normalized turns. Only `user` and
 * `assistant` records and `compact_boundary` system records become turns; known records outside that allowlist are
 * ignored, and unknown types, broken lines and records missing a field are counted as skipped.
 */
// @tg: implements:: [[openspec:tg-sessions#Normalized turns]]
// @tg: implements:: [[openspec:tg-sessions#Tolerant readers]] {confidence: partial}
export function readClaudeTranscript(text: string, ctx: ReadContext): ReadResult {
  const skipped: Record<string, number> = {};
  const turns: Turn[] = [];
  let recognized = 0;
  let meta: SessionMeta | null = null;
  const calls = new Map<string, { tool: string; input: Record<string, unknown>; files: string[]; turn: Turn }>();
  const push = (t: Omit<Turn, 'n' | 'text'> & { text: string }): Turn => {
    const turn: Turn = { n: turns.length + 1, ...t, text: localize(t.text, ctx) };
    if (turn.command !== undefined) turn.command = localize(turn.command, ctx);
    turns.push(turn);
    return turn;
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    ctx.tick?.();
    const line = lines[i]!;
    if (!line.trim()) continue;
    let r: Record<string, unknown>;
    try {
      r = JSON.parse(line) as Record<string, unknown>;
    } catch {
      tally(skipped, i === lines.length - 1 || (i === lines.length - 2 && !lines[lines.length - 1]) ? 'truncated' : 'invalid-json');
      continue;
    }
    if (!r || typeof r !== 'object') {
      tally(skipped, 'invalid-json');
      continue;
    }
    const type = typeof r.type === 'string' ? r.type : '';
    if (type === 'ai-title' && typeof r.aiTitle === 'string') {
      if (meta) meta.title = r.aiTitle;
      continue;
    }
    if (IGNORED_TYPES.has(type) || IGNORED_PREFIXES.some((p) => type.startsWith(p)) || type === 'ai-title') continue;
    if (type === 'system') {
      if (r.subtype !== 'compact_boundary') continue;
    } else if (type !== 'user' && type !== 'assistant') {
      tally(skipped, type || 'untyped');
      continue;
    }
    const at = typeof r.timestamp === 'string' ? r.timestamp : '';
    const id = typeof r.sessionId === 'string' ? r.sessionId : '';
    if (!at || !id) {
      tally(skipped, `${type}-missing-field`);
      continue;
    }
    recognized++;
    if (!meta) meta = { agent: 'claude', id, cwd: typeof r.cwd === 'string' ? r.cwd : null, started: at, ended: at };
    meta.ended = at;
    if (!meta.cwd && typeof r.cwd === 'string') meta.cwd = r.cwd;
    if (typeof r.gitBranch === 'string' && r.gitBranch) meta.branch = r.gitBranch;
    if (typeof r.version === 'string') meta.version = r.version;
    const cwd = typeof r.cwd === 'string' ? r.cwd : meta.cwd;
    const uuid = typeof r.uuid === 'string' ? r.uuid : undefined;
    const sidechain = r.isSidechain === true ? { sidechain: true } : {};
    if (type === 'system') {
      push({ role: 'assistant', kind: 'summary', text: 'conversation compacted', at, ...(uuid ? { uuid } : {}) });
      continue;
    }
    const message = (r.message && typeof r.message === 'object' ? r.message : null) as { content?: unknown; model?: unknown } | null;
    if (!message) {
      recognized--;
      tally(skipped, `${type}-missing-field`);
      continue;
    }
    if (type === 'assistant' && typeof message.model === 'string' && !message.model.startsWith('<')) meta.model = message.model;
    if (type === 'user') {
      if (r.isMeta === true) continue;
      const compact = r.isCompactSummary === true;
      const content = message.content;
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? (content as Record<string, unknown>[]) : [];
      const typed = blocks.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n');
      if (typed) {
        const k = userTextKind(typed, compact);
        if (k) push({ role: 'user', kind: k.kind, text: k.text, at, ...(uuid ? { uuid } : {}), ...sidechain });
      }
      for (const b of blocks) {
        if (b?.type !== 'tool_result') continue;
        const callId = typeof b.tool_use_id === 'string' ? b.tool_use_id : undefined;
        const call = callId ? calls.get(callId) : undefined;
        const body = resultText(b.content);
        const result = r.toolUseResult && typeof r.toolUseResult === 'object' && !Array.isArray(r.toolUseResult) ? (r.toolUseResult as Record<string, unknown>) : null;
        const turn = push({ role: 'tool', kind: 'tool_result', text: body, at, ...(uuid ? { uuid } : {}), ...sidechain, ...(callId ? { callId } : {}) });
        if (call) {
          turn.tool = call.tool;
          if (call.files.length) turn.files = call.files;
          if (CLAUDE_EDIT_TOOLS.has(call.tool) && call.files.length && b.is_error !== true) {
            call.turn.edit = [editHashes(call.tool, call.input, result, call.files[0]!)];
          }
        }
        if (b.is_error === true) turn.error = true;
        if (REJECTED_TEXT.test(body)) turn.rejected = true;
      }
      continue;
    }
    const content = Array.isArray(message.content) ? (message.content as Record<string, unknown>[]) : [];
    for (const b of content) {
      if (b?.type === 'text' && typeof b.text === 'string' && b.text.trim()) push({ role: 'assistant', kind: 'text', text: b.text, at, ...(uuid ? { uuid } : {}), ...sidechain });
      else if (b?.type === 'tool_use') {
        const tool = typeof b.name === 'string' ? b.name : 'unknown';
        const input = (b.input && typeof b.input === 'object' ? b.input : {}) as Record<string, unknown>;
        const files = (FILE_TOOLS[tool] ?? []).map((k) => input[k]).filter((v): v is string => typeof v === 'string').map((p) => projectPath(p, ctx, cwd)).filter((p): p is string => p !== null);
        const turn = push({ role: 'assistant', kind: 'tool_call', tool, text: callText(tool, input), at, ...(uuid ? { uuid } : {}), ...sidechain, ...(typeof b.id === 'string' ? { callId: b.id } : {}) });
        if (files.length) turn.files = files;
        if (typeof input.command === 'string' && bareTool(tool) === 'Bash') turn.command = localize(input.command, ctx);
        const rec = recordCall(tool, input);
        if (rec) turn.record = rec;
        if (typeof b.id === 'string') calls.set(b.id, { tool, input, files, turn });
      }
    }
  }
  return { meta, turns, skipped, recognized };
}
