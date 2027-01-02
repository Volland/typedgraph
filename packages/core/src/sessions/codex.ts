import { tally, type ReadResult, type SessionMeta, type Turn } from './model.js';
import { exitCodeOf, localize, nestedCommands, patchFiles, projectPath, recordCall, type ReadContext } from './paths.js';

/** Codex record types read or deliberately ignored; any other type is counted as skipped. */
const KNOWN_TYPES = new Set(['session_meta', 'turn_context', 'response_item', 'event_msg', 'compacted', 'token_usage_record', 'world_state']);
/** `response_item` payloads that carry no conversation: reasoning, tool lists, searches. */
const IGNORED_ITEMS = new Set(['reasoning', 'additional_tools', 'web_search_call', 'image_generation_call', 'ghost_snapshot', 'other']);
/** Text Codex injects as a user message: instructions and environment, never typed by the person. */
const INJECTED_TEXT = /^\s*(?:# AGENTS\.md instructions|<(?:environment_context|user_instructions|permissions|INSTRUCTIONS|user_shell_command|collaboration_mode|skill)\b)/;
const ABORTED_TEXT = /^\s*<turn_aborted>/;

/** Text of a message's content: its `input_text` and `output_text` parts. */
function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => (c && typeof c === 'object' && typeof (c as { text?: unknown }).text === 'string' ? (c as { text: string }).text : '')).filter(Boolean).join('\n');
}

/** The command a shell call runs, from its JSON arguments: `cmd`, or `command` as a string or a list. */
function shellCommand(args: Record<string, unknown>): string | undefined {
  if (typeof args.cmd === 'string') return args.cmd;
  if (typeof args.command === 'string') return args.command;
  if (Array.isArray(args.command)) {
    const parts = args.command.filter((p): p is string => typeof p === 'string');
    // `["bash", "-lc", "npm test"]` runs its last part.
    return parts.length >= 3 && /^(?:ba|z)?sh$/.test(parts[0]!.split('/').pop()!) && parts[1]!.startsWith('-') ? parts.slice(2).join(' ') : parts.join(' ');
  }
  return undefined;
}

/**
 * Read a Codex rollout (`$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`) into normalized turns: user and assistant
 * messages, function and custom tool calls with their outputs, and compaction. `session_meta` and `turn_context` fill
 * in the session; reasoning, base instructions and token counts are never read into a turn.
 */
// @tg: implements:: [[openspec:tg-sessions#Normalized turns]]
// @tg: implements:: [[openspec:tg-sessions#Tolerant readers]] {confidence: partial}
export function readCodexRollout(text: string, ctx: ReadContext): ReadResult {
  const skipped: Record<string, number> = {};
  const turns: Turn[] = [];
  let recognized = 0;
  let meta: SessionMeta | null = null;
  const calls = new Map<string, Turn>();
  const push = (t: Omit<Turn, 'n'>): Turn => {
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
    const type = typeof r?.type === 'string' ? r.type : '';
    if (!KNOWN_TYPES.has(type)) {
      tally(skipped, type || 'untyped');
      continue;
    }
    const p = (r.payload && typeof r.payload === 'object' ? r.payload : {}) as Record<string, unknown>;
    const at = typeof r.timestamp === 'string' ? r.timestamp : typeof p.timestamp === 'string' ? p.timestamp : '';
    if (type === 'session_meta') {
      if (typeof p.id !== 'string') {
        tally(skipped, 'session_meta-missing-field');
        continue;
      }
      recognized++;
      const prev: SessionMeta | null = meta as SessionMeta | null;
      const git = (p.git && typeof p.git === 'object' ? p.git : {}) as Record<string, unknown>;
      meta = {
        agent: 'codex',
        id: p.id,
        cwd: typeof p.cwd === 'string' ? p.cwd : null,
        started: (typeof p.timestamp === 'string' && p.timestamp) || at || prev?.started || '',
        ended: at || prev?.ended || '',
        ...(typeof p.cli_version === 'string' ? { version: p.cli_version } : {}),
        ...(typeof git.branch === 'string' ? { branch: git.branch } : {}),
        ...(typeof git.commit_hash === 'string' ? { commit: git.commit_hash } : {}),
      };
      continue;
    }
    if (type === 'turn_context') {
      if (meta && typeof p.model === 'string') meta.model = p.model;
      continue;
    }
    if (type === 'token_usage_record' || type === 'world_state' || type === 'event_msg') continue;
    if (!meta || !at) {
      tally(skipped, `${type}-missing-field`);
      continue;
    }
    meta.ended = at;
    const cwd = meta.cwd;
    if (type === 'compacted') {
      recognized++;
      push({ role: 'assistant', kind: 'summary', text: typeof p.message === 'string' ? p.message : 'conversation compacted', at });
      continue;
    }
    const item = typeof p.type === 'string' ? p.type : '';
    if (IGNORED_ITEMS.has(item)) continue;
    const id = typeof p.id === 'string' ? { uuid: p.id } : {};
    if (item === 'message') {
      recognized++;
      const body = contentText(p.content);
      if (p.role === 'user') {
        if (!body.trim() || INJECTED_TEXT.test(body)) continue;
        push({ role: 'user', kind: ABORTED_TEXT.test(body) ? 'interrupt' : 'prompt', text: body, at, ...id });
      } else if (p.role === 'assistant' && body.trim()) push({ role: 'assistant', kind: 'text', text: body, at, ...id });
      continue;
    }
    if (item === 'function_call' || item === 'custom_tool_call' || item === 'local_shell_call') {
      recognized++;
      const tool = typeof p.name === 'string' ? p.name : item === 'local_shell_call' ? 'shell' : 'unknown';
      const raw = typeof p.arguments === 'string' ? p.arguments : typeof p.input === 'string' ? p.input : JSON.stringify(p.action ?? {});
      let args: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
      } catch {
        // A custom tool's input is free text, such as a patch or a script.
      }
      if (item === 'local_shell_call' && p.action && typeof p.action === 'object') args = p.action as Record<string, unknown>;
      const files = [...new Set(patchFiles(raw).map((f) => projectPath(f, ctx, cwd)).filter((f): f is string => f !== null))].sort();
      const commands = shellCommand(args) !== undefined ? [shellCommand(args)!] : nestedCommands(raw);
      const callId = typeof p.call_id === 'string' ? p.call_id : undefined;
      const turn = push({ role: 'assistant', kind: 'tool_call', tool, text: raw.length > 2000 ? `${raw.slice(0, 2000)}…` : raw, at, ...id, ...(callId ? { callId } : {}) });
      if (files.length) turn.files = files;
      if (commands.length) turn.command = commands.join('\n');
      const rec = recordCall(tool, args);
      if (rec) turn.record = rec;
      if (callId) calls.set(callId, turn);
      continue;
    }
    if (item === 'function_call_output' || item === 'custom_tool_call_output' || item === 'local_shell_call_output') {
      recognized++;
      const out = p.output;
      let body = typeof out === 'string' ? out : contentText(out);
      // Function outputs are often JSON with the text under `output`.
      if (typeof out === 'string' && out.startsWith('{')) {
        try {
          const o = JSON.parse(out) as Record<string, unknown>;
          if (typeof o.output === 'string') body = `${o.output}${o.metadata && typeof o.metadata === 'object' && typeof (o.metadata as Record<string, unknown>).exit_code === 'number' ? `\nExit code: ${(o.metadata as Record<string, unknown>).exit_code}` : ''}`;
        } catch {
          // Plain text.
        }
      }
      const callId = typeof p.call_id === 'string' ? p.call_id : undefined;
      const call = callId ? calls.get(callId) : undefined;
      const turn = push({ role: 'tool', kind: 'tool_result', text: body, at, ...id, ...(callId ? { callId } : {}) });
      if (call) {
        turn.tool = call.tool;
        if (call.files) turn.files = call.files;
      }
      const exit = exitCodeOf(body);
      if (exit !== undefined) {
        turn.exit = exit;
        if (exit !== 0) turn.error = true;
      }
      if (/\brejected by user\b|user (?:declined|denied)/i.test(body)) turn.rejected = true;
      continue;
    }
    tally(skipped, `response_item:${item || 'untyped'}`);
  }
  return { meta, turns, skipped, recognized };
}
