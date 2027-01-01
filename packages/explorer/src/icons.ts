import { escapeHtml } from './escape.js';
import type { SearchHit } from './types.js';

// @lat: [[explorer#Icons by type]]
// No Node here: the server puts icons into rendered text, and the browser into its lists.

/** The drawings in use, from Lucide 1.98.0 (src/lucide-license.txt); the plug is turned and filled. */
export const DRAWINGS = {
  split: '<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/><path d="m15 9 6-6"/>',
  lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  'clipboard-list': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  'test-tube': '<path d="M14.5 2v17.5c0 1.4-1.1 2.5-2.5 2.5s-2.5-1.1-2.5-2.5V2"/><path d="M8.5 2h7"/><path d="M14.5 16h-5"/>',
  'file-diff': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M9 10h6"/><path d="M12 13V7"/><path d="M9 17h6"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  plug: '<g transform="rotate(45 12 12)"><path d="M12 22v-5"/><path d="M15 8V2"/><path fill="currentColor" d="M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z"/><path d="M9 8V2"/></g>',
  shapes: '<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>',
  'file-text': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  'file-code': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 12.5 8 15l2 2.5"/><path d="m14 12.5 2 2.5-2 2.5"/>',
  'flask-conical': '<path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094"/><path d="M8.5 2h7"/>',
  'circle-dashed': '<path d="M10.1 2.182a10 10 0 0 1 3.8 0"/><path d="M13.9 21.818a10 10 0 0 1-3.8 0"/><path d="M17.609 3.721a10 10 0 0 1 2.69 2.7"/><path d="M2.182 13.9a10 10 0 0 1 0-3.8"/><path d="M20.279 17.609a10 10 0 0 1-2.7 2.69"/><path d="M21.818 10.1a10 10 0 0 1 0 3.8"/><path d="M3.721 6.391a10 10 0 0 1 2.7-2.69"/><path d="M6.391 20.279a10 10 0 0 1-2.69-2.7"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m16 9-5.5 5.5L8 12"/>',
  'circle-alert': '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  unplug: '<path d="m19 5 3-3"/><path d="m2 22 3-3"/><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z"/>',
  'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  package: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><polyline points="3.29 7 12 12 20.71 7"/><path d="m7.5 4.27 9 5.15"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  'circle-letter-f': '<path d="M9 16V8.5a.5.5 0 0 1 .5-.5H15"/><path d="M9 12h4"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-c': '<path d="M15 9.354a4 4 0 1 0 0 5.292"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-m': '<path d="M8 16.001v-7.5a.5.5 0 0 1 .9-.3l2.7 3.599a.5.5 0 0 0 .8 0l2.7-3.6a.5.5 0 0 1 .9.3v7.501"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-i': '<path d="M12 16V8"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-t': '<path d="M12 16V8"/><path d="M9 8h6"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-k': '<path d="M9 16V8"/><path d="m11 12 4 4"/><path d="m15 8-6 6"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-v': '<path d="m9 8 2.525 7.66a.5.5 0 0 0 .95 0L15 8"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-e': '<path d="M15 8H9.5a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5H15"/><path d="M9 12h4"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-s': '<path d="M14.5 8H11a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9"/><circle cx="12" cy="12" r="10"/>',
  'circle-letter-r': '<path d="m11 12 4 4"/><path d="M9 12h4a2 2 0 0 0 0-4H9.5a.5.5 0 0 0-.5.5V16"/><circle cx="12" cy="12" r="10"/>',
} as const;

export type IconName = keyof typeof DRAWINGS;
/** An icon and the word it stands for. */
export interface Meaning { icon: IconName; label: string }

const TYPES: Record<string, IconName> = {
  Decision: 'split', ADR: 'split', Concept: 'lightbulb', Requirement: 'clipboard-list', Scenario: 'test-tube', Constraint: 'lock', Change: 'file-diff', Capability: 'plug',
};
// @tg: implements:: [[openspec:explorer#Icons by kind]]
/** A type of the project's own ontology gets the general icon, so that it still reads as a type. */
export const typeIcon = (type: string): Meaning => ({ icon: Object.hasOwn(TYPES, type) ? TYPES[type]! : 'shapes', label: type });
/** A docs section by its first type; one without a type is plain text. */
export const sectionIcon = (types: string[]): Meaning => (types[0] ? typeIcon(types[0]) : { icon: 'file-text', label: 'Section' });

const SYMBOLS: Record<string, IconName> = {
  function: 'circle-letter-f', class: 'circle-letter-c', method: 'circle-letter-m', interface: 'circle-letter-i', type: 'circle-letter-t', const: 'circle-letter-k', constant: 'circle-letter-k',
  variable: 'circle-letter-v', enum: 'circle-letter-e', struct: 'circle-letter-s', trait: 'circle-letter-r', module: 'package',
};
const SYMBOL_WORDS: Record<string, string> = { const: 'Constant' };
/** A declaration by its kind; null stands for a place in a file that belongs to none. */
export const symbolIcon = (kind: string | null): Meaning =>
  kind === null ? { icon: 'file-code', label: 'File' } : { icon: Object.hasOwn(SYMBOLS, kind) ? SYMBOLS[kind]! : 'code', label: SYMBOL_WORDS[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1) };

const PROSE = /\.(md|adoc|txt)$/i;
export const fileIcon = (file: string): Meaning => ({ icon: PROSE.test(file) ? 'file-text' : 'file-code', label: 'File' });

/** An icon as HTML. It refers to the page's one copy of the drawing. Without a label it is decoration. */
export function iconHtml(icon: IconName, label = ''): string {
  const name = escapeHtml(label);
  return `<svg class="icon" ${label ? `role="img" aria-label="${name}"` : 'aria-hidden="true"'}>${label ? `<title>${name}</title>` : ''}<use href="#i-${icon}"/></svg>`;
}

/** Every drawing once, for the page to hold. */
export const SPRITE = `<svg class="drawings" aria-hidden="true">${Object.entries(DRAWINGS).map(([name, drawing]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${drawing}</symbol>`).join('')}</svg>`;

/** What the search found. */
export const hitIcon = (h: SearchHit): Meaning =>
  h.kind === 'section' ? sectionIcon(h.of ? [h.of] : []) : h.kind === 'symbol' ? symbolIcon(h.of) : h.kind === 'file' ? fileIcon(h.title) : typeIcon(h.kind === 'scenario' ? 'Scenario' : 'Requirement');
