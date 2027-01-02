import { flattenSections, parseMarkdown, type ParsedMarkdown, type Section, type WikiRef } from './markdown.js';
import { flattenElements, type ElementOccurrence } from '../elements/scan.js';
import { adocSections } from './adoc.js';
import { noteMarkdown } from '../mdx.js';
import { noteFormat } from '../notes.js';
import { splitFrontmatter } from '../schema/frontmatter.js';
import { extOf, isSourceTarget, splitTarget, toPosix } from './links.js';

/** One markdown file of the lattice: project-relative posix path (with `.md`) and text. */
export interface LatFile {
  path: string;
  text: string;
}

export type LinkResult =
  | { kind: 'section'; id: string; section: Section }
  | { kind: 'element'; id: string; file: string; element: ElementOccurrence }
  | { kind: 'code'; file: string; symbol: string | null }
  | { kind: 'ambiguous'; candidates: string[]; suggested: string | null }
  | { kind: 'missing'; reason: 'no-section' | 'no-element' | 'unsupported-extension'; ext?: string; suggestion: string | null };

/** An element with an `id` attribute in a lattice file, addressable as `file#^id`. */
export interface AddressedElement {
  /** `lat.md/dir/file#^id`. */
  id: string;
  /** Project-relative path without `.md`. */
  file: string;
  /** Project-relative path with `.md`. */
  filePath: string;
  element: ElementOccurrence;
}

/** Separator between a document and an element id in a link: `decisions#^redis`. */
export const ELEMENT_MARK = '#^';

export interface FindMatch {
  section: Section;
  reason: string;
}

/**
 * The edit distance of two strings. With `max`, the work stops as soon as the distance is known to be larger, and the
 * answer is then some number above `max`.
 */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return Math.abs(a.length - b.length);
  const row = new Uint32Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) row[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const ca = a.charCodeAt(i - 1);
    let diagonal = row[0]!;
    let left = i;
    let lowest = i;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      left = ca === b.charCodeAt(j - 1) ? diagonal : 1 + Math.min(diagonal, above, left);
      diagonal = above;
      row[j] = left;
      if (left < lowest) lowest = left;
    }
    // Every later row is at least the lowest value of this one.
    if (lowest > max) return lowest;
  }
  return row[b.length]!;
}

/** Trailing segments of a section id: `a#b#c` gives `b#c` and `c`. */
function tailSegments(id: string): string[] {
  const parts = id.split('#');
  const tails: string[] = [];
  for (let i = 1; i < parts.length; i++) tails.push(parts.slice(i).join('#'));
  return tails;
}

/** Normalize separators in the file part only; headings may legitimately hold backslashes. */
function normalizeRefFilePath(target: string): string {
  const i = target.indexOf('#');
  return i === -1 ? toPosix(target) : toPosix(target.slice(0, i)) + target.slice(i);
}

function isRootId(s: Section): boolean {
  return !s.id.includes('#', s.file.length + 1);
}

/** Index every trailing path suffix of a file, without the first folder: `lat.md/guides/setup` as `guides/setup` and `setup`. */
function addSuffixes(index: Map<string, Set<string>>, file: string): void {
  const parts = file.split('/');
  for (let i = 1; i < parts.length; i++) {
    const suffix = parts.slice(i).join('/').toLowerCase();
    if (!index.has(suffix)) index.set(suffix, new Set());
    index.get(suffix)!.add(file);
  }
}

/** The sections of a Markdown note, with lat.md ids; a note without headings is one section named after its file. */
function markdownNoteSections(path: string, source: string): Section[] {
  const text = noteMarkdown(path, source);
  const flat = flattenSections(parseMarkdown(path, text).roots);
  if (flat.length) return flat;
  const file = path.replace(/\.md$/i, '');
  const heading = file.slice(file.lastIndexOf('/') + 1);
  const body = splitFrontmatter(text).body.trim();
  return [{ id: `${file}#${heading}`, heading, depth: 1, file, filePath: path, children: [], startLine: 1, endLine: text.split(/\r?\n/).length, firstParagraph: body.split(/\n\s*\n/)[0]!.trim() }];
}

const MAX_DISTANCE_RATIO = 0.4;

/**
 * The parsed lattice: every section of every file, with lat.md-compatible
 * id lookup (full and short ids, case-insensitive), link resolution and
 * fuzzy locate.
 */
// @tg: implements:: [[cli#Compatibility contract]] {since: "2026-10-04"}
// @lat: [[cli#Compatibility contract]]
export class LatIndex {
  readonly files = new Map<string, ParsedMarkdown>();
  private flatCache: Section[] = [];
  /** Sections of notes outside the lattice: found by locate, section and search, never checked as lat.md. */
  private noteSections: Section[] = [];
  private allCache: Section[] = [];
  private ids = new Set<string>();
  private byId = new Map<string, Section>();
  private fileIdx = new Map<string, string[]>();
  /** Lower-cased file to the lower-cased headings of its root sections, in document order. */
  private rootHeadingIdx = new Map<string, string[]>();
  private elementIdx = new Map<string, AddressedElement>();
  private elementDups: AddressedElement[] = [];

  constructor(files: LatFile[] = []) {
    for (const f of files) this.files.set(toPosix(f.path), parseMarkdown(f.path, f.text));
    this.reindex();
  }

  /** Add or replace one file and rebuild lookups (cheap at docs scale; parsing is per file). */
  update(path: string, text: string | null): void {
    const key = toPosix(path);
    if (text === null) this.files.delete(key);
    else this.files.set(key, parseMarkdown(key, text));
    this.reindex();
  }

  /** Add notes (project-relative `.md`, `.mdx` or `.adoc` paths and text), replacing earlier ones; the lattice and its checks are unchanged. */
  // @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
  setNotes(files: LatFile[]): void {
    this.noteSections = files.flatMap((f) => (noteFormat(f.path) === 'adoc' ? adocSections(toPosix(f.path), f.text).flat : markdownNoteSections(toPosix(f.path), f.text)));
    this.reindex();
  }

  /** Every section a lookup can reach: the lattice's, then those of added notes. */
  searchSections(): Section[] {
    return this.allCache;
  }

  private reindex(): void {
    this.flatCache = [...this.files.values()].flatMap((p) => flattenSections(p.roots));
    this.allCache = [...this.flatCache, ...this.noteSections];
    this.ids = new Set(this.allCache.map((s) => s.id.toLowerCase()));
    this.byId = new Map();
    for (const s of this.allCache) if (!this.byId.has(s.id.toLowerCase())) this.byId.set(s.id.toLowerCase(), s);
    this.rootHeadingIdx = new Map();
    for (const s of this.allCache) {
      if (!isRootId(s)) continue;
      const file = s.file.toLowerCase();
      const heading = s.id.slice(file.length + 1).toLowerCase();
      const headings = this.rootHeadingIdx.get(file);
      if (headings) headings.push(heading);
      else this.rootHeadingIdx.set(file, [heading]);
    }
    // Index every trailing path suffix, so `lat.md/guides/setup` is also `guides/setup` and `setup`.
    // A name the lattice uses stays the lattice's, so adding notes never makes a docs link ambiguous.
    const index = new Map<string, Set<string>>();
    for (const s of this.flatCache) addSuffixes(index, s.file);
    const inLattice = new Set(index.keys());
    const addBare = (name: string, file: string) => {
      const bare = name.replace(/\.(?:adoc|mdx)$/i, '');
      if (inLattice.has(bare)) return;
      if (!index.has(bare)) index.set(bare, new Set());
      index.get(bare)!.add(file);
    };
    for (const s of this.noteSections) {
      const parts = s.file.split('/');
      for (let i = 1; i < parts.length; i++) {
        const suffix = parts.slice(i).join('/').toLowerCase();
        if (inLattice.has(suffix)) continue;
        if (!index.has(suffix)) index.set(suffix, new Set());
        index.get(suffix)!.add(s.file);
        // A note's file is also found by its name without `.adoc` or `.mdx`, as a lattice file is without `.md`.
        if (/\.(?:adoc|mdx)$/i.test(suffix)) addBare(suffix, s.file);
      }
      // The whole path of an MDX note works without its extension too.
      if (/\.mdx$/i.test(s.file)) addBare(s.file.toLowerCase(), s.file);
    }
    this.fileIdx = new Map([...index].map(([k, v]) => [k, [...v]]));
    this.elementIdx = new Map();
    this.elementDups = [];
    for (const [filePath, parsed] of this.files) {
      const file = filePath.replace(/\.md$/, '');
      for (const element of flattenElements(parsed.elements)) {
        const name = element.attrs.id?.trim();
        if (!name) continue;
        const e: AddressedElement = { id: `${file}${ELEMENT_MARK}${name}`, file, filePath, element };
        const key = e.id.toLowerCase();
        if (this.elementIdx.has(key)) this.elementDups.push(e);
        else this.elementIdx.set(key, e);
      }
    }
  }

  /** Every element with an `id` in the lattice, first occurrence of each id. */
  elements(): AddressedElement[] {
    return [...this.elementIdx.values()];
  }

  /** Elements whose id repeats one earlier in the same file. */
  duplicateElements(): AddressedElement[] {
    return this.elementDups;
  }

  /** The element with a canonical id such as `lat.md/decisions#^redis`, ignoring case. */
  element(id: string): AddressedElement | undefined {
    return this.elementIdx.get(id.toLowerCase());
  }

  /** Resolve `file#^id`, with the file as a full path or a unique short name. */
  // @tg: implements:: [[openspec:document-elements#Addressing by id]]
  private resolveElement(target: string): LinkResult {
    const at = target.indexOf(ELEMENT_MARK);
    const doc = normalizeRefFilePath(target.slice(0, at)).replace(/\.md$/i, '');
    const name = target.slice(at + ELEMENT_MARK.length).trim();
    const files = this.files.has(`${doc}.md`) ? [doc] : (this.fileIdx.get(doc.toLowerCase()) ?? []).filter((f) => this.files.has(`${f}.md`));
    if (files.length > 1) {
      const hits = files.filter((f) => this.element(`${f}${ELEMENT_MARK}${name}`));
      return { kind: 'ambiguous', candidates: files.map((f) => `${f}${ELEMENT_MARK}${name}`), suggested: hits.length === 1 ? `${hits[0]}${ELEMENT_MARK}${name}` : null };
    }
    const e = files.length ? this.element(`${files[0]}${ELEMENT_MARK}${name}`) : undefined;
    if (e) return { kind: 'element', id: e.id, file: e.filePath, element: e.element };
    const ids = files.length ? this.elements().filter((x) => x.file === files[0]).map((x) => x.id) : [];
    const near = ids.map((id) => ({ id, d: levenshtein(id.slice(id.indexOf(ELEMENT_MARK) + 2).toLowerCase(), name.toLowerCase()) })).sort((a, b) => a.d - b.d)[0];
    return { kind: 'missing', reason: 'no-element', suggestion: near && near.d <= Math.max(2, Math.floor(name.length * 0.4)) ? near.id : null };
  }

  sections(): Section[] {
    return this.flatCache;
  }

  // @tg: implements:: [[openspec:lat-resolver#Section ids]]
  section(id: string): Section | undefined {
    return this.byId.get(id.toLowerCase());
  }

  /** Every wiki link in every file. */
  refs(): WikiRef[] {
    return [...this.files.values()].flatMap((p) => p.refs);
  }

  /** Expand a possibly short section ref to its canonical form; reports ambiguity instead of guessing. */
  // @tg: implements:: [[openspec:lat-resolver#Section ids]]
  resolveRef(rawTarget: string): { resolved: string; ambiguous: string[] | null; suggested: string | null } {
    const target = normalizeRefFilePath(rawTarget);
    if (this.ids.has(target.toLowerCase())) return { resolved: target, ambiguous: null, suggested: null };
    const { file: filePart, rest: restRaw } = splitTarget(target);
    const rest = restRaw === null ? '' : `#${restRaw}`;
    const lcFile = filePart.toLowerCase();
    const filePaths = this.fileIdx.get(lcFile) ?? [filePart];
    const rootHeadings = (fp: string): string[] => this.rootHeadingIdx.get(fp.toLowerCase()) ?? [];
    const tryFile = (fp: string): string | null => {
      const expanded = fp + rest;
      if (this.ids.has(expanded.toLowerCase())) return expanded;
      for (const h1 of rootHeadings(fp)) {
        const withRoot = rest ? `${fp}#${h1}${rest}` : `${fp}#${h1}`;
        if (this.ids.has(withRoot.toLowerCase())) return withRoot;
      }
      return null;
    };
    if (filePaths.length === 1) {
      const hit = tryFile(filePaths[0]!);
      if (hit) return { resolved: hit, ambiguous: null, suggested: null };
    } else if (filePaths.length > 1) {
      const all = filePaths.map((c) => c + rest);
      const valid = filePaths.filter((c) => tryFile(c) !== null);
      return { resolved: target, ambiguous: all, suggested: valid.length === 1 ? valid[0]! + rest : null };
    }
    return { resolved: target, ambiguous: null, suggested: null };
  }

  /** Resolve one wiki-link target to a section, a code target, or a failure kind. */
  // @tg: implements:: [[openspec:lat-resolver#Link resolution]]
  resolve(target: string): LinkResult {
    if (target.includes(ELEMENT_MARK) && !isSourceTarget(target)) return this.resolveElement(target);
    const r = this.resolveRef(target);
    if (r.ambiguous) return { kind: 'ambiguous', candidates: r.ambiguous, suggested: r.suggested };
    const hit = this.section(r.resolved);
    if (hit) return { kind: 'section', id: hit.id, section: hit };
    if (isSourceTarget(target)) {
      const { file, rest } = splitTarget(target);
      return { kind: 'code', file, symbol: rest };
    }
    const { file, rest } = splitTarget(target);
    const ext = extOf(file);
    // The suggestion compares the target with every section, and most callers never read it: a graph build resolves
    // each `openspec:` link here only to learn that it is not a section. So it is worked out when it is read.
    const suggest = (): string | null => this.find(target)[0]?.section.id ?? null;
    let suggestion: string | null | undefined;
    const missing = { kind: 'missing' as const, get suggestion() { return suggestion === undefined ? (suggestion = suggest()) : suggestion; } };
    if (ext && rest !== null) return Object.assign(missing, { reason: 'unsupported-extension' as const, ext });
    return Object.assign(missing, { reason: 'no-section' as const });
  }

  /**
   * lat.md's tiered locate: exact id, file stem, trailing segments, path subsequence, then fuzzy. With `among`, the
   * answer is the one an index without the other sections gives.
   */
  find(query: string, among?: (s: Section) => boolean): FindMatch[] {
    const flat = among ? this.allCache.filter(among) : this.allCache;
    const normalized = normalizeRefFilePath(query.startsWith('#') ? query.slice(1) : query);
    const q = normalized.toLowerCase();
    const isFullPath = normalized.includes('#');

    const exact = flat.filter((s) => s.id.toLowerCase() === q);
    const exactMatches: FindMatch[] = exact.map((section) => ({ section, reason: 'exact match' }));
    if (exactMatches.length > 0 && isFullPath) return exactMatches;

    if (!isFullPath && exactMatches.length === 0) {
      const matchFiles = new Set<string>();
      for (const s of flat) if (s.file.toLowerCase() === q && isRootId(s)) matchFiles.add(s.file);
      for (const p of this.fileIdx.get(q) ?? []) matchFiles.add(p);
      if (matchFiles.size > 0) {
        const roots = flat.filter((s) => matchFiles.has(s.file) && isRootId(s));
        if (roots.length > 0) return roots.map((section) => ({ section, reason: 'exact match' }));
      }
    }

    const stemMatches: FindMatch[] = [];
    if (isFullPath) {
      const h = normalized.indexOf('#');
      const filePart = normalized.slice(0, h);
      const rest = normalized.slice(h);
      const stemPaths = this.fileIdx.get(filePart.toLowerCase()) ?? [];
      const allPaths = stemPaths.length > 0 ? stemPaths : filePart ? [filePart] : [];
      for (const p of allPaths) {
        const expanded = (p + rest).toLowerCase();
        const s = flat.find((x) => x.id.toLowerCase() === expanded && !exact.includes(x));
        if (s) {
          stemMatches.push({ section: s, reason: stemPaths.length > 0 ? `file stem expanded: ${filePart} → ${p}` : 'exact match' });
          continue;
        }
        for (const root of flat.filter((x) => x.file.toLowerCase() === p.toLowerCase() && isRootId(x))) {
          const withRoot = (root.id + rest).toLowerCase();
          const match = flat.find((x) => x.id.toLowerCase() === withRoot && !exact.includes(x));
          if (match) stemMatches.push({ section: match, reason: stemPaths.length > 0 ? `file stem expanded: ${filePart} → ${p}` : 'exact match' });
        }
      }
      if (stemMatches.length > 0) return [...exactMatches, ...stemMatches];
    } else {
      for (const p of this.fileIdx.get(q) ?? []) {
        for (const s of flat) {
          if (exact.includes(s)) continue;
          if (s.file.toLowerCase() === p.toLowerCase() && isRootId(s)) stemMatches.push({ section: s, reason: 'file stem match' });
        }
      }
    }

    const seen = new Set([...exact.map((s) => s.id), ...stemMatches.map((m) => m.section.id)]);
    const subsection: FindMatch[] = isFullPath
      ? []
      : flat.filter((s) => !seen.has(s.id) && tailSegments(s.id).some((t) => t.toLowerCase() === q)).map((section) => ({ section, reason: 'section name match' }));

    const seenSub = new Set([...seen, ...subsection.map((m) => m.section.id)]);
    const qParts = q.split('#');
    const variants = [qParts];
    if (qParts.length >= 2) for (const exp of this.fileIdx.get(qParts[0]!) ?? []) variants.push([exp.toLowerCase(), ...qParts.slice(1)]);
    const subsequence: FindMatch[] =
      qParts.length >= 2
        ? flat
            .filter((s) => {
              if (seenSub.has(s.id)) return false;
              const sParts = s.id.toLowerCase().split('#');
              return variants.some((v) => {
                if (sParts.length <= v.length) return false;
                let qi = 0;
                for (const sp of sParts) {
                  if (sp === v[qi]) qi++;
                  if (qi === v.length) return true;
                }
                return false;
              });
            })
            .map((section) => {
              const skipped = section.id.split('#').length - qParts.length;
              return { section, reason: `path match, ${skipped} intermediate ${skipped === 1 ? 'section' : 'sections'} skipped` };
            })
        : [];

    const seenAll = new Set([...seenSub, ...subsequence.map((m) => m.section.id)]);
    const qh = normalized.indexOf('#');
    const qFile = qh === -1 ? null : normalized.slice(0, qh).toLowerCase();
    const qHeading = qh === -1 ? null : normalized.slice(qh + 1).toLowerCase();
    const fuzzy: { section: Section; distance: number; matched: string }[] = [];
    for (const s of flat) {
      if (seenAll.has(s.id)) continue;
      let best = Infinity;
      let bestCandidate = '';
      for (const c of [s.id, ...tailSegments(s.id)]) {
        const cl = c.toLowerCase();
        const ch = cl.indexOf('#');
        let d: number;
        let maxLen: number;
        /** No distance above this can be a match or beat the best one so far. */
        const limit = (len: number): number => Math.min(best - 1, Math.ceil(len * MAX_DISTANCE_RATIO));
        if (qFile && qHeading && ch !== -1 && cl.slice(0, ch) === qFile) {
          const cHeading = cl.slice(ch + 1);
          maxLen = Math.max(cHeading.length, qHeading.length);
          d = levenshtein(cHeading, qHeading, limit(maxLen));
        } else {
          maxLen = Math.max(c.length, q.length);
          d = levenshtein(cl, q, limit(maxLen));
        }
        if (maxLen > 0 && d / maxLen <= MAX_DISTANCE_RATIO && d < best) {
          best = d;
          bestCandidate = c;
        }
      }
      if (best < Infinity) fuzzy.push({ section: s, distance: best, matched: bestCandidate });
    }
    fuzzy.sort((a, b) => a.distance - b.distance);
    const fuzzyMatches: FindMatch[] = fuzzy.map((f) => ({
      section: f.section,
      reason: f.matched.toLowerCase() === f.section.id.toLowerCase() ? `fuzzy match, distance ${f.distance}` : `fuzzy match on "${f.matched}", distance ${f.distance}`,
    }));

    const sortKey = (s: Section) => s.depth * 100 + (s.file.match(/\//g)?.length ?? 0);
    const sortedStems = [...stemMatches].sort((a, b) => sortKey(a.section) - sortKey(b.section));
    return [...exactMatches, ...sortedStems, ...subsection, ...subsequence, ...fuzzyMatches];
  }
}
