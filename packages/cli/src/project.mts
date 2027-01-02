import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileSelection, LatIndex, lookupSymbol, readSchemaNote, scanAnnotations, schemaSetFromNotes, SpecIndex, splitFrontmatter, type Annotation, type Diagnostic, type SchemaSet, type SpecFrameworkId, type CheckedConfig } from '@typedgraph/core';
import { parse as parseYaml } from 'yaml';
import { detectSpecs, specFiles } from './specs.mjs';
import { readConfig, resolveSchemaFolder, resolveTemplatesFolder } from './config.mjs';
import { DEFAULT_CODE_EXCLUDE, DEFAULT_EXCLUDE, Exclusion, isDocsFile } from './exclude.mjs';
import { globMatcher } from './globs.mjs';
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
  private codeMatcher: ((path: string) => boolean) | null = null;
  private codeExclusionCache: Exclusion | null = null;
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
   * Markdown and `.adoc` files outside the docs folders that match a `notes` entry of the config, and `.mdx` files that
   * match one ending in `.mdx`: read as notes. An entry is a file, folder or glob, `!` takes files back out, and the
   * last match wins. Schema notes, templates and what `notes.exclude` leaves out are never notes.
   */
  // @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]] {confidence: partial}
  // @tg: implements:: [[openspec:tg-cli#Markdown notes outside the docs folder]] {confidence: partial}
  // @tg: implements:: [[openspec:tg-cli#MDX notes]]
  noteFiles(): string[] {
    if (!this.noteCache) {
      const { include: globs = [], exclude = DEFAULT_EXCLUDE, useGitignore } = fileSelection(this.config().config.notes);
      if (!globs.length) return (this.noteCache = []);
      const matches = globMatcher(globs);
      const matchesMdx = globMatcher(globs, (glob) => /\.mdx$/i.test(glob));
      const skip = [...DOCS_DIRS.map((d) => `${d}/`), this.schemaFolder(), resolveTemplatesFolder(this.root, undefined).folder];
      this.noteCache = walkProject(this.root, new Exclusion(this.root, exclude, useGitignore)).filter((e) => /\.(mdx?|adoc)$/i.test(e) && !skip.some((d) => e.startsWith(d)) && (/\.mdx$/i.test(e) ? matchesMdx(e) : matches(e)));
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

  /**
   * Whether tg reads a path as code, judged by the path alone, so also for a deleted file: matched by the `code`
   * entries when the config has them, and not left out by its `exclude`.
   */
  // @tg: implements:: [[openspec:tg-cli#Code files setting]] {confidence: partial}
  isCodePath(path: string): boolean {
    return this.isCodeEntry(path) && !this.codeExclusion().excludes(path);
  }

  /** {@link isCodePath} before the patterns of `exclude`, which a walk has already applied. */
  private isCodeEntry(path: string): boolean {
    const { include, exclude } = fileSelection(this.config().config.code);
    if (!exclude && isDocsFile(path)) return false;
    if (include) this.codeMatcher ??= globMatcher(include);
    return this.codeMatcher?.(path) ?? true;
  }

  /** What `code` leaves out: by default also Markdown, AsciiDoc and the docs folders, whose annotations are examples. */
  private codeExclusion(): Exclusion {
    if (!this.codeExclusionCache) {
      const { exclude = DEFAULT_CODE_EXCLUDE, useGitignore } = fileSelection(this.config().config.code);
      this.codeExclusionCache = new Exclusion(this.root, exclude, useGitignore);
    }
    return this.codeExclusionCache;
  }

  /** The files read as code: what `code` matches and its `exclude` leaves in, without nested projects that have their own docs folder. */
  // @tg: implements:: [[openspec:tg-cli#Code files setting]]
  sourceFiles(): string[] {
    if (!this.sourceCache) {
      const { exclude, useGitignore } = fileSelection(this.config().config.code);
      const nested = new Set<string>();
      // The default `exclude` hides the docs folders; one of the project's own may open folders that hold other projects.
      for (const e of walkProject(this.root, new Exclusion(this.root, exclude && [], useGitignore))) {
        for (const d of DOCS_DIRS) {
          const i = e.indexOf(`/${d}/`);
          if (i !== -1) nested.add(e.slice(0, i + 1));
        }
      }
      this.sourceCache = walkProject(this.root, this.codeExclusion()).filter((e) => this.isCodeEntry(e) && ![...nested].some((p) => e.startsWith(p)));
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
