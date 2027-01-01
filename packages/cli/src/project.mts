import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { compileIgnore, LatIndex, lookupSymbol, readSchemaNote, scanAnnotations, schemaSetFromNotes, SpecIndex, splitFrontmatter, type Annotation, type Diagnostic, type SchemaSet, type SpecFrameworkId, type CheckedConfig } from '@typedgraph/core';
import { parse as parseYaml } from 'yaml';
import { detectSpecs, specFiles } from './specs.mjs';
import { readConfig, resolveSchemaFolder, resolveTemplatesFolder } from './config.mjs';
import { DOCS_DIRS, existingDocsDir, type DocsDir } from './root.mjs';
import { walkProject } from './walk.mjs';

const MAX_SOURCE_BYTES = 1_500_000;

export class NoLatDir extends Error {
  constructor(root: string) {
    super(`${root} has no lat.md/ or tg.md/ docs folder; run tg init`);
  }
}

/** A project on disk: the lattice (`lat.md/` or `tg.md/`), the source files around it, and lazily scanned annotations. */
// @tg: implements:: [[openspec:tg-cli#Docs folder]]
export class Project {
  /** Name of the docs folder: `lat.md`, or `tg.md` when there is no `lat.md/`. */
  readonly latDirName: DocsDir;
  readonly latDir: string;
  private textCache = new Map<string, string | null>();
  private latEntriesCache: string[] | null = null;
  private indexCache: LatIndex | null = null;
  private sourceCache: string[] | null = null;
  private annCache: { annotations: Annotation[]; diagnostics: Diagnostic[] } | null = null;
  private specCache: SpecIndex | null | undefined;
  private configCache: CheckedConfig | null = null;
  private noteCache: string[] | null = null;
  private schemaCache: SchemaSet | null = null;

  private schemaFolderValue: string | undefined;

  /** `schemaFolder` overrides the config's `schemaFolder` (a `--schema-folder` value, already checked). */
  constructor(readonly root: string, options: { schemaFolder?: string } = {}) {
    this.schemaFolderValue = options.schemaFolder;
    const dir = existingDocsDir(root);
    if (!dir) throw new NoLatDir(root);
    this.latDirName = dir;
    this.latDir = join(root, dir);
  }

  /**
   * A path as a person types it (`./a.ts`, `src/../a.ts`, absolute, or relative to `cwd` inside the project) as the
   * project-relative path the graph uses, `.` for the root; null when nothing in the project exists there. A plain
   * path means the project's before the current folder's, one that starts with `./` or `../` the other way round.
   */
  // @tg: implements:: [[openspec:tg-context#Target paths]]
  // @tg: implements:: [[openspec:tg-impact#Target paths]]
  relativePath(path: string, cwd: string = this.root): string | null {
    if (!path) return null;
    const bases = /^\.\.?(?:[\\/]|$)/.test(path) ? [cwd, this.root] : [this.root, cwd];
    for (const base of bases) {
      const full = resolve(base, path);
      const rel = relative(this.root, full);
      // Another drive on Windows gives an absolute path, anything else outside the project one that starts with `..`.
      if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`) || !existsSync(full)) continue;
      return rel.split(sep).join('/') || '.';
    }
    return null;
  }

  /** Read a project-relative file; null when unreadable. */
  text(rel: string): string | null {
    if (!this.textCache.has(rel)) {
      let t: string | null = null;
      try {
        t = readFileSync(join(this.root, rel), 'utf8');
      } catch {
        t = null;
      }
      this.textCache.set(rel, t);
    }
    return this.textCache.get(rel) ?? null;
  }

  /**
   * Read `text` for a project file instead of what is on disk, for checking an edit before it is written. A docs
   * file that does not exist yet joins the docs listing.
   */
  overlay(rel: string, text: string): void {
    this.textCache.set(rel, text);
    this.annCache = null;
    const prefix = `${this.latDirName}/`;
    if (rel.startsWith(prefix) && !this.latEntries().includes(rel.slice(prefix.length))) this.latEntriesCache = [...this.latEntries(), rel.slice(prefix.length)].sort();
    this.indexCache = null;
  }

  /** Files under the docs folder, relative to it, sorted. */
  latEntries(): string[] {
    return (this.latEntriesCache ??= walkProject(this.latDir).sort());
  }

  mdFiles(): string[] {
    return this.latEntries().filter((e) => e.endsWith('.md')).map((e) => `${this.latDirName}/${e}`);
  }

  index(): LatIndex {
    if (!this.indexCache) {
      this.indexCache = new LatIndex(this.mdFiles().map((path) => ({ path, text: this.text(path) ?? '' })));
      // Notes are found by locate, section and search; they are never checked as lat.md files.
      this.indexCache.setNotes(this.noteInputs());
    }
    return this.indexCache;
  }

  /** The committed `.tg/config.json`, or the empty config when it is missing or broken (`error` says which). */
  config(): CheckedConfig {
    return (this.configCache ??= readConfig(this.root));
  }

  /**
   * Markdown and `.adoc` files outside the docs folders that match a `notes` entry of the config: read as notes,
   * never as code. An entry is a glob or a folder, `!` takes files back out, and the last match wins. Schema notes
   * and templates are never notes.
   */
  // @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
  // @tg: implements:: [[openspec:tg-cli#Markdown notes outside the docs folder]] {confidence: partial}
  noteFiles(): string[] {
    if (!this.noteCache) {
      const globs = this.config().config.notes;
      if (!globs.length) return (this.noteCache = []);
      const rules = compileIgnore(globs.flatMap(noteRules).join('\n'));
      const skip = [...DOCS_DIRS.map((d) => `${d}/`), this.schemaFolder(), resolveTemplatesFolder(this.root, undefined).folder];
      this.noteCache = walkProject(this.root).filter((e) => /\.(md|adoc)$/i.test(e) && !skip.some((d) => e.startsWith(d)) && rules.test(e, false) === true);
    }
    return this.noteCache;
  }

  /** The notes with their text, for the graph. */
  noteInputs(): { path: string; text: string }[] {
    return this.noteFiles().map((path) => ({ path, text: this.text(path) ?? '' }));
  }

  /** `.adoc` files under the docs folder: they are not lat.md sections, and `tg check` says so. */
  latAdocFiles(): string[] {
    return this.latEntries().filter((e) => e.toLowerCase().endsWith('.adoc')).map((e) => `${this.latDirName}/${e}`);
  }

  /**
   * Requirements of every spec framework the project uses (OpenSpec specs and
   * active changes, Spec Kit features, Kiro specs, BMAD PRD and stories, GSD
   * requirements, ADRs); null when it uses none.
   */
  // @tg: implements:: [[openspec:spec-frameworks#Framework detection]]
  specIndex(): SpecIndex | null {
    if (this.specCache === undefined) {
      const used = detectSpecs(this.root);
      if (!used.length) return (this.specCache = null);
      this.specCache = new SpecIndex(used.flatMap((id) => specFiles(this.root, id)).flatMap((f) => {
        const text = this.text(f.path);
        return text === null ? [] : [{ ...f, text }];
      }));
    }
    return this.specCache;
  }

  /** Paths of the spec files `specIndex` reads. */
  specPaths(): string[] {
    return detectSpecs(this.root).flatMap((id) => specFiles(this.root, id)).map((f) => f.path);
  }

  /** The files read so far, whether they exist or not. */
  filesRead(): ReadonlySet<string> {
    return new Set(this.textCache.keys());
  }

  /** Forget the text of every file but these, so that it is read again. */
  keepTexts(files: ReadonlySet<string>): void {
    for (const f of this.textCache.keys()) if (!files.has(f)) this.textCache.delete(f);
  }

  /** The schema folder, with a trailing slash: the constructor's, else `schemaFolder` in `.tg/config.json`, else `Types/`. */
  schemaFolder(): string {
    return (this.schemaFolderValue ??= resolveSchemaFolder(this.root, undefined).folder);
  }

  /** The ontology declared by the schema notes directly in the schema folder (empty when there are none). */
  schemas(): SchemaSet {
    if (!this.schemaCache) {
      const folder = this.schemaFolder();
      const dir = join(this.root, folder);
      const names = existsSync(dir) && statSync(dir).isDirectory() ? readdirSync(dir).filter((f) => f.endsWith('.md') && statSync(join(dir, f)).isFile()).sort() : [];
      this.schemaCache = schemaSetFromNotes(
        names.map((f) => {
          const path = `${folder}${f}`;
          const { yaml } = splitFrontmatter(this.text(path) ?? '');
          let fm: Record<string, unknown> | null = null;
          try {
            const v: unknown = yaml === null ? null : parseYaml(yaml);
            if (v && typeof v === 'object' && !Array.isArray(v)) fm = v as Record<string, unknown>;
          } catch {
            fm = null;
          }
          return readSchemaNote(path, fm);
        }),
      );
    }
    return this.schemaCache;
  }

  /** Spec frameworks the project uses, judged by their folders. */
  specFrameworks(): SpecFrameworkId[] {
    return detectSpecs(this.root);
  }

  /** Source files outside the docs folder: no markdown or AsciiDoc, no `.claude/`, no nested projects that have their own docs folder. */
  sourceFiles(): string[] {
    if (!this.sourceCache) {
      const all = walkProject(this.root);
      const nested = new Set<string>();
      for (const e of all) {
        for (const d of DOCS_DIRS) {
          const i = e.indexOf(`/${d}/`);
          if (i !== -1) nested.add(e.slice(0, i + 1));
        }
      }
      // Both docs folders are skipped: an unused `tg.md/` next to `lat.md/` is docs, not code.
      this.sourceCache = all.filter((e) => !e.endsWith('.md') && !e.toLowerCase().endsWith('.adoc') && !DOCS_DIRS.some((d) => e.startsWith(`${d}/`)) && !e.startsWith('.claude/') && ![...nested].some((p) => e.startsWith(p)));
    }
    return this.sourceCache;
  }

  annotations(): { annotations: Annotation[]; diagnostics: Diagnostic[] } {
    if (!this.annCache) {
      const annotations: Annotation[] = [];
      const diagnostics: Diagnostic[] = [];
      for (const f of this.sourceFiles()) {
        let size = 0;
        try {
          size = statSync(join(this.root, f)).size;
        } catch {
          continue;
        }
        if (size > MAX_SOURCE_BYTES) continue;
        const t = this.text(f);
        if (t === null || t.includes('\0')) continue;
        const r = scanAnnotations(f, t);
        annotations.push(...r.annotations);
        diagnostics.push(...r.diagnostics);
      }
      this.annCache = { annotations, diagnostics };
    }
    return this.annCache;
  }

  /** Source files with their text, for the code layer. */
  codeSources(): { path: string; text: string }[] {
    return this.sourceFiles().flatMap((path) => {
      const text = this.text(path);
      return text === null || text.length > MAX_SOURCE_BYTES || text.includes('\0') ? [] : [{ path, text }];
    });
  }

  /** Error text for a source link whose file or symbol does not exist; null when fine or not judgeable. */
  checkSourceLink(file: string, symbol: string | null): string | null {
    if (!existsSync(join(this.root, file))) return `file "${file}" not found`;
    if (!symbol) return null;
    const r = lookupSymbol(file, this.text(file), symbol);
    return r.status === 'absent' ? `symbol "${symbol}" not found in "${file}"` : null;
  }
}

/** The ignore-style rules of one `notes` entry: the glob itself, and everything below it when it names a folder. */
function noteRules(entry: string): string[] {
  const negate = entry.startsWith('!') ? '!' : '';
  const path = entry.slice(negate.length).trim().replace(/^\.\//, '');
  const folder = path.replace(/^\/+|\/+$/g, '');
  return folder ? [`${negate}${path}`, `${negate}/${folder}/**`] : [];
}

/** File counts by extension, for the "Scanned" line. */
export function countByExt(paths: string[]): Record<string, number> {
  const stats: Record<string, number> = {};
  for (const p of paths) {
    const base = p.slice(p.lastIndexOf('/') + 1);
    const i = base.lastIndexOf('.');
    const ext = i <= 0 ? '(no ext)' : base.slice(i);
    stats[ext] = (stats[ext] ?? 0) + 1;
  }
  return stats;
}
