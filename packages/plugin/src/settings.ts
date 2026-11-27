import { AbstractInputSuggest, App, PluginSettingTab, Setting, type SettingDefinitionItem, type TextComponent, type TFolder } from 'obsidian';
import type ObsigraphPlugin from './main';
import { DEFAULT_BASE_IRI, DEFAULT_INVERSE_HEADING, DEFAULT_MAX_PATH_DEPTH, DEFAULT_SCHEMA_FOLDER, type CodeMode, type DeletionPolicy, type EdgeStyle, type InversePlacement, type NodeStyle, type SourceOfTruth } from '@obsigraph/core';
import { parseEdgeStyles, parseTypeStyles } from './render/styles';

export interface ObsigraphSettings {
  /** Above this many nodes plus edges, graph results fall back to a table. */
  maxElements: number;
  /** Delay before visible blocks re-run after a vault change. */
  refreshDebounceMs: number;
  /** Per-type node styles keyed by type label (third in style precedence). */
  typeStyles: Record<string, NodeStyle>;
  /** Per-edge-type styles keyed by edge type (third in style precedence). */
  edgeStyles: Record<string, EdgeStyle>;
  /** Folder whose notes declare type schemas. */
  schemaFolder: string;
  /** Keep the schema folder and `schemaFolder` in the vault's `.tg/config.json` (the tg CLI's config) in step, both ways. */
  syncTgConfig: boolean;
  /** Base IRI for schema declarations without a `uri`, used by SHACL export and import. */
  schemaBaseIri: string;
  /** Show the diagnostics count in the status bar. */
  showDiagnostics: boolean;
  /** Depth cap for unbounded variable-length relationships. */
  maxPathDepth: number;
  /** Engine for blocks without a `backend` option. */
  defaultBackend: 'builtin' | 'ladybug';
  /** Typed Graph sidecar base URL, e.g. http://127.0.0.1:8765. */
  sidecarUrl: string;
  sidecarToken: string;
  /** Read links in frontmatter properties as edges typed by the property name. */
  frontmatterEdges: boolean;
  /** Index `.adoc` files as notes beside Markdown. */
  asciidoc: boolean;
  /** Read plain links in prose as untyped `links_to` edges. */
  linkEdges: boolean;
  /** Derived code layer: off, annotated symbols only, or every symbol. */
  codeMode: CodeMode;
  /** Vault folder scanned for source files; empty means the whole vault. */
  codeRoot: string;
  /** Folders whose notes are indexed, one per line; empty means the whole vault. */
  indexFolders: string;
  /** Folders whose notes are never indexed, one per line. */
  excludeFolders: string;
  /** Also leave out what Obsidian's "Excluded files" option hides. */
  obsidianExcluded: boolean;
  /** Write the missing end of inverse and symmetric edges when a note is saved. */
  inverseOnSave: boolean;
  /** Where a missing end is written: under a heading, at the end of the note, or in frontmatter. */
  inversePlacement: InversePlacement;
  /** Heading for the `heading` placement. */
  inverseHeading: string;
  /** Whose properties are kept when the two ends of an edge differ. */
  inversePropertyWinner: SourceOfTruth;
  /** `keep` completes every lone end; `declared` or `last-edited` mirror deletions, judged by that end. */
  inverseDeletionWinner: DeletionPolicy;
}

/** Settings that choose which notes are indexed; a change re-indexes the vault. */
export const SCOPE_KEYS = new Set(['indexFolders', 'excludeFolders', 'obsidianExcluded']);

export const DEFAULT_SETTINGS: ObsigraphSettings = {
  maxElements: 500,
  refreshDebounceMs: 300,
  typeStyles: {},
  edgeStyles: {},
  schemaFolder: DEFAULT_SCHEMA_FOLDER,
  syncTgConfig: false,
  schemaBaseIri: DEFAULT_BASE_IRI,
  showDiagnostics: true,
  maxPathDepth: DEFAULT_MAX_PATH_DEPTH,
  defaultBackend: 'builtin',
  sidecarUrl: '',
  sidecarToken: '',
  frontmatterEdges: false,
  asciidoc: true,
  linkEdges: false,
  codeMode: 'off',
  codeRoot: '',
  indexFolders: '',
  excludeFolders: '',
  obsidianExcluded: false,
  inverseOnSave: false,
  inversePlacement: 'heading',
  inverseHeading: DEFAULT_INVERSE_HEADING,
  inversePropertyWinner: 'declared',
  inverseDeletionWinner: 'keep',
};

/** The choices of the inverse-edge deletion setting, as in `tg inverses --deletion-winner`. */
const DELETION_OPTIONS = { keep: 'Keep lone ends', declared: 'Mirror deletions, judged by the declared end', 'last-edited': 'Mirror deletions, judged by the last edited note' };

const INVERSE_DESCS = {
  onSave: 'When a note is saved, write the missing end of its inverse and symmetric edges (as declared with inverseEdge) into the notes they point at. The "Write missing inverse edges" command does the same for the whole vault.',
  placement: 'Where a missing end goes in the other note: under the heading below (created at the end when missing), at the end of the note, or as a frontmatter link. Frontmatter links carry no properties and need "Frontmatter links as edges".',
  heading: 'Heading the missing ends are written under.',
  propertyWinner: 'When the two ends of an edge have different properties, whose are kept. Declared: the end written with the declared name (worksAt, not hasEmployee). Last edited: the end in the more recently modified note.',
  deletionWinner: 'What happens to a lone end, an edge written at one end only. Keep: its other end is always written. Declared: deletions are mirrored, so an end written with the inverse name lost its declared end and is removed, and one written with the declared name is completed. Last edited: deletions are mirrored, so an end is removed when the note at its other end changed after its own note.',
};

const SYNC_TG_CONFIG_DESC =
  "Keep the schema folder the same as schemaFolder in the vault's .tg/config.json, the tg command line's config: a change on either side is copied to the other. On for a new configuration when the vault has that file.";

const INDEX_FOLDERS_DESC = 'Only notes in these folders are indexed, one folder per line. Leave empty to index the whole vault. The schema folder is always indexed.';
const EXCLUDE_FOLDERS_DESC = 'Notes in these folders are not indexed, one folder per line. Links into them end at stub nodes, as links to missing notes do. Re-indexes the vault when changed.';
const OBSIDIAN_EXCLUDED_DESC = "Also leave out the files hidden by Obsidian's Files and links › Excluded files option. Re-indexes the vault when changed.";
const TYPE_STYLES_DESC = 'JSON keyed by type label: color, shape, icon (Lucide name) and label (property shown instead of the title). Example: {"Person": {"color": "#59a14f", "shape": "round-rectangle", "icon": "user"}}.';
const EDGE_STYLES_DESC = 'JSON keyed by edge type: color and line (solid, dashed, dotted). Negative edges are dashed red unless set here. Example: {"knows": {"color": "orange"}}.';

/** The legacy stand-in for a declarative `number` control: a text box that takes numbers. */
function numberInput(t: TextComponent, min: number, max: number): void {
  t.inputEl.type = 'number';
  t.inputEl.min = String(min);
  t.inputEl.max = String(max);
}

/** The legacy stand-in for a declarative `folder` control: suggests vault folders as you type. */
class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(
    private readonly vaultApp: App,
    inputEl: HTMLInputElement,
  ) {
    super(vaultApp, inputEl);
  }

  protected getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.vaultApp.vault.getAllFolders().filter((f) => f.path.toLowerCase().includes(q));
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }
}

// @tg: implements:: [[openspec:graph-model#Edge options as plugin settings]] {since: "2026-10-13"}
export class ObsigraphSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: ObsigraphPlugin,
  ) {
    super(app, plugin);
  }

  /** Settings for Obsidian before 1.13; mirrors getSettingDefinitions() heading for heading and setting for setting. */
  // @tg: implements:: [[openspec:graph-model#Legacy settings match the declarative settings]] {since: "2026-11-27"}
  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName('Queries').setHeading();

    new Setting(containerEl)
      .setName('Default query backend')
      .setDesc('Where blocks run unless they set a backend line. Built-in runs inside the app; the sidecar option runs full read queries on its graph database.')
      .addDropdown((d) =>
        d
          .addOptions({ builtin: 'Built-in', ladybug: 'Ladybug (sidecar)' })
          .setValue(this.plugin.settings.defaultBackend)
          .onChange(async (v) => {
            this.plugin.settings.defaultBackend = v === 'ladybug' ? 'ladybug' : 'builtin';
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName('Maximum graph elements')
      .setDesc('Graph results with more nodes plus edges than this are shown as a table instead.')
      .addText((t) => {
        numberInput(t, 1, 100000);
        t.setValue(String(this.plugin.settings.maxElements)).onChange(async (v) => {
          const n = Number(v);
          if (Number.isInteger(n) && n > 0) {
            this.plugin.settings.maxElements = n;
            await this.plugin.saveSettings();
          }
        });
      });

    new Setting(containerEl)
      .setName('Maximum path depth')
      .setDesc('Unbounded variable-length patterns stop at this many hops.')
      .addText((t) => {
        numberInput(t, 1, 50);
        t.setValue(String(this.plugin.settings.maxPathDepth)).onChange(async (v) => {
          const n = Number(v);
          if (Number.isInteger(n) && n > 0 && n <= 50) {
            this.plugin.settings.maxPathDepth = n;
            await this.plugin.saveSettings();
          }
        });
      });

    new Setting(containerEl)
      .setName('Refresh delay (ms)')
      .setDesc('How long query blocks wait after a vault change before re-running.')
      .addText((t) => {
        numberInput(t, 0, 60000);
        t.setValue(String(this.plugin.settings.refreshDebounceMs)).onChange(async (v) => {
          const n = Number(v);
          if (Number.isInteger(n) && n >= 0) {
            this.plugin.settings.refreshDebounceMs = n;
            await this.plugin.saveSettings();
          }
        });
      });

    new Setting(containerEl).setName('Code').setHeading();

    new Setting(containerEl)
      .setName('Code in the graph')
      .setDesc('Show source code as derived nodes. Annotated adds symbols carrying @lat or @tg comments and what they point at; all adds every symbol. Files are only read, never changed.')
      .addDropdown((d) =>
        d
          .addOptions({ off: 'Off', annotated: 'Annotated symbols', all: 'All symbols' })
          .setValue(this.plugin.settings.codeMode)
          .onChange(async (v) => this.plugin.setCodeMode(v === 'all' ? 'all' : v === 'annotated' ? 'annotated' : 'off')),
      );

    new Setting(containerEl)
      .setName('Code folder')
      .setDesc('Vault folder to scan for source files. Leave empty to scan the whole vault.')
      .addText((t) =>
        t.setPlaceholder('src').setValue(this.plugin.settings.codeRoot).onChange(async (v) => {
          this.plugin.settings.codeRoot = v.trim();
          await this.plugin.saveSettings();
          await this.plugin.index.code.refresh();
        }),
      );

    new Setting(containerEl).setName('Sidecar').setHeading();

    new Setting(containerEl)
      .setName('Sidecar URL')
      .setDesc('Address and port of the sidecar, used by sidecar-backed queries.')
      .addText((t) =>
        t.setValue(this.plugin.settings.sidecarUrl).onChange(async (v) => {
          this.plugin.settings.sidecarUrl = v.trim();
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Sidecar token')
      .setDesc("Bearer token configured on the sidecar. Stored in this vault's plugin data.")
      .addText((t) => {
        t.inputEl.type = 'password';
        t.setValue(this.plugin.settings.sidecarToken).onChange(async (v) => {
          this.plugin.settings.sidecarToken = v.trim();
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl).setName('Indexing').setHeading();

    new Setting(containerEl)
      .setName('Indexed folders')
      .setDesc(INDEX_FOLDERS_DESC)
      .addTextArea((t) => {
        t.inputEl.rows = 3;
        t.setPlaceholder('Records').setValue(this.plugin.settings.indexFolders).onChange((v) => this.setControlValue('indexFolders', v));
      });

    new Setting(containerEl)
      .setName('Excluded folders')
      .setDesc(EXCLUDE_FOLDERS_DESC)
      .addTextArea((t) => {
        t.inputEl.rows = 3;
        t.setPlaceholder('Scratch').setValue(this.plugin.settings.excludeFolders).onChange((v) => this.setControlValue('excludeFolders', v));
      });

    new Setting(containerEl)
      .setName("Follow Obsidian's excluded files")
      .setDesc(OBSIDIAN_EXCLUDED_DESC)
      .addToggle((t) => t.setValue(this.plugin.settings.obsidianExcluded).onChange((v) => this.setControlValue('obsidianExcluded', v)));

    new Setting(containerEl).setName('Types and styles').setHeading();

    new Setting(containerEl)
      .setName('Schema folder')
      .setDesc('Each note directly in this folder declares the schema for the type named by its title.')
      .addSearch((t) => {
        const save = async (v: string) => {
          this.plugin.settings.schemaFolder = v.trim() || DEFAULT_SCHEMA_FOLDER;
          this.plugin.index.invalidate();
          await this.plugin.saveSettings();
        };
        const suggest = new FolderSuggest(this.app, t.inputEl);
        suggest.onSelect((folder) => {
          suggest.setValue(folder.path);
          suggest.close();
          void save(folder.path);
        });
        t.setPlaceholder(DEFAULT_SCHEMA_FOLDER).setValue(this.plugin.settings.schemaFolder).onChange(save);
      });

    new Setting(containerEl)
      .setName('Sync settings with .tg/config.json')
      .setDesc(SYNC_TG_CONFIG_DESC)
      .addToggle((t) => t.setValue(this.plugin.settings.syncTgConfig).onChange(async (v) => this.plugin.setTgConfigSync(v)));

    new Setting(containerEl)
      .setName('Schema base IRI')
      .setDesc('Names types, properties and edge types without a `uri` when exporting to or importing from SHACL.')
      .addText((t) =>
        t.setPlaceholder(DEFAULT_BASE_IRI).setValue(this.plugin.settings.schemaBaseIri).onChange(async (v) => {
          this.plugin.settings.schemaBaseIri = v.trim() || DEFAULT_BASE_IRI;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName('Frontmatter links as edges')
      .setDesc('Read wikilinks in note properties as edges typed by the property name, so `requirement: "[[Login]]"` is the edge `requirement:: [[Login]]`. Tags, aliases, cssclasses and type are skipped. Re-indexes the vault when changed.')
      .addToggle((t) =>
        t.setValue(this.plugin.settings.frontmatterEdges).onChange(async (v) => {
          this.plugin.settings.frontmatterEdges = v;
          await this.plugin.saveSettings();
          await this.plugin.index.reindex();
        }),
      );

    new Setting(containerEl)
      .setName('AsciiDoc notes')
      .setDesc('Index `.adoc` files as notes: properties from a leading `////` comment block and `:tg-*:` attributes, edges from `// @tg:` comments. The files are only read; this plugin does not open or edit them. Re-indexes the vault when changed.')
      .addToggle((t) =>
        t.setValue(this.plugin.settings.asciidoc).onChange(async (v) => {
          this.plugin.settings.asciidoc = v;
          await this.plugin.saveSettings();
          await this.plugin.index.reindex();
        }),
      );

    new Setting(containerEl)
      .setName('Plain links as links_to edges')
      .setDesc('Read ordinary wikilinks and markdown links in note text as untyped `links_to` edges, the way OKF consumers do. Typed edge lines such as `knows:: [[Bob]]` are unaffected. Re-indexes the vault when changed.')
      .addToggle((t) =>
        t.setValue(this.plugin.settings.linkEdges).onChange(async (v) => {
          this.plugin.settings.linkEdges = v;
          await this.plugin.saveSettings();
          await this.plugin.index.reindex();
        }),
      );

    new Setting(containerEl)
      .setName('Show diagnostics')
      .setDesc('Show the number of parse and schema issues in the status bar.')
      .addToggle((t) =>
        t.setValue(this.plugin.settings.showDiagnostics).onChange(async (v) => {
          this.plugin.settings.showDiagnostics = v;
          await this.plugin.saveSettings();
        }),
      );

    const typeStyles = new Setting(containerEl)
      .setName('Type styles')
      .setDesc(TYPE_STYLES_DESC);
    this.jsonEditor(typeStyles, 'typeStyles', 8);

    const edgeStyles = new Setting(containerEl)
      .setName('Edge styles')
      .setDesc(EDGE_STYLES_DESC);
    this.jsonEditor(edgeStyles, 'edgeStyles', 6);

    new Setting(containerEl).setName('Inverse edges').setHeading();
    new Setting(containerEl)
      .setName('Write inverse edges on save')
      .setDesc(INVERSE_DESCS.onSave)
      .addToggle((t) => t.setValue(this.plugin.settings.inverseOnSave).onChange((v) => this.setControlValue('inverseOnSave', v)));
    new Setting(containerEl)
      .setName('Inverse edge placement')
      .setDesc(INVERSE_DESCS.placement)
      .addDropdown((d) =>
        d
          .addOptions({ heading: 'Under a heading', end: 'End of the note', frontmatter: 'Frontmatter' })
          .setValue(this.plugin.settings.inversePlacement)
          .onChange((v) => this.setControlValue('inversePlacement', v)),
      );
    new Setting(containerEl)
      .setName('Inverse edge heading')
      .setDesc(INVERSE_DESCS.heading)
      .addText((t) => t.setPlaceholder(DEFAULT_INVERSE_HEADING).setValue(this.plugin.settings.inverseHeading).onChange((v) => this.setControlValue('inverseHeading', v)));
    new Setting(containerEl)
      .setName('Inverse edge properties: source of truth')
      .setDesc(INVERSE_DESCS.propertyWinner)
      .addDropdown((d) =>
        d
          .addOptions({ declared: 'Declared end', 'last-edited': 'Last edited note' })
          .setValue(this.plugin.settings.inversePropertyWinner)
          .onChange((v) => this.setControlValue('inversePropertyWinner', v)),
      );
    new Setting(containerEl)
      .setName('Inverse edge deletions')
      .setDesc(INVERSE_DESCS.deletionWinner)
      .addDropdown((d) =>
        d
          .addOptions(DELETION_OPTIONS)
          .setValue(this.plugin.settings.inverseDeletionWinner)
          .onChange((v) => this.setControlValue('inverseDeletionWinner', v)),
      );
  }

  /**
   * Declarative settings (Obsidian 1.13+), so every option appears in settings
   * search. Older versions keep using display().
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const intIn = (min: number, max: number) => (v: number) =>
      Number.isInteger(v) && v >= min && v <= max ? undefined : `Enter a whole number from ${min} to ${max}.`;
    return [
      {
        type: 'group',
        heading: 'Queries',
        items: [
          {
            name: 'Default query backend',
            desc: 'Where blocks run unless they set a backend line. Built-in runs inside the app; the sidecar option runs full read queries on its graph database.',
            control: { type: 'dropdown', key: 'defaultBackend', options: { builtin: 'Built-in', ladybug: 'Ladybug (sidecar)' } },
          },
          { name: 'Maximum graph elements', desc: 'Graph results with more nodes plus edges than this are shown as a table instead.', control: { type: 'number', key: 'maxElements', min: 1, validate: intIn(1, 100000) } },
          { name: 'Maximum path depth', desc: 'Unbounded variable-length patterns stop at this many hops.', control: { type: 'number', key: 'maxPathDepth', min: 1, max: 50, validate: intIn(1, 50) } },
          { name: 'Refresh delay (ms)', desc: 'How long query blocks wait after a vault change before re-running.', control: { type: 'number', key: 'refreshDebounceMs', min: 0, validate: intIn(0, 60000) } },
        ],
      },
      {
        type: 'group',
        heading: 'Code',
        items: [
          {
            name: 'Code in the graph',
            desc: 'Show source code as derived nodes. Annotated adds symbols carrying @lat or @tg comments and what they point at; all adds every symbol. Files are only read, never changed.',
            control: { type: 'dropdown', key: 'codeMode', options: { off: 'Off', annotated: 'Annotated symbols', all: 'All symbols' } },
          },
          { name: 'Code folder', desc: 'Vault folder to scan for source files. Leave empty to scan the whole vault.', control: { type: 'text', key: 'codeRoot', placeholder: 'src' } },
        ],
      },
      {
        type: 'group',
        heading: 'Sidecar',
        items: [
          { name: 'Sidecar URL', desc: 'Address and port of the sidecar, used by sidecar-backed queries.', control: { type: 'text', key: 'sidecarUrl' } },
          {
            name: 'Sidecar token',
            desc: "Bearer token configured on the sidecar. Stored in this vault's plugin data.",
            render: (setting) => {
              setting.addText((t) => {
                t.inputEl.type = 'password';
                t.setValue(this.plugin.settings.sidecarToken).onChange((v) => this.setControlValue('sidecarToken', v.trim()));
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: 'Indexing',
        items: [
          { name: 'Indexed folders', desc: INDEX_FOLDERS_DESC, control: { type: 'textarea', key: 'indexFolders', placeholder: 'Records', rows: 3 } },
          { name: 'Excluded folders', desc: EXCLUDE_FOLDERS_DESC, aliases: ['ignore', 'exclude'], control: { type: 'textarea', key: 'excludeFolders', placeholder: 'Scratch', rows: 3 } },
          { name: "Follow Obsidian's excluded files", desc: OBSIDIAN_EXCLUDED_DESC, control: { type: 'toggle', key: 'obsidianExcluded' } },
        ],
      },
      {
        type: 'group',
        heading: 'Types and styles',
        items: [
          { name: 'Schema folder', desc: 'Each note directly in this folder declares the schema for the type named by its title.', control: { type: 'folder', key: 'schemaFolder' } },
          { name: 'Sync settings with .tg/config.json', desc: SYNC_TG_CONFIG_DESC, aliases: ['tg config', 'cli'], control: { type: 'toggle', key: 'syncTgConfig' } },
          { name: 'Schema base IRI', desc: 'Names types, properties and edge types without a `uri` when exporting to or importing from SHACL.', control: { type: 'text', key: 'schemaBaseIri', placeholder: DEFAULT_BASE_IRI } },
          {
            name: 'Frontmatter links as edges',
            desc: 'Read wikilinks in note properties as edges typed by the property name, so `requirement: "[[Login]]"` is the edge `requirement:: [[Login]]`. Tags, aliases, cssclasses and type are skipped. Re-indexes the vault when changed.',
            control: { type: 'toggle', key: 'frontmatterEdges' },
          },
          {
            name: 'AsciiDoc notes',
            desc: 'Index `.adoc` files as notes: properties from a leading `////` comment block and `:tg-*:` attributes, edges from `// @tg:` comments. The files are only read; this plugin does not open or edit them. Re-indexes the vault when changed.',
            control: { type: 'toggle', key: 'asciidoc' },
          },
          {
            name: 'Plain links as links_to edges',
            desc: 'Read ordinary wikilinks and markdown links in note text as untyped `links_to` edges, the way OKF consumers do. Typed edge lines such as `knows:: [[Bob]]` are unaffected. Re-indexes the vault when changed.',
            control: { type: 'toggle', key: 'linkEdges' },
          },
          { name: 'Show diagnostics', desc: 'Show the number of parse and schema issues in the status bar.', control: { type: 'toggle', key: 'showDiagnostics' } },
          {
            name: 'Type styles',
            desc: TYPE_STYLES_DESC,
            aliases: ['colors', 'shapes', 'icons'],
            render: (setting) => this.jsonEditor(setting, 'typeStyles', 8),
          },
          {
            name: 'Edge styles',
            desc: EDGE_STYLES_DESC,
            render: (setting) => this.jsonEditor(setting, 'edgeStyles', 6),
          },
        ],
      },
      {
        type: 'group',
        heading: 'Inverse edges',
        items: [
          { name: 'Write inverse edges on save', desc: INVERSE_DESCS.onSave, control: { type: 'toggle', key: 'inverseOnSave' } },
          { name: 'Inverse edge placement', desc: INVERSE_DESCS.placement, control: { type: 'dropdown', key: 'inversePlacement', options: { heading: 'Under a heading', end: 'End of the note', frontmatter: 'Frontmatter' } } },
          { name: 'Inverse edge heading', desc: INVERSE_DESCS.heading, control: { type: 'text', key: 'inverseHeading', placeholder: DEFAULT_INVERSE_HEADING } },
          { name: 'Inverse edge properties: source of truth', desc: INVERSE_DESCS.propertyWinner, control: { type: 'dropdown', key: 'inversePropertyWinner', options: { declared: 'Declared end', 'last-edited': 'Last edited note' } } },
          { name: 'Inverse edge deletions', desc: INVERSE_DESCS.deletionWinner, control: { type: 'dropdown', key: 'inverseDeletionWinner', options: DELETION_OPTIONS } },
        ],
      },
    ];
  }

  getControlValue(key: string): unknown {
    return this.plugin.settings[key as keyof ObsigraphSettings];
  }

  /** Persist through the plugin so caches refresh and open views restyle. */
  async setControlValue(key: string, value: unknown): Promise<void> {
    // Same effects as the legacy display() controls.
    if (key === 'codeMode') {
      await this.plugin.setCodeMode(value === 'all' ? 'all' : value === 'annotated' ? 'annotated' : 'off');
      return;
    }
    if (key === 'syncTgConfig') {
      await this.plugin.setTgConfigSync(value === true);
      return;
    }
    const settings = this.plugin.settings as unknown as Record<string, unknown>;
    const text = typeof value === 'string' ? value.trim() : '';
    if (key === 'schemaFolder') settings[key] = text ? value : DEFAULT_SCHEMA_FOLDER;
    else if (key === 'schemaBaseIri') settings[key] = text || DEFAULT_BASE_IRI;
    else if (key === 'codeRoot') settings[key] = text;
    else if (key === 'inverseHeading') settings[key] = text || DEFAULT_INVERSE_HEADING;
    else settings[key] = value;
    if (key === 'schemaFolder') this.plugin.index.invalidate();
    await this.plugin.saveSettings();
    if (key === 'codeRoot') await this.plugin.index.code.refresh();
    // The edge options are read when a note is indexed, so existing notes need another pass.
    if (key === 'frontmatterEdges' || key === 'linkEdges' || key === 'asciidoc') await this.plugin.index.reindex();
    // Folder lists are typed a key at a time, so their re-index waits for the typing to pause.
    // @tg: implements:: [[openspec:graph-model#Indexed folders]] {since: "0.25.0"}
    if (SCOPE_KEYS.has(key)) this.plugin.requestReindex();
    else if (key === 'schemaFolder' && this.plugin.hasScope()) this.plugin.requestReindex();
  }

  /** JSON style editor with inline validation, shared by both style settings. */
  private jsonEditor(setting: Setting, key: 'typeStyles' | 'edgeStyles', rows: number): void {
    const status = setting.descEl.createDiv({ cls: 'obsigraph-setting-status' });
    setting.addTextArea((t) => {
      t.inputEl.rows = rows;
      t.inputEl.addClass('obsigraph-styles-input');
      t.setValue(JSON.stringify(this.plugin.settings[key], null, 2)).onChange(async (v) => {
        const parsed = key === 'typeStyles' ? parseTypeStyles(v) : parseEdgeStyles(v);
        if (typeof parsed === 'string') {
          status.setText(parsed);
          return;
        }
        status.setText('');
        await this.setControlValue(key, parsed);
      });
    });
  }
}
