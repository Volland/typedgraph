// The widths the reader gave the side panes, kept in the browser for the next page and visit. None means the default of app.css.
export type Side = 'list' | 'side';
/** The narrowest each side pane and the middle get; app.css holds the same numbers for a small window. */
export const LEAST = { list: 200, side: 320, middle: 360 };

const KEY = 'tg-explorer:widths';

function stored(): Partial<Record<Side, number>> {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries((['list', 'side'] as const).flatMap((s) => (Number.isFinite(all?.[s]) ? [[s, all![s]]] : [])));
  } catch {
    return {}; // no storage, or not ours
  }
}

export const widths = $state(stored());

/** `null` goes back to the default. */
export function setWidth(side: Side, px: number | null): void {
  if (px === null) delete widths[side];
  else widths[side] = Math.round(px);
}

export function keepWidths(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(widths));
  } catch {
    // The widths then last until the page is left.
  }
}
