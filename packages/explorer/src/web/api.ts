import { useEffect, useState } from 'preact/hooks';
import type { Problem } from '../types.js';

/** The version of the files last heard of; 0 while the server cannot be reached. */
let stamp = 1;
const listeners = new Set<() => void>();

const events = new EventSource('/api/events');
const heard = (next: number): void => {
  if (next === stamp) return;
  stamp = next;
  for (const l of listeners) l();
};
events.onmessage = (e: MessageEvent<string>) => heard(Number(e.data));
events.onerror = () => heard(0);

export function useStamp(): number {
  const [s, set] = useState(stamp);
  useEffect(() => {
    const l = (): void => set(stamp);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return s;
}

export type Loaded<T> = { url: string; data: T } | { url: string; problem: Problem };

export async function get<T>(url: string): Promise<Loaded<T>> {
  try {
    const r = await fetch(url);
    const body = (await r.json()) as unknown;
    return r.ok ? { url, data: body as T } : { url, problem: body as Problem };
  } catch {
    return { url, problem: { error: 'The explorer does not answer. It may have been stopped.' } };
  }
}

/** The answer for `url`, read again after every change of the files; the old answer stays until the new one is here. */
export function useApi<T>(url: string | null): Loaded<T> | null {
  const s = useStamp();
  const [loaded, set] = useState<Loaded<T> | null>(null);
  useEffect(() => {
    if (!url || (s === 0 && loaded?.url === url)) return;
    let current = true;
    void get<T>(url).then((r) => current && set(r));
    return () => void (current = false);
  }, [url, s]);
  return loaded && loaded.url === url ? loaded : null;
}
