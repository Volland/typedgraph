import { AGENT_IDS, turnNumber, type AgentId } from './model.js';

/** The scheme of a session anchor, `session:claude/5f1c2a9e#t42`. */
export const SESSION_SCHEME = 'session:';

/** The shortest id prefix an anchor may use. */
export const MIN_ID_PREFIX = 8;

/** A parsed anchor: a session, an episode, a turn or a turn range. */
export interface SessionAnchor {
  agent: AgentId;
  /** The id as written, possibly a prefix. */
  id: string;
  episode?: number;
  turns?: [number, number];
}

/** True for a link target in the session scheme. */
export function isSessionTarget(target: string): boolean {
  return target.startsWith(SESSION_SCHEME);
}

/** Parse `session:<agent>/<id>[#e<n>|#t<n>|#t<n>-t<m>]`, where a turn may be `42.01`; null when it is not a valid anchor. */
// @tg: implements:: [[openspec:tg-sessions#Session anchors]]
export function parseAnchor(anchor: string): SessionAnchor | null {
  const m = /^session:([a-z]+)\/([A-Za-z0-9_-]+)(?:#(?:e(\d+)|t(\d+(?:\.(?:\d\d)+)?)(?:-t?(\d+(?:\.(?:\d\d)+)?))?))?$/.exec(anchor.trim());
  if (!m || !(AGENT_IDS as readonly string[]).includes(m[1]!)) return null;
  const out: SessionAnchor = { agent: m[1] as AgentId, id: m[2]! };
  if (m[3]) out.episode = Number(m[3]);
  if (m[4]) {
    const from = Number(m[4]);
    const to = m[5] ? Number(m[5]) : from;
    if (to < from || from <= 0) return null;
    out.turns = [from, to];
  }
  return out;
}

/** An anchor as text, with the id shortened to `idLength` characters. */
export function formatAnchor(a: SessionAnchor, idLength = MIN_ID_PREFIX): string {
  const id = a.id.length > idLength ? a.id.slice(0, idLength) : a.id;
  const frag = a.episode !== undefined ? `#e${a.episode}` : a.turns ? (a.turns[0] === a.turns[1] ? `#t${turnNumber(a.turns[0])}` : `#t${turnNumber(a.turns[0])}-t${turnNumber(a.turns[1])}`) : '';
  return `${SESSION_SCHEME}${a.agent}/${id}${frag}`;
}

/** What resolving needs to know of a cached session. */
export interface AnchorSession {
  agent: AgentId;
  id: string;
  /** How many turns it has. */
  turns: number;
  /** The numbers of its turns that lie between two whole ones, in order; none when left out. */
  between?: readonly number[];
  episodes: readonly { n: number; from: number; to: number }[];
}

export type AnchorResolution<S extends AnchorSession> =
  | { kind: 'ok'; session: S; from: number; to: number; episode: number | null }
  | { kind: 'invalid'; message: string }
  | { kind: 'missing'; message: string }
  | { kind: 'ambiguous'; message: string; candidates: string[] }
  | { kind: 'range'; message: string; session: S };

/**
 * Resolve an anchor against cached sessions: the session by its full id or a unique prefix of at least eight
 * characters, then the turns it names (a whole session, an episode's range, a turn or a turn range).
 */
// @tg: implements:: [[openspec:tg-sessions#Session anchors]]
export function resolveAnchor<S extends AnchorSession>(anchor: string, sessions: readonly S[]): AnchorResolution<S> {
  const a = parseAnchor(anchor);
  if (!a) return { kind: 'invalid', message: `"${anchor}" is not a session anchor; write session:<agent>/<id>, with #e<n>, #t<n> or #t<n>-t<m>` };
  const mine = sessions.filter((s) => s.agent === a.agent);
  const exact = mine.find((s) => s.id === a.id);
  let session = exact;
  if (!session) {
    if (a.id.length < MIN_ID_PREFIX) return { kind: 'invalid', message: `session id "${a.id}" is shorter than ${MIN_ID_PREFIX} characters` };
    const matches = mine.filter((s) => s.id.startsWith(a.id));
    if (matches.length > 1) return { kind: 'ambiguous', message: `"${a.id}" matches ${matches.length} ${a.agent} sessions; use a longer id`, candidates: matches.map((s) => s.id).sort() };
    session = matches[0];
  }
  if (!session) return { kind: 'missing', message: `no cached ${a.agent} session ${a.id}` };
  const between = session.between ?? [];
  const whole = session.turns - between.length;
  if (a.episode !== undefined) {
    const e = session.episodes.find((x) => x.n === a.episode);
    if (!e) return { kind: 'range', message: `session ${session.id.slice(0, MIN_ID_PREFIX)} has ${session.episodes.length} episode${session.episodes.length === 1 ? '' : 's'}`, session };
    return { kind: 'ok', session, from: e.from, to: e.to, episode: e.n };
  }
  if (a.turns) {
    const missing = a.turns.find((n) => (Number.isInteger(n) ? n < 1 || n > whole : !between.includes(n)));
    if (missing !== undefined) {
      const has = `session ${session.id.slice(0, MIN_ID_PREFIX)} has ${whole} turn${whole === 1 ? '' : 's'}`;
      return { kind: 'range', message: Number.isInteger(missing) ? has : `${has} and none numbered ${turnNumber(missing)}`, session };
    }
    const e = session.episodes.find((x) => x.from <= a.turns![0] && a.turns![0] <= x.to);
    return { kind: 'ok', session, from: a.turns[0], to: a.turns[1], episode: e?.n ?? null };
  }
  return { kind: 'ok', session, from: Math.min(1, ...between), to: Math.max(whole, ...between), episode: null };
}

/** True when anchor `outer` names the same turns as `inner` or more: the same turn, a range holding it, its episode or its session. */
export function anchorCovers(outer: AnchorResolution<AnchorSession>, inner: { session: string; agent: AgentId; turn: number }): boolean {
  return outer.kind === 'ok' && outer.session.agent === inner.agent && outer.session.id === inner.session && outer.from <= inner.turn && inner.turn <= outer.to;
}
