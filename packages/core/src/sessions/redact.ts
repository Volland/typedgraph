import { startsEpisode, tally, type Turn } from './model.js';

/** One built-in secret pattern: its kind, and the expression whose match (or `secret` group) is replaced. */
interface Pattern {
  kind: string;
  re: RegExp;
}

/**
 * Built-in secret patterns, most specific first so an Anthropic key is not reported as an OpenAI one. A pattern
 * with a `secret` group replaces only that group, so `password=` keeps its key and a URL keeps its host.
 */
export const SECRET_PATTERNS: readonly Pattern[] = [
  { kind: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { kind: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g },
  { kind: 'gitlab-token', re: /\bglpat-[A-Za-z0-9_-]{20,}\b/g },
  { kind: 'slack-token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g },
  { kind: 'stripe-key', re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { kind: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'openai-key', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/(?<secret>[^\s/:@'"]+:[^\s/@'"]+)@/gi },
  // Assignments: an environment-style `API_KEY=value`, a quoted literal (`password = "..."`) or a query parameter.
  // An expression (`token = getToken()`) is code, not a secret, and stays.
  { kind: 'assignment', re: /\b[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY)=(?<secret>(?!\$)[^\s"'`;,)]{4,})/g },
  { kind: 'assignment', re: /\b(?:[A-Za-z0-9_]*[_-])?(?:password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*(?<q>["'])(?<secret>[^"'\s]{4,})\k<q>/gi },
  { kind: 'assignment', re: /[?&](?:password|secret|token|api[_-]?key|access_token)=(?<secret>[^&\s#"']{4,})/gi },
];

/** File names whose content is never cached: a read of one is dropped whole. */
export const DROP_FILES: readonly string[] = ['.env*', '*.pem', '*.key', 'id_rsa*', 'id_ed25519*'];

/** A glob over a file's base name (`*` any run, `?` one character) as a regular expression. */
function globRe(glob: string): RegExp {
  return new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
}

/** True when a path's base name matches one of the drop globs. */
export function isDroppedFile(path: string, extra: readonly string[] = []): boolean {
  const base = path.slice(path.replace(/\\/g, '/').lastIndexOf('/') + 1);
  return [...DROP_FILES, ...extra].some((g) => globRe(g).test(base) || (g.includes('/') && globRe(g).test(path)));
}

/** What redaction is told by the project: extra patterns from `sessions.redact`, extra files from `sessions.dropFiles`. */
export interface RedactOptions {
  patterns?: readonly string[];
  dropFiles?: readonly string[];
  /** Called before each turn; a caller that runs out of time throws from it to stop. */
  tick?: () => void;
}

/**
 * Text with every built-in and project secret replaced by `[redacted:<kind>]`, and the count per kind. Only matches
 * change: commit hashes, UUIDs, paths and code that match no pattern stay verbatim.
 */
export function redactText(text: string, options: RedactOptions = {}, counts: Record<string, number> = {}): string {
  let out = text;
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    out = out.replace(p.re, (...m) => {
      tally(counts, p.kind);
      const groups = m[m.length - 1] as Record<string, string> | undefined;
      const whole = m[0];
      if (groups && typeof groups === 'object' && groups.secret) return whole.replace(groups.secret, `[redacted:${p.kind}]`);
      return `[redacted:${p.kind}]`;
    });
  }
  for (const src of options.patterns ?? []) {
    let re: RegExp;
    try {
      re = new RegExp(src, 'g');
    } catch {
      continue;
    }
    out = out.replace(re, (m) => (m ? (tally(counts, 'project'), '[redacted:project]') : m));
  }
  return out;
}

/** The markers a person types to keep a conversation out of tg. */
export const PRIVATE_MARKER = 'tg:private';
export const NO_INDEX_MARKER = 'tg:no-index';

/**
 * True when a person's prompt or answer holds a marker. An answer's text repeats the agent's question, so a marker in
 * the question counts too: when in doubt, the conversation stays out.
 */
const marked = (t: Turn, marker: string): boolean => (t.kind === 'prompt' || t.kind === 'answer') && t.text.includes(marker);

/** True when a person asked for the whole session to stay out of the cache. */
export function excludedByPerson(turns: readonly Turn[]): boolean {
  return turns.some((t) => marked(t, NO_INDEX_MARKER));
}

/**
 * Turns as the cache may hold them: secrets replaced, reads of secret files dropped whole (`[dropped:<path>]`), and
 * every turn of an episode in which the person says `tg:private`, at its start or later, reduced to `[private]` with its tools and files kept.
 * Nothing redacted is returned or logged; only the counts per kind are.
 */
// @tg: implements:: [[openspec:tg-sessions#Redaction before caching]]
export function redactTurns(turns: readonly Turn[], options: RedactOptions = {}): { turns: Turn[]; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  const calls = new Map(turns.filter((t) => t.kind === 'tool_call' && t.callId).map((t) => [t.callId!, t]));
  // The stretch each turn lies in: 0 before the first episode, then one per episode.
  let stretch = 0;
  const stretches = turns.map((t) => (startsEpisode(t) ? ++stretch : stretch));
  const isPrivate = new Set(stretches.filter((_, i) => !turns[i]!.sidechain && marked(turns[i]!, PRIVATE_MARKER)));
  const out = turns.map((t, i): Turn => {
    options.tick?.();
    if (isPrivate.has(stretches[i]!)) {
      const { command: _c, record: _r, ...rest } = t;
      return { ...rest, text: '[private]', private: true };
    }
    const turn: Turn = { ...t };
    if (t.kind === 'tool_result') {
      const call = t.callId ? calls.get(t.callId) : undefined;
      const secretFile = [...(call?.files ?? []), ...(t.files ?? [])].find((f) => isDroppedFile(f, options.dropFiles));
      const secretCommand = call?.command ? /(?:^|[\s'"/])(\.env[\w.-]*|[\w.-]+\.(?:pem|key)|id_(?:rsa|ed25519)[\w.-]*)(?=$|[\s'"])/.exec(call.command)?.[1] : undefined;
      const dropped = secretFile ?? secretCommand;
      if (dropped) {
        tally(counts, 'dropped-file');
        turn.text = `[dropped:${dropped}]`;
        return turn;
      }
    }
    turn.text = redactText(t.text, options, counts);
    if (t.command !== undefined) turn.command = redactText(t.command, options, counts);
    if (t.record) {
      const r = { ...t.record };
      for (const k of ['title', 'type', 'section', 'edgeType', 'target'] as const) if (r[k] !== undefined) r[k] = redactText(r[k]!, options, counts);
      turn.record = r;
    }
    return turn;
  });
  return { turns: out, counts };
}
