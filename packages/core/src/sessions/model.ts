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
 * agent wrote, assistant `text`, a `tool_call`, a `tool_result`, or an `answer`: a tool result that holds what the
 * person replied to the agent's question.
 */
export type TurnKind = 'prompt' | 'command' | 'interrupt' | 'summary' | 'text' | 'tool_call' | 'tool_result' | 'answer';

/** True for a turn that closes a tool call: its result, or the person's answer to it. */
export const closesCall = (t: Turn): boolean => t.kind === 'tool_result' || t.kind === 'answer';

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

/**
 * The number of the `k`-th turn added after turn `n`: 42.01, 42.02, and so on. Turns a reader learned to read later are
 * numbered this way, so the turns around them keep the numbers that anchors already name. The digits come in pairs,
 * with 42.9901 after 42.99, so the order holds however many there are.
 */
// @tg: implements:: [[openspec:tg-sessions#Session anchors]] {confidence: partial}
export const numberBetween = (n: number, k: number): number => Number(`${n}.${'99'.repeat(Math.floor((k - 1) / 99))}${String(((k - 1) % 99) + 1).padStart(2, '0')}`);

/** A turn number as anchors write it: `42`, or `42.10`, which as a plain number would print as 42.1. */
export function turnNumber(n: number): string {
  const [whole, part] = String(n).split('.');
  return part === undefined ? whole! : `${whole}.${part.length % 2 ? `${part}0` : part}`;
}

/** One turn of a session, numbered from 1; a `queued` one lies between two whole numbers. */
// @tg: implements:: [[openspec:tg-sessions#Normalized turns]]
export interface Turn {
  n: number;
  role: TurnRole;
  kind: TurnKind;
  /** Sent while the agent was working: it belongs to the episode under way and never starts one. */
  queued?: boolean;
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

/** True for a turn that starts an episode: a prompt of the main thread, sent while the agent was idle. */
export const startsEpisode = (t: Turn): boolean => t.kind === 'prompt' && !t.sidechain && !t.queued;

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
