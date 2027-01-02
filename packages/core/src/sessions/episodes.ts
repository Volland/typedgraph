import { PROMPT_CHARS, startsEpisode, type Episode, type SessionMeta, type Turn } from './model.js';
import { CLAUDE_EDIT_TOOLS } from './claude.js';
import { bareTool } from './paths.js';

/** Tool names that edit files, across agents. */
const EDIT_TOOLS = new Set([...CLAUDE_EDIT_TOOLS, 'apply_patch']);

/** True when a tool call changes the files it names: an editing tool, or a call whose input holds a patch. */
export function isEditCall(t: Turn): boolean {
  if (t.kind !== 'tool_call' || !t.files?.length) return false;
  const tool = bareTool(t.tool ?? '');
  return EDIT_TOOLS.has(tool) || tool === 'exec' || /\*\*\* (?:Begin Patch|Update File|Add File)/.test(t.text);
}

const COMMIT = /\[[^\]\s]+(?: \([^)]*\))? ([0-9a-f]{7,40})\]/g;

/**
 * Cut a session's turns into episodes: each starts at a `prompt` turn of the main thread and runs to the turn before
 * the next one. Commands, interrupts, summaries, tool results, answers, subagent turns and prompts sent while the agent
 * was working never start one, so neither a compaction nor a message inside one prompt's work splits it. Turns before the first prompt belong to no episode.
 */
// @tg: implements:: [[openspec:tg-sessions#Episodes]]
export function toEpisodes(turns: readonly Turn[], meta: Pick<SessionMeta, 'branch'> | null = null): Episode[] {
  // Positions in `turns`, so each episode is a slice: filtering all turns per episode is quadratic in a long session.
  const starts = turns.flatMap((t, i) => (startsEpisode(t) ? [i] : []));
  const episodes: Episode[] = [];
  starts.forEach((start, i) => {
    const slice = turns.slice(start, starts[i + 1]);
    const opening = slice[0]!;
    const from = opening.n;
    const to = slice.at(-1)!.n;
    const files = new Set<string>();
    const commands: Episode['commands'] = [];
    const records: Episode['records'] = [];
    const first = new Map<string, string | undefined>();
    const final: Record<string, string> = {};
    const commits: string[] = [];
    const results = new Map(slice.filter((t) => t.kind === 'tool_result' && t.callId).map((t) => [t.callId!, t]));
    for (const t of slice) {
      if (t.kind === 'tool_call') {
        const result = t.callId ? results.get(t.callId) : undefined;
        const refused = result?.rejected === true || (result?.error === true && isEditCall(t));
        if (isEditCall(t) && !refused) for (const f of t.files!) files.add(f);
        for (const e of t.edit ?? []) {
          if (refused) continue;
          if (!first.has(e.file)) first.set(e.file, e.before);
          if (e.after) final[e.file] = e.after;
          else delete final[e.file];
        }
        if (t.command) {
          commands.push({ command: t.command, failed: result?.error === true });
          if (/\bgit\b[^\n]*\bcommit\b/.test(t.command) && result) {
            COMMIT.lastIndex = 0;
            for (let m = COMMIT.exec(result.text); m; m = COMMIT.exec(result.text)) commits.push(m[1]!);
          }
        }
        if (t.record) records.push(t.record);
      }
    }
    const restored = [...first].filter(([f, before]) => before !== undefined && final[f] === before).map(([f]) => f).sort();
    const episode: Episode = {
      n: i + 1,
      from,
      to,
      prompt: opening.text.length > PROMPT_CHARS ? `${opening.text.slice(0, PROMPT_CHARS - 1)}…` : opening.text,
      started: opening.at,
      files: [...files].sort(),
      commands,
      records,
      interrupted: slice.some((t) => t.kind === 'interrupt'),
      restored,
      final,
      commits: [...new Set(commits)],
      ...(meta?.branch ? { branch: meta.branch } : {}),
      ...(opening.private ? { private: true } : {}),
    };
    episodes.push(episode);
  });
  return episodes;
}

/** The episode a turn belongs to, or undefined for turns before the first prompt. */
export function episodeOf(episodes: readonly Episode[], turn: number): Episode | undefined {
  return episodes.find((e) => e.from <= turn && turn <= e.to);
}
