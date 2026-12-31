import { realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, posix, relative, sep } from 'node:path';
import {
  designIntent, isSpecTarget, levenshtein, scanFile, SpecIndex, specEntries, traceRequirements,
  type Annotation, type RequirementIntent, type RequirementTrace, type Section, type SpecRequirement, type SpecScenario, type TraceLink,
} from '@typedgraph/core';
import { Project } from '../../cli/src/project.mjs';
import { docHref, requirementHref, sourceHref } from './links.js';
import { highlightLines, markdownLines } from './highlight.mjs';
import { renderMarkdown, type LinkTargets } from './markdown.js';
import { NameSearch } from './search.js';
import { linkWords, mentions, type Word } from './words.js';
import type { Capability, Change, Doc, DocFile, Index, IntentLink, MarkdownFile, Place, Problem, Requirement, RequirementItem, Scenario, SearchHit, SectionLink, Source, SourceLine, Totals, WordUse } from './types.js';

const MAX_SOURCE_BYTES = 1_500_000;
/** Lines shown around a linked place. */
const EXCERPT_LINES = 60;
const TEST_NAME = /^\s*(?:it|test|describe)(?:\.\w+)*\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/;

/** An answer, or why there is none. */
export type Answer<T> = { ok: T } | { missing: Problem };

/** Annotations that belong together: on one declaration, or in one run of comment lines. */
interface Run {
  file: string;
  line: number;
  symbol: string | null;
  /** Lines of the annotations, ascending. */
  lines: number[];
  annotations: Annotation[];
}

const add = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const changeOf = (file: string): string | null => /^openspec\/changes\/([^/]+)\//.exec(file)?.[1] ?? null;

/** One reading of a project's files, with everything the pages show. It never changes; a new reading replaces it. */
export class Model {
  private readonly specs: SpecIndex;
  /** OpenSpec requirements only, by id. */
  private readonly rows = new Map<string, RequirementTrace>();
  private readonly intent: Map<string, RequirementIntent>;
  /** Requirements of each change's own delta files, by change and id: the new text of a modified requirement is only here. */
  private readonly deltas = new Map<string, Map<string, { specs: SpecIndex; requirement: SpecRequirement }>>();
  private readonly runs = new Map<string, Run[]>();
  private readonly annotated = new Map<string, { type: string; run: Run }[]>();
  private readonly explained = new Map<string, { id: string; direct: boolean; through: string[] }[]>();
  private readonly backlinks = new Map<string, Set<string>>();
  private readonly servable: Set<string>;
  private readonly capabilities: Capability[];
  private readonly changes: Change[];
  private searchCache: NameSearch | null = null;

  constructor(private readonly project: Project, private readonly words: Word[] = []) {
    this.specs = project.specIndex() ?? new SpecIndex();
    const index = project.index();
    // An unreadable docs or spec file would silently drop its requirements.
    for (const f of [...project.mdFiles(), ...project.specPaths().filter((p) => p.startsWith('openspec/'))]) {
      if (project.text(f) === null && isFile(join(project.root, f))) throw new Error(`cannot read ${f}`);
    }
    const annotations = project.annotations().annotations;
    const docs = [...index.files].flatMap(([file, p]) => {
      const openspec = specEntries(p.frontmatter).map((e) => e.entry);
      return openspec.length ? [{ file, openspec }] : [];
    });
    for (const r of traceRequirements(this.specs, annotations, docs)) if ((r.requirement.framework ?? 'openspec') === 'openspec') this.rows.set(r.requirement.id, r);
    this.intent = designIntent(this.specs, index, annotations, docs);
    this.servable = new Set([...project.mdFiles(), ...project.specPaths(), ...project.sourceFiles()]);

    for (const path of project.specPaths()) {
      const change = changeOf(path);
      if (!change) continue;
      const specs = new SpecIndex([{ path, text: project.text(path) ?? '' }]);
      let of = this.deltas.get(change);
      if (!of) this.deltas.set(change, (of = new Map()));
      for (const requirement of specs.requirements()) {
        const known = this.specs.resolve(requirement.id);
        of.set(known.kind === 'missing' ? requirement.id : known.requirement.id, { specs, requirement });
      }
    }
    this.readRuns(annotations);
    for (const [id, i] of this.intent) {
      if (!this.rows.has(id)) continue;
      for (const s of i.sections) add(this.explained, s.id, { id, direct: s.direct, through: s.code.map((c) => c.symbol) });
    }
    for (const ref of index.refs()) {
      if (isSpecTarget(ref.target)) continue;
      const to = this.sectionId(ref.target);
      const from = index.section(ref.fromSection)?.id;
      if (!to || !from || to === from) continue;
      if (!this.backlinks.has(to)) this.backlinks.set(to, new Set());
      this.backlinks.get(to)!.add(from);
    }
    this.capabilities = this.readCapabilities();
    this.changes = this.readChanges();
  }

  /** Group annotations into places, and note which place links to which section. */
  private readRuns(annotations: Annotation[]): void {
    for (const a of annotations) {
      const symbol = a.source.kind === 'symbol' ? a.source.symbolPath : null;
      const list = this.runs.get(a.file) ?? [];
      this.runs.set(a.file, list);
      const last = list[list.length - 1];
      const near = last && a.line - last.lines[last.lines.length - 1]! <= 1;
      if (last && (near || (symbol !== null && last.symbol === symbol))) {
        last.annotations.push(a);
        if (last.lines[last.lines.length - 1] !== a.line) last.lines.push(a.line);
        last.symbol ??= symbol;
      } else list.push({ file: a.file, line: a.line, symbol, lines: [a.line], annotations: [a] });
    }
    for (const run of [...this.runs.values()].flat()) {
      const seen = new Set<string>();
      // A typed edge says more than the plain `lat` link next to it.
      for (const a of [...run.annotations].sort((x, y) => Number(x.kind === 'lat') - Number(y.kind === 'lat'))) {
        for (const e of a.edges) {
          const to = isSpecTarget(e.target) ? null : this.sectionId(e.target);
          if (!to || seen.has(to)) continue;
          seen.add(to);
          add(this.annotated, to, { type: edgeLabel(e.sign, e.type), run });
        }
      }
    }
  }

  private sectionId(target: string): string | null {
    const r = this.project.index().resolve(target);
    if (r.kind === 'section') return r.id;
    if (r.kind !== 'element') return null;
    return this.sectionAt(r.file, r.element.line)?.id ?? null;
  }

  /** The innermost section of a docs file at a line. */
  private sectionAt(file: string, line: number): Section | null {
    return this.project.index().sections().filter((s) => s.filePath === file && s.startLine <= line).sort((a, b) => b.startLine - a.startLine)[0] ?? null;
  }

  // @tg: implements:: [[openspec:explorer#Overview page]] {confidence: partial}
  // @tg: implements:: [[openspec:explorer#Requirement list]] {confidence: partial}
  private readCapabilities(): Capability[] {
    const by = new Map<string, Capability>();
    const of = (name: string): Capability => {
      let c = by.get(name);
      if (!c) by.set(name, (c = { name, totals: emptyTotals(), items: [] }));
      return c;
    };
    const rows = [...this.rows.values()];
    for (const r of rows.filter((x) => x.requirement.status === 'active')) {
      const c = of(r.requirement.capability);
      c.items.push(itemOf(r));
      count(c.totals, r);
    }
    for (const r of rows.filter((x) => x.requirement.status === 'pending')) of(r.requirement.capability).items.push(itemOf(r));
    for (const [change, list] of this.deltas) {
      for (const id of list.keys()) {
        const r = this.rows.get(id);
        if (r?.requirement.status === 'active') of(r.requirement.capability).items.push(itemOf(r, change));
      }
    }
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  private readChanges(): Change[] {
    const names = new Set([...this.deltas.keys(), ...[...this.rows.values()].flatMap((r) => r.requirement.removedBy)]);
    return [...names].sort().map((name) => {
      const out: Change = { name, added: [], modified: [], removed: [] };
      for (const id of this.deltas.get(name)?.keys() ?? []) {
        const r = this.rows.get(id);
        if (r?.requirement.status === 'active') out.modified.push(itemOf(r, name));
        else if (r) out.added.push(itemOf(r));
      }
      for (const r of this.rows.values()) if (r.requirement.removedBy.includes(name)) out.removed.push(itemOf(r));
      return out;
    }).filter((c) => c.added.length + c.modified.length + c.removed.length > 0);
  }

  index(stamp: number, error: string | null): Index {
    const totals = emptyTotals();
    for (const c of this.capabilities) for (const k of Object.keys(totals) as (keyof Totals)[]) totals[k] += c.totals[k];
    return { project: basename(this.project.root), docsDir: this.project.latDirName, stamp, error, totals, capabilities: this.capabilities, changes: this.changes, docs: this.docFiles() };
  }

  private docFiles(): DocFile[] {
    const home = `${this.project.latDirName}/${this.project.latDirName}`;
    const depth = (f: string): number => f.split('/').length;
    return [...this.project.index().files].flatMap(([file, p]) => {
      const first = p.flat[0];
      return first ? [{ file, id: first.id, title: first.heading, sections: p.flat.slice(1).map((s) => ({ id: s.id, title: s.heading, depth: s.depth })) }] : [];
    }).sort((a, b) => Number(b.file === home) - Number(a.file === home) || depth(a.file) - depth(b.file) || a.file.localeCompare(b.file));
  }

  /** A requirement as it is, or as `change` would make it. */
  // @tg: implements:: [[openspec:explorer#Requirement page]] {confidence: partial}
  // @tg: implements:: [[openspec:explorer#Pending requirements]]
  requirement(id: string, change: string | null): Answer<Requirement> {
    const hit = this.specs.resolve(id);
    const row = hit.kind === 'missing' ? undefined : this.rows.get(hit.requirement.id);
    const delta = change && row ? this.deltas.get(change)?.get(row.requirement.id) : undefined;
    if (!row || (change && !delta)) {
      const near = row?.requirement ?? this.nearest(id);
      return { missing: { error: change && row ? `The change ${change} has no requirement ${row.requirement.id}. It may have been archived.` : `There is no requirement ${id}.`, suggestion: near && { id: near.id, title: near.name } } };
    }
    const active = row.requirement;
    const shown = delta?.requirement ?? active;
    const specs = delta?.specs ?? this.specs;
    const targets = this.targets(shown.file);
    const testsOf = (s: SpecScenario): TraceLink[] => row.scenarios.find((x) => sameName(x.scenario.name, s.name))?.verifiedBy ?? [];
    const intent = this.intent.get(active.id);
    const index = this.project.index();
    const fileLinks = (files: string[]): SectionLink[] => files.flatMap((f) => {
      const first = index.files.get(f)?.flat[0];
      return first ? [this.sectionLink(first)] : [];
    });
    return {
      ok: {
        id: active.id,
        name: shown.name,
        capability: active.capability,
        file: shown.file,
        line: shown.line,
        change: shown.change,
        replacesActive: shown.status === 'pending' && active.status === 'active',
        html: this.render(body(specs, shown.id), targets),
        scenarios: shown.scenarios.map((s): Scenario => {
          const text = body(this.project.text(s.file) !== null && s.file !== shown.file ? this.deltaSpecs(s.file) ?? specs : specs, s.id, `${active.id}#${s.name}`);
          return { id: `${active.id}#${s.name}`, name: s.name, file: s.file, line: s.line, steps: steps(text, (t) => this.render(t, targets)), html: this.render(text, targets), tests: testsOf(s).map((l) => this.place(l)), change: shown.status === 'active' ? changeOf(s.file) : null };
        }),
        tests: row.verifiedBy.map((l) => this.place(l)),
        code: uniquePlaces(row.implementedBy.map((l) => this.place(l))),
        other: row.other.map((l) => ({ type: edgeLabel(1, l.type), place: this.place(l) })),
        intent: (intent?.sections ?? []).flatMap((s): IntentLink[] => {
          const section = index.section(s.id);
          return section ? [{ ...this.sectionLink(section), direct: s.direct, through: [...new Set(s.code.map((c) => c.symbol))] }] : [];
        }),
        files: fileLinks(intent?.files ?? []),
        capabilityFiles: fileLinks((intent?.groupFiles ?? []).filter((f) => !intent!.files.includes(f))),
        changedBy: shown.status === 'active' ? this.changes.flatMap((c) => [...(c.modified.some((m) => m.id === active.id) ? [{ change: c.name, kind: 'modifies' as const }] : []), ...(c.removed.some((m) => m.id === active.id) ? [{ change: c.name, kind: 'removes' as const }] : [])]) : [],
        // Split so that tg does not read this line as an annotation.
        annotation: `// ${'@'}tg: implements:: [[${active.id}]]`,
      },
    };
  }

  private deltaSpecs(file: string): SpecIndex | null {
    for (const list of this.deltas.values()) for (const d of list.values()) if (d.requirement.file === file) return d.specs;
    return null;
  }

  private nearest(id: string): SpecRequirement | null {
    const want = id.replace(/^openspec:/, '').toLowerCase();
    // A scenario's address names its requirement in the first two parts.
    const wanted = want.split('#').slice(0, 2).join('#');
    let best: { r: SpecRequirement; d: number } | null = null;
    for (const { requirement: r } of this.rows.values()) {
      const d = levenshtein(`${r.capability}#${r.name}`.toLowerCase(), wanted);
      if (!best || d < best.d) best = { r, d };
    }
    return best?.r ?? null;
  }

  // @tg: implements:: [[openspec:explorer#Design doc pages]] {confidence: partial}
  doc(id: string): Answer<Doc> {
    const index = this.project.index();
    const r = index.resolve(id);
    if (r.kind !== 'section') {
      const near = r.kind === 'missing' ? r.suggestion : r.kind === 'ambiguous' ? (r.suggested ?? r.candidates[0] ?? null) : null;
      const s = near ? index.section(near) : undefined;
      return { missing: { error: `There is no section ${id}.`, suggestion: s ? { id: s.id, title: s.heading } : null } };
    }
    const s = r.section;
    const text = (this.project.text(s.filePath) ?? '').split(/\r?\n/).slice(s.startLine, s.endLine).join('\n');
    const links = this.annotated.get(s.id) ?? [];
    const placed = links.map(({ type, run }) => ({ type, place: this.runPlace(run) }));
    const isTest = (l: { type: string; place: Place }): boolean => l.place.test || l.type === 'verifies';
    const first = index.files.get(s.filePath)?.flat[0]?.id === s.id;
    return {
      ok: {
        section: this.sectionLink(s),
        parents: this.parents(s).map((p) => ({ id: p.id, title: p.heading })),
        html: this.render(text, this.targets(s.filePath)),
        children: s.children.map((c) => this.sectionLink(c)),
        capabilities: first ? [...new Set(specEntries(index.files.get(s.filePath)?.frontmatter).map((e) => e.entry.replace(/^openspec:/, '')).filter((e) => this.capabilities.some((c) => c.name === e)))] : [],
        requirements: (this.explained.get(s.id) ?? []).map(({ id: rid, direct, through }) => {
          const q = this.rows.get(rid)!.requirement;
          return { id: rid, name: q.name, capability: q.capability, change: q.change, direct, through: [...new Set(through)] };
        }).sort((a, b) => Number(b.direct) - Number(a.direct) || a.id.localeCompare(b.id)),
        code: placed.filter((l) => !isTest(l)),
        tests: placed.filter(isTest),
        backlinks: [...(this.backlinks.get(s.id) ?? [])].flatMap((b) => {
          const from = index.section(b);
          return from ? [this.sectionLink(from)] : [];
        }).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
      },
    };
  }

  private parents(s: Section): Section[] {
    const parts = s.id.split('#');
    return parts.slice(2).flatMap((_, i) => this.project.index().section(parts.slice(0, i + 2).join('#')) ?? []);
  }

  private sectionLink(s: Section): SectionLink {
    const types = this.project.index().files.get(s.filePath)?.frontmatter.types ?? [];
    return { id: s.id, title: s.heading, path: this.parents(s).map((p) => p.heading), file: s.filePath, line: s.startLine, summary: plain(s.firstParagraph), types: s.depth > 1 ? types : [] };
  }

  /** The source around a line, or the whole file. */
  // @tg: implements:: [[openspec:explorer#Source view]] {confidence: partial}
  source(file: string, line: number | null, whole: boolean): Answer<Source> {
    const text = this.read(file);
    if (text === null) return { missing: { error: `The explorer does not show ${file}. It shows docs, specs and the source files tg reads.` } };
    if (text.includes('\0')) return { missing: { error: `${file} is not a text file.` } };
    const all = this.lines(file, text);
    const at = Math.min(Math.max(line ?? 1, 1), all.length);
    const runs = this.runs.get(file) ?? [];
    const run = runs.find((r) => r.lines.includes(at)) ?? null;
    const section = this.project.index().files.has(file) ? this.sectionAt(file, at) : null;
    let from = 1;
    let to = all.length;
    if (!whole && run) {
      const symbol = run.symbol ? scanFile(file, text)?.symbols.find((s) => s.startLine > at && (s.parent ? `${s.parent}#${s.name}` : s.name) === run.symbol) : undefined;
      from = Math.max(1, run.lines[0]! - 2);
      to = Math.min(all.length, Math.max(symbol?.endLine ?? 0, at + 20), from + EXCERPT_LINES);
    } else if (!whole && section) {
      from = section.startLine;
      to = Math.min(section.endLine, from + EXCERPT_LINES);
    } else if (!whole) {
      from = Math.max(1, at - 10);
      to = Math.min(all.length, from + EXCERPT_LINES);
    }
    const linked = whole ? runs : run ? [run] : [];
    const links = linked.flatMap((r) => r.annotations).flatMap((a) => a.edges.map((e) => ({ type: edgeLabel(e.sign, e.type), target: e.target })));
    if (!whole && section && !run) for (const ref of this.project.index().files.get(file)?.refs ?? []) if (ref.fromSection.toLowerCase() === section.id.toLowerCase()) links.push({ type: 'links to', target: ref.target });
    return {
      ok: {
        file,
        line: at,
        title: run ? this.runPlace(run).title : (section?.heading ?? basename(file)),
        lines: numbered(all, from, to),
        more: from > 1 || to < all.length,
        prose: /\.(md|adoc|txt)$/i.test(file),
        marked: whole ? runs.flatMap((r) => r.lines) : line === null ? [] : [at],
        links: this.linkTargets(links),
      },
    };
  }

  /** A file's lines as HTML; Markdown keeps its links, and its words are linked. */
  private lines(file: string, text: string): string[] {
    const all = /\.md$/i.test(file) ? markdownLines(text, this.targets(file)).map((l) => linkWords(l, this.words)) : highlightLines(text, file);
    if (all.length > 1 && all[all.length - 1] === '') all.pop();
    return all;
  }

  /** A spec or docs file as written, with the lines of the requirement, scenario or section that starts at `line`. */
  // @tg: implements:: [[openspec:explorer#Markdown view]]
  markdown(file: string, line: number): Answer<MarkdownFile> {
    const text = /\.(md|adoc)$/i.test(file) ? this.read(file) : null;
    if (text === null) return { missing: { error: `There is no Markdown file ${file}.` } };
    const lines = this.lines(file, text);
    const from = Math.min(Math.max(line, 1), lines.length);
    return { ok: { file, from, to: blockEnd(text.split(/\r?\n/), from), lines: numbered(lines, 1, lines.length) } };
  }

  /** Where a word is explained and used. */
  // @tg: implements:: [[openspec:explorer#Linked words]]
  word(name: string): Answer<WordUse> {
    const word = this.words.find((w) => w.word.toLowerCase() === name.toLowerCase());
    if (!word) return { missing: { error: `${name} is not one of the linked words.` } };
    const uses = mentions(word);
    const index = this.project.index();
    const own = word.section ? this.sectionId(word.section) : null;
    const main = own ? index.section(own) : undefined;
    const texts = new Map([...index.files.keys()].map((f) => [f, (this.project.text(f) ?? '').split(/\r?\n/)]));
    const sections = index.sections().filter((s) => s.id !== own && !s.filePath.startsWith(`${this.project.latDirName}/tests/`));
    const titled = sections.filter((s) => uses(s.heading));
    return {
      ok: {
        word: word.word,
        explained: main ? this.sectionLink(main) : null,
        titled: titled.map((s) => this.sectionLink(s)),
        requirements: [...this.rows.values()].filter(({ requirement: r }) => uses(r.name) || uses(body(this.specs, r.id)) || r.scenarios.some((s) => uses(s.name) || uses(body(this.specs, s.id)))).map((r) => ({ ...itemOf(r), capability: r.requirement.capability })),
        sections: sections.filter((s) => !titled.includes(s) && uses((texts.get(s.filePath) ?? []).slice(s.startLine, s.endLine).join('\n'))).map((s) => this.sectionLink(s)),
      },
    };
  }

  /** Named targets of a place, each once; a typed edge wins over a plain link to the same target. */
  private linkTargets(links: { type: string; target: string }[]): Source['links'] {
    const out = new Map<string, Source['links'][number]>();
    for (const { type, target } of links) {
      let hit: Source['links'][number] | null = null;
      if (isSpecTarget(target)) {
        const r = this.specs.resolve(target);
        if (r.kind !== 'missing' && this.rows.has(r.requirement.id)) {
          hit = r.kind === 'scenario'
            ? { type, kind: 'scenario', id: r.scenario.id, title: r.scenario.name, context: r.requirement.name }
            : { type, kind: 'requirement', id: r.requirement.id, title: r.requirement.name, context: r.requirement.capability };
        }
      } else {
        const id = this.sectionId(target);
        const s = id ? this.project.index().section(id) : undefined;
        if (s) hit = { type, kind: 'section', id: s.id, title: s.heading, context: s.filePath };
      }
      if (hit && (!out.has(hit.id) || out.get(hit.id)!.type === 'references')) out.set(hit.id, hit);
    }
    return [...out.values()];
  }

  /**
   * The text of a file the project's docs, specs or source listing holds; null for anything else, for files too large
   * to read, and for a link that leads out of the project.
   */
  // @tg: implements:: [[openspec:explorer#Served files]]
  // @tg: implements:: [[explorer#Only files tg reads]]
  // @lat: [[explorer#Only files tg reads]]
  private read(file: string): string | null {
    if (!this.servable.has(file)) return null;
    const path = join(this.project.root, file);
    try {
      const inside = relative(realpathSync(this.project.root), realpathSync(path));
      if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return null;
      if (statSync(path).size > MAX_SOURCE_BYTES) return null;
    } catch {
      return null;
    }
    return this.project.text(file);
  }

  search(query: string): SearchHit[] {
    this.searchCache ??= new NameSearch(this.names());
    return this.searchCache.find(query);
  }

  private names(): SearchHit[] {
    const out: SearchHit[] = [];
    for (const { requirement: r } of this.rows.values()) {
      const context = r.change ? `${r.capability}, pending in ${r.change}` : r.capability;
      const href = requirementHref(r.id, r.change);
      out.push({ kind: 'requirement', title: r.name, context, href });
      for (const s of r.scenarios) out.push({ kind: 'scenario', title: s.name, context: `${r.capability}, ${r.name}`, href: requirementHref(s.id, r.change) });
    }
    for (const s of this.project.index().sections()) out.push({ kind: 'section', title: s.heading, context: s.filePath, href: docHref(s.id) });
    for (const f of this.servable) out.push({ kind: 'file', title: basename(f), context: f, href: sourceHref(f) });
    for (const { path, text } of this.project.codeSources()) {
      for (const s of scanFile(path, text)?.symbols ?? []) out.push({ kind: 'symbol', title: s.parent ? `${s.parent}#${s.name}` : s.name, context: `${path}:${s.startLine}`, href: sourceHref(path, s.startLine) });
    }
    return out;
  }

  private place(l: TraceLink): Place {
    return { file: l.file, line: l.line, title: l.symbol ?? l.test ?? basename(l.file), test: l.symbol === null && l.test !== null };
  }

  private runPlace(run: Run): Place {
    if (run.symbol) return { file: run.file, line: run.line, title: run.symbol, test: false };
    // A lat link on a test carries no name, so read it from the call below.
    const lines = (this.project.text(run.file) ?? '').split(/\r?\n/);
    const last = run.lines[run.lines.length - 1]!;
    const name = lines.slice(last, last + 4).map((l) => TEST_NAME.exec(l)?.[2]).find((n) => n);
    return { file: run.file, line: run.line, title: name ?? basename(run.file), test: name !== undefined };
  }

  private render(text: string, targets: LinkTargets): string {
    return linkWords(renderMarkdown(text, targets), this.words);
  }

  private targets(from: string): LinkTargets {
    const index = this.project.index();
    return {
      wiki: (target) => {
        if (isSpecTarget(target)) {
          const r = this.specs.resolve(target);
          if (r.kind === 'missing' || !this.rows.has(r.requirement.id)) return null;
          const at = r.kind === 'scenario' ? r.scenario : r.requirement;
          return { href: requirementHref(at.id, r.requirement.change), title: at.name, code: false };
        }
        const r = index.resolve(target);
        if (r.kind === 'section') return { href: docHref(r.id), title: r.section.heading, code: false };
        if (r.kind === 'element') {
          const s = this.sectionAt(r.file, r.element.line);
          return s && { href: docHref(s.id), title: target, code: false };
        }
        if (r.kind !== 'code' || !this.servable.has(r.file)) return null;
        const line = r.symbol ? (scanFile(r.file, this.project.text(r.file))?.symbols.find((s) => (s.parent ? `${s.parent}#${s.name}` : s.name) === r.symbol)?.startLine ?? null) : null;
        return { href: sourceHref(r.file, line), title: r.symbol ?? r.file, code: true };
      },
      relative: (href) => {
        const [path = '', rest] = href.split('#');
        let decoded = path;
        try {
          decoded = decodeURIComponent(path);
        } catch {
          // Not an encoded path: use it as written.
        }
        const file = posix.normalize(decoded.startsWith('/') ? decoded.slice(1) : posix.join(posix.dirname(from), decoded));
        if (!this.servable.has(file)) return null;
        const first = index.files.get(file)?.flat[0];
        return first && !rest ? docHref(first.id) : sourceHref(file);
      },
    };
  }
}

const numbered = (lines: string[], from: number, to: number): SourceLine[] => lines.slice(from - 1, to).map((html, i) => ({ line: from + i, html }));

/** The last line of the heading's block that starts at `from`: up to the next heading of its level or above. */
function blockEnd(lines: string[], from: number): number {
  const level = (l: string): number => /^(#{1,6}|={1,6})\s/.exec(l)?.[1]!.length ?? 0;
  const own = level(lines[from - 1] ?? '');
  if (!own) return from;
  let end = from;
  let fence = false;
  for (let i = from; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\s*(```|~~~|----$)/.test(l)) fence = !fence;
    else if (!fence && level(l) && level(l) <= own) break;
    if (l.trim()) end = i + 1;
  }
  return end;
}

const sameName = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').toLowerCase() === b.replace(/\s+/g, ' ').toLowerCase();

const edgeLabel = (sign: number, type: string): string => `${sign < 0 ? 'not ' : ''}${type.replace(/_/g, ' ')}`;

const emptyTotals = (): Totals => ({ requirements: 0, complete: 0, codeOnly: 0, testsOnly: 0, neither: 0, scenarios: 0, testedScenarios: 0 });

function count(t: Totals, r: RequirementTrace): void {
  t.requirements++;
  t[r.implemented && r.verified ? 'complete' : r.implemented ? 'codeOnly' : r.verified ? 'testsOnly' : 'neither']++;
  t.scenarios += r.scenarios.length;
  t.testedScenarios += r.scenarios.filter((s) => s.verifiedBy.length).length;
}

const itemOf = (r: RequirementTrace, change: string | null = r.requirement.change): RequirementItem => ({ id: r.requirement.id, name: r.requirement.name, change, code: r.implemented, tested: r.verified });

function uniquePlaces(places: Place[]): Place[] {
  const seen = new Set<string>();
  return places.filter((p) => {
    const key = `${p.file}\n${p.test ? p.line : p.title}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

/** A requirement's or scenario's text without its heading, under the first of `ids` the index knows. */
function body(specs: SpecIndex, ...ids: string[]): string {
  for (const id of ids) {
    const s = specs.source(id);
    if (s) return s.lines.slice(1).map((l) => l.text).join('\n');
  }
  return '';
}

/** `- **WHEN** x` lines as steps; null when a scenario holds anything else. */
function steps(text: string, render: (text: string) => string): Scenario['steps'] {
  const out: { word: string; text: string }[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*[-*]\s+\*\*(GIVEN|WHEN|THEN|AND|BUT)\*\*:?\s*(.*)$/i.exec(line);
    if (m) out.push({ word: m[1]![0]!.toUpperCase() + m[1]!.slice(1).toLowerCase(), text: m[2]! });
    else if (!line.trim()) continue;
    else if (out.length && /^\s+[^\s\-*`~|>]/.test(line)) out[out.length - 1]!.text += ` ${line.trim()}`;
    else return null;
  }
  return out.length ? out.map((s) => ({ word: s.word, html: render(s.text) })) : null;
}

/** A summary as plain text: links by their name, no markup. */
const plain = (s: string): string => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t: string, alias?: string) => alias ?? t.split('#').pop()!).replace(/[`*]/g, '');

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}
