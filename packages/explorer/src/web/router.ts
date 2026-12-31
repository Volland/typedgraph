import { useLayoutEffect, useState } from 'preact/hooks';
import { own, viewAt } from './site.js';


export interface Place {
  /** The view, such as `/docs`, wherever the site lies. */
  path: string;
  params: URLSearchParams;
}

const read = (): Place => ({ path: viewAt(location.pathname) ?? '/', params: new URLSearchParams(location.search) });
const listeners = new Set<() => void>();
/** Scroll position of the main pane by address, for the back button. */
const scrolled = new Map<string, number>();
let restore: number | null = null;

const mainPane = (): HTMLElement | null => document.querySelector('main');
const remember = (): void => void scrolled.set(shown, mainPane()?.scrollTop ?? 0);
let shown = location.href;

function changed(): void {
  shown = location.href;
  for (const l of listeners) l();
}

export function navigate(href: string): void {
  if (new URL(href, location.href).href === location.href) return;
  remember();
  restore = null;
  history.pushState(null, '', href);
  changed();
}

/** Where to scroll after going back; null after following a link. */
export function takeScroll(): number | null {
  const at = restore;
  restore = null;
  return at;
}

addEventListener('popstate', () => {
  remember();
  restore = scrolled.get(location.href) ?? 0;
  changed();
});

// Links are ordinary ones, so that they can be copied and opened in a tab; a plain click stays in the page.
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
  if (a.origin !== location.origin || !viewAt(a.pathname)) return;
  e.preventDefault();
  navigate(a.href);
});

export function usePlace(): Place {
  const [place, set] = useState(read);
  // Listens from the moment the page is drawn: a later effect would miss going back in between and keep the old address.
  useLayoutEffect(() => {
    const l = (): void => set(read());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return place;
}

/** The current address with some parameters changed; null removes one. */
export function withParams(place: Place, change: Record<string, string | null>): string {
  const params = new URLSearchParams(place.params);
  for (const [k, v] of Object.entries(change)) {
    params.delete(k);
    if (v !== null) params.set(k, v);
  }
  const q = params.toString().replace(/%2F/g, '/').replace(/%3A/g, ':');
  return own(q ? `${place.path}?${q}` : place.path);
}
