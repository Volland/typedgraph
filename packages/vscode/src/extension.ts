import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clearTimeout, setTimeout } from 'node:timers';
import * as vscode from 'vscode';
import { inverseEdgesOf, OnSaveSync, schemaGraph, schemasFromGraph, TG_CONFIG_PATH, syncInverseEdges, syncSummary, type SyncFiles, type SyncResult } from '@typedgraph/core';
import { panelRows, type ActiveFile, type BacklinkGroup, type BacklinkItem } from './backlinks';
import { buildHtml, exportFileName } from './export';
import { GraphSession, type GraphScope, type SessionView } from './graph-session';
import { buildGraphPdf, type Scene } from './pdf';
import { BAD_TITLE, luhmannParentOf, planWorkspaceNote, typesIn } from './new-note';
import { overrideOf, workspaceSchemaFolder } from './schema-folder';
import { inverseSettings, needsReindex } from './inverse-edges';
import { workspaceConfig, workspaceFrontmatterEdges } from './project-config';
import { needsSetup, runSetup } from './setup';
import { WorkspaceIndex } from './workspace-index';

const SOURCE_GLOB = '**/*.{md,adoc,ts,tsx,js,jsx,py,rs,go,c,h,mts,cts,mjs,cjs}';

type Node = { kind: 'group'; group: BacklinkGroup } | { kind: 'item'; item: BacklinkItem; folder: string } | { kind: 'message'; text: string } | { kind: 'setup' };

/** Thin VS Code adapter: everything it shows is computed by the pure modules next to it. */
// @tg: implements:: [[openspec:vscode-extension#Empty and unsupported states]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Graph webview]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Index the workspace in process]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#No telemetry]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Set up Typed Graph]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Whole project graph]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Write missing inverse edges]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:graph-export#Export commands from the editor and the panel]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:graph-export#Export the graph as standalone HTML]] {reviewed: "fp:2ddd839c3286"}
// @tg: implements:: [[openspec:vscode-extension#Typed backlinks for notes]] {reviewed: "fp:2ddd839c3286"}
export function activate(context: vscode.ExtensionContext): void {
  const folder = vscode.workspace.workspaceFolders?.[0];
  const changed = new vscode.EventEmitter<void>();
  let index: WorkspaceIndex | null = null;
  let loading: Promise<void> | null = null;
  let panel: vscode.WebviewPanel | null = null;
  let lastView: SessionView | null = null;
  let readyWaiters: (() => void)[] = [];
  const fullGraphLimit = () => Math.max(10, vscode.workspace.getConfiguration('typegraph').get<number>('fullGraphLimit', 2000));
  const session = new GraphSession(() => index!.graph, fullGraphLimit, () => (index ? schemaGraph(schemasFromGraph(index.graph, schemaFolder())) : null));

  // `.tg/config.json` is read again on every use; a typegraph.* setting the user set wins over it.
  const projectConfig = () => (folder ? workspaceConfig(folder.uri.fsPath).config : { notes: [] });
  const inverse = () => {
    const c = vscode.workspace.getConfiguration('typegraph');
    // Only a value the user set counts: the declared defaults would hide the config.
    return inverseSettings(<T,>(key: string, fallback: T) => overrideOf(c.inspect<T>(key)) ?? fallback, inverseEdgesOf(projectConfig()));
  };
  const settings = () => {
    const c = vscode.workspace.getConfiguration('typegraph');
    // Links the inverse-edge sync writes into frontmatter must count as edges, or the next run writes them again.
    const frontmatterEdges = workspaceFrontmatterEdges(projectConfig(), overrideOf(c.inspect<boolean>('frontmatterEdges')), inverse().inversePlacement);
    return { roots: c.get<string[]>('roots', ['.']), ignore: c.get<string[]>('ignore', ['node_modules']), asciidoc: c.get<boolean>('asciidoc', true), frontmatterEdges };
  };
  /** Whether the loaded index reads frontmatter links as edges; a config edit that changes it rebuilds the index. */
  let indexedFrontmatterEdges: boolean | null = null;
  // A schemaFolder the user set wins; otherwise .tg/config.json is read on every use, so an edit to it applies at once.
  const schemaChoice = () => workspaceSchemaFolder(folder!.uri.fsPath, overrideOf(vscode.workspace.getConfiguration('typegraph').inspect<string>('schemaFolder')));
  const schemaFolder = () => {
    const choice = schemaChoice();
    if (choice.problem) void vscode.window.showWarningMessage(`Typed Graph: ${choice.problem}; using ${choice.folder}.`);
    return choice.folder;
  };

  const activePath = (): string | null => {
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc || !folder || doc.uri.scheme !== 'file') return null;
    const rel = vscode.workspace.asRelativePath(doc.uri, false);
    return rel.startsWith('..') ? null : rel.split('\\').join('/');
  };

  /** The active file, flagged when it lies outside the workspace folder. */
  const activeFile = (): ActiveFile | null => {
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc || !folder || doc.uri.scheme !== 'file') return null;
    const path = activePath();
    return path ? { path, inWorkspace: true } : { path: doc.uri.fsPath, inWorkspace: false };
  };

  const refreshContext = () => {
    if (folder) void vscode.commands.executeCommand('setContext', 'typegraph.needsSetup', needsSetup(folder.uri.fsPath));
  };

  const ensureLoaded = (): Promise<void> => {
    if (!folder) return Promise.resolve();
    if (!loading) {
      const s = settings();
      indexedFrontmatterEdges = s.frontmatterEdges;
      index = new WorkspaceIndex({ workspace: folder.uri.fsPath, ...s, schemaFolder: schemaFolder() });
      loading = index.load().then(() => changed.fire());
    }
    return loading;
  };

  const reload = () => {
    loading = null;
    index = null;
    void ensureLoaded();
  };

  let timer: NodeJS.Timeout | undefined;
  const touched = (uri: vscode.Uri, deleted: boolean) => {
    if (!folder || !index) return;
    const rel = vscode.workspace.asRelativePath(uri, false).split('\\').join('/');
    const task = deleted ? Promise.resolve(index.remove(rel)) : index.update(rel);
    void task.then(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        changed.fire();
        postGraph();
        refreshContext();
      }, 150);
    });
  };

  const tree: vscode.TreeDataProvider<Node> = {
    onDidChangeTreeData: changed.event,
    getTreeItem(n) {
      if (n.kind === 'message') return new vscode.TreeItem(n.text);
      if (n.kind === 'setup') {
        const t = new vscode.TreeItem('Set up Typed Graph');
        t.iconPath = new vscode.ThemeIcon('tools');
        t.command = { command: 'typegraph.setup', title: 'Set up Typed Graph' };
        return t;
      }
      if (n.kind === 'group') {
        const t = new vscode.TreeItem(`${n.group.title} (${n.group.items.length})`, vscode.TreeItemCollapsibleState.Expanded);
        t.iconPath = new vscode.ThemeIcon('symbol-event');
        return t;
      }
      const i = n.item;
      const t = new vscode.TreeItem(`${i.sign === -1 ? '− ' : ''}${i.label}`);
      const props = Object.entries(i.props).map(([k, v]) => `${k}: ${String(v)}`).join(', ');
      t.description = [i.target, props].filter(Boolean).join('  ');
      t.tooltip = `${i.path}:${i.line}`;
      t.iconPath = new vscode.ThemeIcon(i.sign === -1 ? 'circle-slash' : i.sign === null ? 'file-code' : 'file');
      t.command = { command: 'vscode.open', title: 'Open', arguments: [vscode.Uri.joinPath(vscode.Uri.file(n.folder), i.path), { selection: new vscode.Range(Math.max(0, i.line - 1), 0, Math.max(0, i.line - 1), 0) }] };
      return t;
    },
    async getChildren(n) {
      if (!folder) return [{ kind: 'message', text: 'Open a folder to see backlinks.' }];
      await ensureLoaded();
      if (n?.kind === 'group') return n.group.items.map((item) => ({ kind: 'item', item, folder: folder.uri.fsPath }));
      if (n) return [];
      if (!index) return [];
      return panelRows(index, activeFile(), needsSetup(folder.uri.fsPath), schemasFromGraph(index.graph, schemaFolder()));
    },
  };

  const postGraph = () => {
    if (!panel || !index) return;
    lastView = session.view(activePath());
    void panel.webview.postMessage({ type: 'elements', ...lastView });
  };

  /** Open the graph panel, or reveal it; a given scope replaces the panel's current one. */
  const openGraph = async (scope?: GraphScope) => {
    if (!folder) return void vscode.window.showInformationMessage('Open a folder to see the graph.');
    await ensureLoaded();
    if (scope) session.setScope(scope);
    if (panel) {
      panel.reveal();
      return postGraph();
    }
    // The new panel takes focus, so no text editor is active when it reports ready; let the session see the file now.
    session.view(activePath());
    const dist = vscode.Uri.joinPath(context.extensionUri, 'dist');
    panel = vscode.window.createWebviewPanel('typegraph.graph', 'Typed Graph', vscode.ViewColumn.Beside, { enableScripts: true, localResourceRoots: [dist], retainContextWhenHidden: true });
    const script = panel.webview.asWebviewUri(vscode.Uri.joinPath(dist, 'webview.js'));
    const nonce = Math.random().toString(36).slice(2);
    panel.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><style>#bar{display:flex;align-items:center;gap:6px;height:34px;padding:0 8px;box-sizing:border-box;font:12px var(--vscode-font-family);color:var(--vscode-foreground)}#bar button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:0;padding:3px 9px;border-radius:2px;cursor:pointer}#bar button.on{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}#bar .spacer{flex:1}#bar .note{margin-left:8px;color:var(--vscode-descriptionForeground)}</style></head><body style="margin:0"><div id="bar"></div><div id="graph"></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
    panel.webview.onDidReceiveMessage((m: { type: string; id?: string; path?: string; scope?: GraphScope; format?: 'html' | 'pdf'; scene?: Scene; positions?: Record<string, { x: number; y: number }>; theme?: { text: string; muted: string; background: string } }) => {
      if (m.type === 'ready') {
        postGraph();
        const waiting = readyWaiters;
        readyWaiters = [];
        for (const w of waiting) w();
      } else if (m.type === 'scope' && (m.scope === 'file' || m.scope === 'project' || m.scope === 'ontology')) {
        session.setScope(m.scope);
        postGraph();
      } else if (m.type === 'export' && m.format) void writeExport(m.format, m);
      else if (m.type === 'expand' && m.id) {
        session.expand(m.id);
        postGraph();
      } else if (m.type === 'open' && m.path) void vscode.commands.executeCommand('vscode.open', vscode.Uri.joinPath(folder.uri, m.path));
    });
    panel.onDidDispose(() => (panel = null));
  };

  /** Ask where to save, then write only that file. */
  const save = async (format: 'html' | 'pdf', content: string | Uint8Array) => {
    if (!folder) return;
    const name = exportFileName(lastView?.scope ?? 'file', format, new Date());
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(folder.uri, name), filters: format === 'html' ? { 'HTML page': ['html'] } : { PDF: ['pdf'] }, title: `Export graph as ${format.toUpperCase()}` });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, typeof content === 'string' ? Buffer.from(content, 'utf8') : content);
    void vscode.window.showInformationMessage(`Graph exported to ${vscode.workspace.asRelativePath(target)}.`);
  };

  /** Build the file from what the webview captured and the view the host last sent. */
  const writeExport = async (format: 'html' | 'pdf', m: { scene?: Scene; positions?: Record<string, { x: number; y: number }>; theme?: { text: string; muted: string; background: string } }) => {
    const view = lastView;
    if (!view) return;
    try {
      const meta = { scope: view.scope, omitted: view.omitted, limit: view.limit, date: new Date() };
      if (format === 'html') {
        const viewerScript = readFileSync(vscode.Uri.joinPath(context.extensionUri, 'dist', 'viewer.js').fsPath, 'utf8');
        await save('html', buildHtml({ ...meta, elements: view.elements, positions: m.positions ?? {}, theme: m.theme ?? { text: '#1f1f1f', muted: '#6b6b6b', background: '#ffffff' }, viewerScript }));
      } else if (m.scene) await save('pdf', buildGraphPdf(m.scene, meta));
    } catch (e) {
      void vscode.window.showErrorMessage(`Export failed: ${(e as Error).message}`);
    }
  };

  /** Run an export from a command or title-bar button: open the panel if needed, wait for its first draw, then capture. */
  const exportGraph = async (format: 'html' | 'pdf') => {
    if (!folder) return void vscode.window.showInformationMessage('Open a folder to export the graph.');
    const wasOpen = !!panel;
    await openGraph();
    if (!panel) return;
    if (!wasOpen) {
      const ready = await Promise.race([new Promise<boolean>((r) => readyWaiters.push(() => r(true))), new Promise<boolean>((r) => setTimeout(() => r(false), 10000))]);
      if (!ready) return void vscode.window.showErrorMessage('The graph panel did not load; nothing was exported.');
    }
    void panel.webview.postMessage({ type: 'capture', format });
  };

  const setup = async () => {
    if (!folder) return;
    await runSetup({
      hasGlobalTg: () => spawnSync('tg', ['--version'], { cwd: folder.uri.fsPath, shell: process.platform === 'win32' }).status === 0,
      confirm: async (files, command) => {
        const pick = await vscode.window.showInformationMessage(`Run "${command}" in a terminal?`, { modal: true, detail: `With the defaults (Claude Code, everything), these files will be created or changed:\n\n${files.join('\n')}\n\nThe terminal lets you pick other coding agents and parts first. tg init never overwrites other content in them.` }, 'Run');
        return pick === 'Run';
      },
      runInTerminal: (command) => {
        const t = vscode.window.createTerminal({ name: 'Typed Graph setup', cwd: folder.uri.fsPath });
        t.show();
        t.sendText(command);
      },
    });
  };

  /** Create a note from a type, refusing to overwrite, and open it. */
  const createNote = async (opts: { type: string; title: string; folder: string; parent?: Parameters<typeof planWorkspaceNote>[2]['parent']; luhmann?: boolean }) => {
    if (!folder || !index) return;
    try {
      const plan = await planWorkspaceNote(index, folder.uri.fsPath, { schemaFolder: schemaFolder(), ...opts });
      const uri = vscode.Uri.joinPath(folder.uri, ...plan.path.split('/'));
      const exists = await vscode.workspace.fs.stat(uri).then(() => true, () => false);
      if (exists) return void vscode.window.showWarningMessage(`${plan.path} already exists; nothing was changed.`);
      await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
      await vscode.workspace.fs.writeFile(uri, Buffer.from(plan.content, 'utf8'));
      await vscode.window.showTextDocument(uri);
    } catch (e) {
      void vscode.window.showErrorMessage((e as Error).message);
    }
  };

  const askTitle = (prompt: string) =>
    vscode.window.showInputBox({ prompt, validateInput: (v) => (v.trim() && !BAD_TITLE.test(v) ? null : 'Enter a title without \\ / : * ? " < > | # ^ [ ]') });

  /** The folder to create in: the one given by the Explorer, else the active note's folder. */
  const targetFolder = async (uri?: vscode.Uri): Promise<string> => {
    if (!folder) return '';
    let base: vscode.Uri | null = uri ?? vscode.window.activeTextEditor?.document.uri ?? null;
    if (base && uri && !(await vscode.workspace.fs.stat(uri).then((s) => s.type === vscode.FileType.Directory, () => false))) base = vscode.Uri.joinPath(uri, '..');
    else if (base && !uri) base = vscode.Uri.joinPath(base, '..');
    if (!base || base.scheme !== 'file') return '';
    const rel = vscode.workspace.asRelativePath(base, false).split('\\').join('/');
    return rel.startsWith('..') || rel === base.fsPath ? '' : rel;
  };

  const newNote = async (uri?: vscode.Uri) => {
    if (!folder) return;
    await ensureLoaded();
    const choice = schemaChoice();
    const types = typesIn(index!, schemaFolder());
    const from = choice.source === 'setting' ? 'from typegraph.schemaFolder' : choice.source === 'config' ? 'from .tg/config.json' : 'the default';
    if (types.length === 0) return void vscode.window.showInformationMessage(`No schema notes found in ${choice.folder} (${from}). Add types there, set schemaFolder in .tg/config.json, or override it with typegraph.schemaFolder.`);
    const pick = await vscode.window.showQuickPick(
      types.map((t) => ({ label: t.type, description: [t.aliases?.length ? `also ${t.aliases.join(', ')}` : '', t.ids.map((r) => `${r.kind}${r.auto ? '' : ' on request'}`).join(', ')].filter(Boolean).join(' · '), detail: t.description ?? t.properties.map((p) => p.name).join(', '), type: t.type })),
      { placeHolder: 'Choose a type', matchOnDetail: true, matchOnDescription: true },
    );
    if (!pick) return;
    const title = await askTitle(`New ${pick.type}`);
    if (title) await createNote({ type: pick.type, title: title.trim(), folder: await targetFolder(uri) });
  };

  const newLuhmann = async (placement: 'child' | 'sibling') => {
    const path = activePath();
    if (!folder || !path) return void vscode.window.showInformationMessage('Open a note with a Luhmann id first.');
    await ensureLoaded();
    const parent = luhmannParentOf(index!, schemaFolder(), path);
    if (!parent) return void vscode.window.showInformationMessage('This note has no Luhmann id. Its type needs `id: {kind: luhmann, property: ...}` and a value for it.');
    const title = await askTitle(`New ${placement} of ${parent.title} (${parent.id})`);
    if (title) await createNote({ type: parent.type, title: title.trim(), folder: await targetFolder(), parent: { ...parent, placement } });
  };

  // Notes the inverse-edge sync saved itself: their save does not start another sync.
  const writing = new Set<string>();
  const relOf = (uri: vscode.Uri) => vscode.workspace.asRelativePath(uri, false).split('\\').join('/');
  const syncFiles = (): SyncFiles => {
    const root = folder!.uri.fsPath;
    return {
      read: (p) => readFile(join(root, ...p.split('/')), 'utf8').catch(() => null),
      mtime: (p) => {
        try {
          return statSync(join(root, ...p.split('/'))).mtimeMs;
        } catch {
          return null;
        }
      },
      // Through the editor, so an open note shows the change; a note with unsaved edits is changed but left for you to save.
      process: async (p, fn) => {
        const uri = vscode.Uri.joinPath(folder!.uri, ...p.split('/'));
        const doc = await vscode.workspace.openTextDocument(uri);
        const text = doc.getText();
        const next = fn(text);
        if (next === text) return;
        const dirty = doc.isDirty;
        const edit = new vscode.WorkspaceEdit();
        edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(text.length)), next);
        if (!(await vscode.workspace.applyEdit(edit)) || dirty) return;
        writing.add(p);
        if (!(await doc.save())) writing.delete(p);
      },
    };
  };
  const runInverseSync = async (only?: ReadonlySet<string>): Promise<SyncResult> => {
    await ensureLoaded();
    // The saved notes as they are on disk now, before the plan reads the graph.
    for (const p of only ?? []) await index!.update(p);
    return syncInverseEdges(index!.graph, schemasFromGraph(index!.graph, schemaFolder()), syncFiles(), inverse(), only);
  };
  const syncInverses = async (note: boolean) => {
    if (!folder) return void vscode.window.showInformationMessage('Open a workspace folder first.');
    const path = note ? activePath() : null;
    if (note && (!path || !path.endsWith('.md'))) return void vscode.window.showInformationMessage('Open a Markdown note first.');
    vscode.window.showInformationMessage(syncSummary(await runInverseSync(path ? new Set([path]) : undefined)));
  };
  // Own writes are filtered by `writing` above, so the debouncer is not told about them.
  const onSave = new OnSaveSync(async (only) => ({ ...(await runInverseSync(only)), written: [] }), () => 1000, {
    set: (f, ms) => setTimeout(f, ms),
    clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  });

  const watcher = vscode.workspace.createFileSystemWatcher(SOURCE_GLOB);
  // An edit to .tg/config.json rebuilds the index only when it changes how notes are read.
  const configWatcher = folder ? vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, TG_CONFIG_PATH)) : null;
  const configChanged = () => {
    if (index && settings().frontmatterEdges !== indexedFrontmatterEdges) reload();
  };
  if (configWatcher) context.subscriptions.push(configWatcher, configWatcher.onDidChange(configChanged), configWatcher.onDidCreate(configChanged), configWatcher.onDidDelete(configChanged));
  context.subscriptions.push(
    vscode.window.createTreeView('typegraph.backlinks', { treeDataProvider: tree }),
    watcher,
    watcher.onDidChange((u) => touched(u, false)),
    watcher.onDidCreate((u) => touched(u, false)),
    watcher.onDidDelete((u) => touched(u, true)),
    vscode.window.onDidChangeActiveTextEditor(() => {
      changed.fire();
      postGraph();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => needsReindex((s) => e.affectsConfiguration(s)) && reload()),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (!folder || doc.uri.scheme !== 'file') return;
      const rel = relOf(doc.uri);
      if (writing.delete(rel)) return;
      if (!rel.endsWith('.md') || rel.startsWith('..') || !inverse().inverseOnSave || !index) return;
      onSave.changed([rel]);
    }),
    { dispose: () => onSave.cancel() },
    vscode.commands.registerCommand('typegraph.syncInverseEdges', () => syncInverses(false)),
    vscode.commands.registerCommand('typegraph.syncInverseEdgesNote', () => syncInverses(true)),
    vscode.commands.registerCommand('typegraph.openGraph', () => openGraph('file')),
    vscode.commands.registerCommand('typegraph.openFullGraph', () => openGraph('project')),
    vscode.commands.registerCommand('typegraph.openOntologyGraph', () => openGraph('ontology')),
    vscode.commands.registerCommand('typegraph.exportGraphHtml', () => exportGraph('html')),
    vscode.commands.registerCommand('typegraph.exportGraphPdf', () => exportGraph('pdf')),
    vscode.commands.registerCommand('typegraph.setup', setup),
    vscode.commands.registerCommand('typegraph.refresh', reload),
    vscode.commands.registerCommand('typegraph.newNote', newNote),
    vscode.commands.registerCommand('typegraph.newChildNote', () => newLuhmann('child')),
    vscode.commands.registerCommand('typegraph.newSiblingNote', () => newLuhmann('sibling')),
    changed,
  );
  refreshContext();
}

export function deactivate(): void {}
