import { untrack } from 'svelte';
import { builtAnswers } from '../built.js';
import type { Problem } from '../types.js';
import { built } from './site.js';

/** The version of the files last heard of; 0 while the server cannot be reached. */
let stamp = $state(1);
export const heardStamp = (): number => stamp;
/** When this page was opened, and when it last heard of changed files. */
export const openedAt = Date.now();
let changed = $state<number | null>(null);
export const changedAt = (): number | null => changed;
let heard: number | null = null;
/** The server reads changed files, until it tells the next version. */
let reading = $state(false);
/** Answers asked for again after a change. */
let again = $state(0);
export const updating = (): boolean => stamp > 0 && (reading || again > 0);

// A static build does not change while it is read.
if (!built) {
  const events = new EventSource('/api/events');
  events.onmessage = (e: MessageEvent<string>) => {
    stamp = Number(e.data);
    if (heard !== null && heard !== stamp) changed = Date.now();
    heard = stamp;
    reading = false;
  };
  events.addEventListener('reading', () => (reading = true));
  events.onerror = () => {
    stamp = 0;
    reading = false;
  };
}

const fromFiles = built && builtAnswers(async (path) => {
  const r = await fetch(`${built!.root}data/${encodeURI(path)}?v=${built!.version}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(r.statusText);
  return (await r.json()) as unknown;
});

export type Loaded<T> = { url: string; data: T } | { url: string; problem: Problem };

export async function get<T>(url: string): Promise<Loaded<T>> {
  try {
    if (fromFiles) {
      const a = await fromFiles(url);
      return 'ok' in a ? { url, data: a.ok as T } : { url, problem: a.missing };
    }
    const r = await fetch(url);
    const body = (await r.json()) as unknown;
    return r.ok ? { url, data: body as T } : { url, problem: body as Problem };
  } catch {
    return { url, problem: { error: built ? 'This part of the site cannot be loaded.' : 'The explorer does not answer. It may have been stopped.' } };
  }
}

/** Ask the server to open a file in its editor; gives what went wrong, or null. */
export async function openInEditor(file: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/edit?file=${encodeURIComponent(file)}`, { method: 'POST' });
    return r.ok ? null : r.headers.get('content-type')?.startsWith('application/json') ? ((await r.json()) as Problem).error : 'The explorer no longer opens files.';
  } catch {
    return 'The explorer does not answer. It may have been stopped.';
  }
}

/**
 * The answer for the address `url` gives, read again after every change of the files; the old answer stays until the
 * new one is here. Called while a component is set up.
 */
export function answerOf<T>(url: () => string | null): { readonly current: Loaded<T> | null } {
  const asked = $derived(url());
  let loaded = $state.raw<Loaded<T> | null>(null);
  $effect(() => {
    const from = asked;
    if (!from || (stamp === 0 && untrack(() => loaded)?.url === from)) return;
    let wanted = true;
    const known = untrack(() => loaded)?.url === from;
    if (known) untrack(() => again++);
    void get<T>(from).then((r) => {
      if (wanted) loaded = r;
      if (known) again--;
    });
    return () => void (wanted = false);
  });
  return { get current() { return loaded?.url === asked ? loaded : null; } };
}
