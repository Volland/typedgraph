import { concreteTypes, findLuhmannParent, isSchemaPath, luhmannRule, luhmannTypes, normalizeFolder, planNewNote, scaffoldSchemaNote, splitFrontmatter, templatePath, type Diagnostic, type LuhmannParent, type TypeSchema } from '@typedgraph/core';
import { exportOwl, importOwl, type OwlImport, type OwlLoss } from '@typedgraph/core/src/owl.js';
import { exportShacl, importShacl, planImport, type ExistingNote, type ImportPlan, type ShaclImport } from '@typedgraph/core/src/shacl.js';
import { App, getIcon, Menu, Modal, Notice, normalizePath, Setting, SuggestModal, TFile, TFolder } from 'obsidian';
import type ObsigraphPlugin from './main';

const BAD_NAME = /[\\/:*?"<>|#^[\]]/;

/** Ask for a single line of text. */
class PromptModal extends Modal {
  private value = '';

  constructor(
    app: App,
    private readonly title: string,
    private readonly onSubmit: (value: string) => void,
    private readonly initial = '',
    private readonly action = 'Create',
  ) {
    super(app);
    this.value = initial;
  }

  onOpen(): void {
    this.titleEl.setText(this.title);
    const submit = () => {
      const v = this.value.trim();
      if (!v) return;
      this.close();
      this.onSubmit(v);
    };
    new Setting(this.contentEl)
      .addText((t) => {
        t.inputEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') submit();
        });
        t.setValue(this.initial).onChange((v) => (this.value = v));
        window.setTimeout(() => t.inputEl.focus(), 0);
      })
      .addButton((b) => b.setButtonText(this.action).setCta().onClick(submit));
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

class TypeSuggestModal extends SuggestModal<TypeSchema> {
  constructor(
    app: App,
    private readonly types: TypeSchema[],
    private readonly onPick: (t: TypeSchema) => void,
  ) {
    super(app);
    this.setPlaceholder('Choose a type');
  }
  getSuggestions(query: string): TypeSchema[] {
    const q = query.toLowerCase();
    // A type is found by its name or by any of its aliases.
    return this.types.filter((t) => [t.type, ...(t.aliases ?? [])].some((n) => n.toLowerCase().includes(q)));
  }
  renderSuggestion(t: TypeSchema, el: HTMLElement): void {
    el.createDiv({ text: t.aliases?.length ? `${t.type} (${t.aliases.join(', ')})` : t.type });
    const ids = t.ids.map((r) => `${r.kind}${r.auto ? '' : ' on request'}`).join(', ');
    el.createEl('small', { text: [t.properties.map((p) => p.name).join(', ') || 'no declared properties', ids && `ids: ${ids}`].filter(Boolean).join(' · '), cls: 'obsigraph-muted' });
  }
  onChooseSuggestion(t: TypeSchema): void {
    this.onPick(t);
  }
}

/** Lists graph diagnostics grouped by note; clicking one opens the note at its line. */
export class DiagnosticsModal extends Modal {
  constructor(
    app: App,
    private readonly diagnostics: Diagnostic[],
    private readonly openAt: (path: string, line: number) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(`Typed Graph diagnostics (${this.diagnostics.length})`);
    if (this.diagnostics.length === 0) {
      this.contentEl.createDiv({ text: 'No issues found.', cls: 'obsigraph-status' });
      return;
    }
    const byPath = new Map<string, Diagnostic[]>();
    for (const d of this.diagnostics) {
      const k = d.path ?? '(unknown)';
      byPath.set(k, [...(byPath.get(k) ?? []), d]);
    }
    for (const [path, list] of [...byPath].sort(([a], [b]) => a.localeCompare(b))) {
      this.contentEl.createEl('h4', { text: path });
      const ul = this.contentEl.createEl('ul', { cls: 'obsigraph-diagnostics' });
      for (const d of list.sort((a, b) => a.line - b.line)) {
        const li = ul.createEl('li');
        const a = li.createEl('a', { text: `Line ${d.line + 1}: ${d.message}`, href: '#' });
        a.addEventListener('click', (e) => {
          e.preventDefault();
          this.close();
          this.openAt(path, d.line);
        });
      }
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

// @lat: [[graph-model#Schema notes]]
export function registerSchemaCommands(plugin: ObsigraphPlugin): void {
  const { app } = plugin;

  plugin.addCommand({
    id: 'create-note-from-type',
    name: 'New typed note',
    callback: () => askType(plugin),
  });

  plugin.addCommand({
    id: 'new-luhmann-child-note',
    name: 'New child note (Luhmann id)',
    callback: () => newLuhmannNote(plugin, 'child'),
  });

  plugin.addCommand({
    id: 'new-luhmann-sibling-note',
    name: 'New sibling note (Luhmann id)',
    callback: () => newLuhmannNote(plugin, 'sibling'),
  });

  plugin.addCommand({
    id: 'new-luhmann-root-note',
    name: 'New top-level note (next Luhmann number)',
    callback: () => {
      const types = luhmannTypes(plugin.index.schemas());
      if (types.length === 0) return void new Notice('No type has a Luhmann id rule (`id: {kind: luhmann}`).');
      const start = (schema: TypeSchema) => new PromptModal(app, `New ${schema.type}`, (title) => void createFromType(plugin, schema, title, { luhmann: true })).open();
      if (types.length === 1) start(types[0]!);
      else new TypeSuggestModal(app, types, start).open();
    },
  });

  plugin.addRibbonIcon('file-plus', 'New typed note', (evt) => showNewNoteMenu(plugin, evt));

  // Folders offer a typed note in place; notes with a Luhmann id offer a child and a sibling.
  plugin.registerEvent(
    app.workspace.on('file-menu', (menu, file) => {
      if (file instanceof TFolder) {
        menu.addItem((i) => i.setTitle('New typed note here').setIcon('file-plus').onClick(() => askType(plugin, file.isRoot() ? '' : `${file.path}/`)));
      } else if (file instanceof TFile && (file.extension === 'md' || file.extension === 'adoc') && findLuhmannParent(plugin.index.graph, plugin.index.schemas(), file.path)) {
        menu.addItem((i) => i.setTitle('New child note (Luhmann id)').setIcon('corner-down-right').onClick(() => newLuhmannNote(plugin, 'child', file.path)));
        menu.addItem((i) => i.setTitle('New sibling note (Luhmann id)').setIcon('arrow-down').onClick(() => newLuhmannNote(plugin, 'sibling', file.path)));
      }
    }),
  );

  plugin.addCommand({
    id: 'create-schema-note',
    name: 'Create schema note',
    callback: () => {
      new PromptModal(app, 'New type name', (name) => void (async () => {
        const folder = normalizeFolder(plugin.settings.schemaFolder);
        if (!folder) {
          new Notice('Set a schema folder in the plugin settings first.');
          return;
        }
        if (!(await ensureFolder(app, folder))) return;
        await createNote(app, `${folder}${name}.md`, scaffoldSchemaNote(), name);
      })()).open();
    },
  });

  plugin.addCommand({
    id: 'export-schemas-shacl',
    name: 'Export schemas as SHACL',
    callback: () => new PromptModal(app, 'Write SHACL shapes to', (path) => void exportSchemas(plugin, path), 'shapes.ttl', 'Export').open(),
  });

  plugin.addCommand({
    id: 'export-schemas-owl',
    name: 'Export schemas as OWL',
    callback: () => new PromptModal(app, 'Write the OWL ontology to', (path) => void exportOntology(plugin, path), 'ontology.ttl', 'Export').open(),
  });

  plugin.addCommand({
    id: 'import-shacl-shapes',
    name: 'Import SHACL shapes',
    callback: () =>
      new PromptModal(app, 'Import SHACL shapes from (Turtle file in the vault)', (path) => {
        new LayoutModal(app, (layout) => {
          if (layout !== 'single') void importShapes(plugin, path, layout);
          else new PromptModal(app, 'Note for all imported types', (into) => void importShapes(plugin, path, layout, into), 'Shapes', 'Import').open();
        }).open();
      }, 'shapes.ttl', 'Next').open(),
  });

  plugin.addCommand({
    id: 'import-owl-ontology',
    name: 'Import OWL ontology',
    callback: () =>
      new PromptModal(app, 'Import an OWL ontology from (Turtle file in the vault)', (path) => {
        new LayoutModal(app, (layout) => {
          if (layout !== 'single') void importShapes(plugin, path, layout, undefined, 'owl');
          else new PromptModal(app, 'Note for all imported types', (into) => void importShapes(plugin, path, layout, into, 'owl'), 'Ontology', 'Import').open();
        }).open();
      }, 'ontology.ttl', 'Next').open(),
  });

  plugin.addCommand({
    id: 'show-diagnostics',
    name: 'Show diagnostics',
    callback: () => new DiagnosticsModal(app, plugin.index.diagnostics(), (p, line) => plugin.openNoteAt(p, line)).open(),
  });
}

type Layout = 'auto' | 'per-type' | 'single';

class LayoutModal extends SuggestModal<{ layout: Layout; label: string; hint: string }> {
  constructor(
    app: App,
    private readonly onPick: (layout: Layout) => void,
  ) {
    super(app);
    this.setPlaceholder('Where should imported types go?');
  }
  getSuggestions(): { layout: Layout; label: string; hint: string }[] {
    return [
      { layout: 'auto', label: 'As exported', hint: 'the notes recorded in the file, else one note per type' },
      { layout: 'per-type', label: 'One note per type', hint: 'Types/Person.md, Types/Company.md, ...' },
      { layout: 'single', label: 'A single note', hint: 'every type under schemas: in one note' },
    ];
  }
  renderSuggestion(o: { label: string; hint: string }, el: HTMLElement): void {
    el.createDiv({ text: o.label });
    el.createEl('small', { text: o.hint, cls: 'obsigraph-muted' });
  }
  onChooseSuggestion(o: { layout: Layout }): void {
    this.onPick(o.layout);
  }
}

/** Shows what an import changed and what it dropped (SHACL) or could not map (OWL). */
class ImportReportModal extends Modal {
  constructor(
    app: App,
    private readonly imp: ShaclImport | OwlImport,
    private readonly plan: ImportPlan,
  ) {
    super(app);
  }
  onOpen(): void {
    const { imp, plan } = this;
    this.titleEl.setText(`Imported ${imp.types.length} types and ${imp.edgeTypes.length} edge types`);
    const list = (heading: string, items: string[]) => {
      if (!items.length) return;
      this.contentEl.createEl('h4', { text: heading });
      const ul = this.contentEl.createEl('ul');
      for (const i of items) ul.createEl('li', { text: i });
    };
    list('Changed notes', plan.writes.map((w) => `${w.created ? 'Created' : 'Updated'} ${w.path}`));
    list('Unchanged', plan.unchanged);
    list('Not changed', plan.conflicts.map((c) => c.message.replace('--force', 'the CLI with --force')));
    list('Not kept by this layout', plan.warnings);
    const lost = 'losses' in imp ? imp.losses.map((l) => `${l.subject}: ${l.message}`) : imp.dropped.map((d) => `${d.shape}: ${d.construct}`);
    list('losses' in imp ? 'Not imported (no TGS counterpart)' : 'Dropped (outside the TGS subset)', lost);
    if (!lost.length) this.contentEl.createDiv({ text: 'Everything in the file was imported.', cls: 'obsigraph-status' });
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Shows what an OWL export could not express. */
class LossReportModal extends Modal {
  constructor(
    app: App,
    private readonly title: string,
    private readonly losses: OwlLoss[],
  ) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(this.title);
    if (!this.losses.length) {
      this.contentEl.createDiv({ text: 'Everything was expressed in OWL.', cls: 'obsigraph-status' });
      return;
    }
    this.contentEl.createEl('h4', { text: 'Not expressed in OWL' });
    const ul = this.contentEl.createEl('ul');
    for (const l of this.losses) ul.createEl('li', { text: `${l.subject}: ${l.message}` });
    this.contentEl.createEl('small', { text: 'Validation stays with the plugin and the SHACL export; OWL describes meaning, not checks.', cls: 'obsigraph-muted' });
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** Schema notes with their text and cached frontmatter. */
async function schemaNotes(plugin: ObsigraphPlugin): Promise<ExistingNote[]> {
  const { app } = plugin;
  const folder = normalizeFolder(plugin.settings.schemaFolder);
  const files = app.vault.getMarkdownFiles().filter((f) => isSchemaPath(f.path, folder));
  return Promise.all(files.map(async (f) => ({ path: f.path, text: await app.vault.cachedRead(f), frontmatter: app.metadataCache.getFileCache(f)?.frontmatter ?? null })));
}

// @tg: implements:: [[rdf#Commands]] {since: "2026-10-06"}
// @lat: [[rdf#Commands]]
async function exportSchemas(plugin: ObsigraphPlugin, path: string): Promise<void> {
  const { app } = plugin;
  const set = plugin.index.schemas();
  const bodies = new Map((await schemaNotes(plugin)).map((n) => [n.path, splitFrontmatter(n.text).body]));
  const target = normalizePath(path);
  await app.vault.adapter.write(target, exportShacl(set, { base: plugin.settings.schemaBaseIri, body: (p) => bodies.get(p) ?? null }));
  new Notice(`Exported ${set.schemas.size} types and ${set.edgeTypes.size} edge types to ${target}.`);
}

// @tg: implements:: [[owl#Export]] {since: "2026-11-26"}
// @lat: [[owl#Export]]
// @tg: implements:: [[openspec:owl-export#Loss report]] {reviewed: "fp:173188a547a6"}
async function exportOntology(plugin: ObsigraphPlugin, path: string): Promise<void> {
  const { app } = plugin;
  const set = plugin.index.schemas();
  const bodies = new Map((await schemaNotes(plugin)).map((n) => [n.path, splitFrontmatter(n.text).body]));
  const target = normalizePath(path);
  const folder = normalizeFolder(plugin.settings.schemaFolder);
  const { schemaBaseIri, owlOntologyIri, owlVersionIri } = plugin.settings;
  const owl = exportOwl(set, { base: schemaBaseIri, ontologyIri: owlOntologyIri || undefined, versionIri: owlVersionIri || undefined, label: folder.replace(/\/$/, '') || undefined, body: (p) => bodies.get(p) ?? null });
  await app.vault.adapter.write(target, owl.turtle);
  new LossReportModal(app, `Exported ${set.schemas.size} types and ${set.edgeTypes.size} edge types to ${target}`, owl.losses).open();
}

// @tg: implements:: [[rdf#Commands]] {since: "2026-10-06"}
// @lat: [[rdf#Commands]]
// @tg: implements:: [[owl#Import]] {since: "2026-12-11"}
async function importShapes(plugin: ObsigraphPlugin, path: string, layout: Layout, into?: string, format: 'shacl' | 'owl' = 'shacl'): Promise<void> {
  const { app } = plugin;
  const source = normalizePath(path);
  if (!(await app.vault.adapter.exists(source))) {
    new Notice(`${source} does not exist.`);
    return;
  }
  let imp: ShaclImport | OwlImport;
  try {
    const text = await app.vault.adapter.read(source);
    imp = format === 'owl' ? importOwl(text, { base: plugin.settings.schemaBaseIri }) : importShacl(text, { base: plugin.settings.schemaBaseIri });
  } catch (e) {
    new Notice(`Cannot read ${source} as Turtle: ${(e as Error).message}`);
    return;
  }
  const folder = normalizeFolder(plugin.settings.schemaFolder);
  if (!folder) {
    new Notice('Set a schema folder in the plugin settings first.');
    return;
  }
  const plan = planImport(imp, await schemaNotes(plugin), { folder, layout, into });
  if (plan.writes.length && !(await ensureFolder(app, folder))) return;
  for (const w of plan.writes) {
    const file = app.vault.getAbstractFileByPath(w.path);
    if (file instanceof TFile) await app.vault.modify(file, w.text);
    else await app.vault.create(w.path, w.text);
  }
  new ImportReportModal(app, imp, plan).open();
}

/** Body of a markdown file without its frontmatter, or null when it does not exist. */
async function bodyOf(app: App, path: string | null): Promise<string | null> {
  const file = path ? app.vault.getAbstractFileByPath(path) : null;
  return file instanceof TFile ? splitFrontmatter(await app.vault.cachedRead(file)).body : null;
}

/** Choose a type from every schema note, then ask for a title. */
function askType(plugin: ObsigraphPlugin, folder?: string): void {
  const types = typesOf(plugin);
  if (types.length === 0) return;
  new TypeSuggestModal(plugin.app, types, (schema) => askTitle(plugin, schema, folder)).open();
}

/** Types a note can be created as: abstract types are only for inheritance. */
// @tg: implements:: [[openspec:typed-note-creation#Abstract types are not offered]]
function typesOf(plugin: ObsigraphPlugin): TypeSchema[] {
  const types = concreteTypes(plugin.index.schemas()).sort((a, b) => a.type.localeCompare(b.type));
  if (types.length === 0) new Notice(`No schema notes found in ${normalizeFolder(plugin.settings.schemaFolder) || 'the schema folder'}.`);
  return types;
}

function askTitle(plugin: ObsigraphPlugin, schema: TypeSchema, folder?: string): void {
  new PromptModal(plugin.app, `New ${schema.type}`, (title) => void createFromType(plugin, schema, title, { folder })).open();
}

/** A menu with one entry per type, at the mouse position of the click that opened it. */
function showNewNoteMenu(plugin: ObsigraphPlugin, evt: MouseEvent): void {
  const types = typesOf(plugin);
  if (types.length === 0) return;
  const menu = new Menu();
  for (const t of types) {
    const icon = typeof t.style?.icon === 'string' && getIcon(t.style.icon) ? t.style.icon : 'file-plus';
    menu.addItem((i) => i.setTitle(`New ${t.type}`).setIcon(icon).onClick(() => askTitle(plugin, t)));
  }
  menu.showAtMouseEvent(evt);
}

/** Ask for a title, then create a child or sibling of a note that has a Luhmann id (the active note by default). */
function newLuhmannNote(plugin: ObsigraphPlugin, placement: 'child' | 'sibling', path?: string): void {
  const from = path ?? plugin.app.workspace.getActiveFile()?.path;
  const set = plugin.index.schemas();
  const parent = from ? findLuhmannParent(plugin.index.graph, set, from) : null;
  const schema = parent ? set.schemas.get(parent.type) : undefined;
  if (!parent || !schema) {
    new Notice('The note has no Luhmann id. Open a note whose type declares `id: {kind: luhmann, property: ...}` and has a value for it.');
    return;
  }
  const folder = parent.path.includes('/') ? `${parent.path.slice(0, parent.path.lastIndexOf('/'))}/` : '';
  new PromptModal(plugin.app, `New ${placement} of ${parent.title} (${parent.id})`, (title) => void createFromType(plugin, schema, title, { folder, parent: { ...parent, placement } })).open();
}

// @lat: [[graph-model#Schema notes]]
// @tg: implements:: [[openspec:schema-notes#Create a note from a type]]
async function createFromType(
  plugin: ObsigraphPlugin,
  schema: TypeSchema,
  title: string,
  opts: { folder?: string; parent?: LuhmannParent & { placement: 'child' | 'sibling' }; luhmann?: boolean } = {},
): Promise<void> {
  const { app } = plugin;
  let linkedBody: string | null = null;
  let linked: string | null = null;
  if (schema.template) {
    const resolve = (link: string, from: string) => app.metadataCache.getFirstLinkpathDest(link, from)?.path ?? null;
    linked = templatePath(schema.template, schema.templateNote ?? schema.path, resolve);
    linkedBody = await bodyOf(app, linked);
    if (linkedBody === null) new Notice(`Template ${schema.template} for ${schema.type} was not found; using the next template source.`);
  }
  if (opts.luhmann && !luhmannRule(schema)) opts = { ...opts, luhmann: false };
  const plan = planNewNote({ schema, title, linkedBody, templatePath: linked, schemaBody: (await bodyOf(app, schema.templateNote ?? schema.path)) ?? '', graph: plugin.index.graph, parent: opts.parent, luhmann: opts.luhmann });
  let dir = opts.folder;
  if (dir === undefined) {
    const parent = app.fileManager.getNewFileParent(app.workspace.getActiveFile()?.path ?? '');
    dir = parent.isRoot() ? '' : `${parent.path}/`;
  }
  await createNote(app, `${dir}${plan.fileName}`, plan.content, title);
}

/** Create a note, refusing to overwrite an existing one. */
async function createNote(app: App, path: string, content: string, name: string): Promise<void> {
  if (BAD_NAME.test(name)) {
    new Notice(`"${name}" contains characters that are not allowed in note names.`);
    return;
  }
  const target = normalizePath(path);
  if (app.vault.getAbstractFileByPath(target)) {
    new Notice(`${target} already exists; nothing was changed.`);
    return;
  }
  const file = await app.vault.create(target, content);
  await app.workspace.getLeaf(false).openFile(file);
}

async function ensureFolder(app: App, folder: string): Promise<boolean> {
  const path = normalizePath(folder);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing) {
    if (existing instanceof TFile) {
      new Notice(`${path} is a file, not a folder.`);
      return false;
    }
    return true;
  }
  await app.vault.createFolder(path);
  return true;
}
