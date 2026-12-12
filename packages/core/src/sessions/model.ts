/**
 * The normalized model of an agent session, shared by every transcript reader (Claude Code, Codex): a session is an
 * ordered list of turns, cut into episodes at the prompts a person typed. Readers keep only the records that carry
 * the conversation; everything here is plain data, so it runs in every host and is written to the local cache as is.
 */

/** The agents whose transcripts tg reads. */
export type AgentId = 'claude' | 'codex';
export const AGENT_IDS: readonly AgentId[] = ['claude', 'codex'];

export type TurnRole = 'user' | 'assistant' | 'tool';

/**
 * What a turn is: a `prompt` the person typed, a slash `command`, an `interrupt` marker, a compaction `summary` the
 * agent wrote, assistant `text`, a `tool_call` or a `tool_result`.
 */
export type TurnKind = 'prompt' | 'command' | 'interrupt' | 'summary' | 'text' | 'tool_call' | 'tool_result';

/** One file edit a turn made: the file and the SHA-256 of its text before and after, when the record holds them. */
export interface TurnEdit {
  file: string;
  before?: string;
  after?: string;
}

/** A `tg_record` or `tg_link` call an agent made, with whether it was applied. */
export interface TurnRecordCall {
  tool: 'tg_record' | 'tg_link';
  apply: boolean;
  type?: string;
  title?: string;
  section?: string;
  edgeType?: string;
  target?: string;
}

/** One turn of a session, numbered from 1. */
// @tg: implements:: [[openspec:tg-sessions#Normalized turns]]
export interface Turn {
  n: number;
  role: TurnRole;
  kind: TurnKind;
  /** A subagent's turn. */
  sidechain?: boolean;
  /** Tool name, for tool calls and results. */
  tool?: string;
  /** The id that ties a tool result to its call. */
  callId?: string;
  /** Project-relative paths named by a file-editing or file-reading tool input. */
  files?: string[];
  /** Hashes of the edits the call made, from the result record. */
  edit?: TurnEdit[];
  /** A shell command, for shell tool calls. */
  command?: string;
  /** True when a tool result reports failure. */
  error?: boolean;
  /** The exit code, when a result reports one. */
  exit?: number;
  /** True when the person refused the tool call this result answers. */
  rejected?: boolean;
  /** `tg_record` and `tg_link` calls. */
  record?: TurnRecordCall;
  /** The redacted text, with the project root as `.` and the home folder as `~`. */
  text: string;
  /** ISO timestamp. */
  at: string;
  /** The source record's id. */
  uuid?: string;
  /** True when the person marked the episode `tg:private`: the text is `[private]`. */
  private?: boolean;
}

/** What a session is, apart from its turns. */
export interface SessionMeta {
  agent: AgentId;
  id: string;
  cwd: string | null;
  started: string;
  ended: string;
  title?: string;
  model?: string;
  branch?: string;
  commit?: string;
  version?: string;
}

/** One user prompt and the work after it. */
// @tg: implements:: [[openspec:tg-sessions#Episodes]]
export interface Episode {
  n: number;
  /** First and last turn number. */
  from: number;
  to: number;
  /** The opening prompt, cut to 280 characters. */
  prompt: string;
  started: string;
  /** Files edited, sorted. */
  files: string[];
  commands: { command: string; failed: boolean }[];
  records: TurnRecordCall[];
  interrupted: boolean;
  /** Files whose final text hash equals the hash before the episode's first edit of them. */
  restored: string[];
  /** Each edited file's last known text hash at the end of the episode. */
  final: Record<string, string>;
  branch?: string;
  commits: string[];
  private?: boolean;
}

/** What a reader returns for one transcript. */
export interface ReadResult {
  meta: SessionMeta | null;
  turns: Turn[];
  /** Records skipped, by kind: unknown types, broken lines, records missing a needed field. */
  skipped: Record<string, number>;
  /** Allowlisted records read. */
  recognized: number;
}

/** A session as the cache stores it: its meta, turns and episodes, and what reading it skipped and redacted. */
export interface CachedSession extends SessionMeta {
  turns: Turn[];
  episodes: Episode[];
  skipped: Record<string, number>;
  redacted: Record<string, number>;
}

/** The longest opening prompt an episode keeps. */
export const PROMPT_CHARS = 280;

/** Count one more of `kind` in a tally. */
export function tally(counts: Record<string, number>, kind: string, by = 1): void {
  counts[kind] = (counts[kind] ?? 0) + by;
}
