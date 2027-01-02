const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** As highlight.js writes `'`, too. */
const WRITTEN: Record<string, string> = { ...Object.fromEntries(Object.entries(ENTITIES).map(([c, e]) => [e, c])), '&#x27;': "'" };
export const unescapeHtml = (s: string): string => s.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (e) => WRITTEN[e]!);
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ENTITIES[c]!);
