import './dom';
import { Graph, schemasFromGraph, TG_CONFIG_PATH } from '@typedgraph/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GraphElements } from '../src/render/elements';

/** Obsidian's element helpers, as far as the controls and the view use them. */
type Opts = { cls?: string; text?: string; type?: string; attr?: Record<string, string> };
const proto = (globalThis as unknown as { HTMLElement: { prototype: Record<string, unknown> } }).HTMLElement.prototype;
Object.assign(proto, {
  createEl(this: HTMLElement, tag: string, o: Opts = {}) {
    const el = this.ownerDocument.createElement(tag);
    if (o.cls) el.className = o.cls;
    if (o.text !== undefined) el.textContent = o.text;
    if (o.type) el.setAttribute('type', o.type);
    for (const [k, v] of Object.entries(o.attr ?? {})) el.setAttribute(k, v);
    this.append(el);
    return el;
  },
  createDiv(this: { createEl(t: string, o?: Opts): HTMLElement }, o?: Opts) { return this.createEl('div', o); },
  createSpan(this: { createEl(t: string, o?: Opts): HTMLElement }, o?: Opts) { return this.createEl('span', o); },
  empty(this: HTMLElement) { this.replaceChildren(); },
  addClass(this: HTMLElement, c: string) { this.classList.add(c); },
  hasClass(this: HTMLElement, c: string) { return this.classList.contains(c); },
  toggleClass(this: HTMLElement, c: string, on: boolean) { this.classList.toggle(c, on); },
  setText(this: HTMLElement, t: string) { this.textContent = t; },
});
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
vi.stubGlobal('activeDocument', document);
vi.stubGlobal('window', Object.assign(globalThis, { innerHeight: 800 }));

vi.mock('obsidian', () => ({
  Scope: class { register() {} },
  ItemView: class {
    app: unknown;
    contentEl = document.createElement('div');
    constructor(leaf: { app: unknown }) { this.app = leaf.app; }
    register() {}
    registerEvent() {}
  },
  AbstractInputSuggest: class {},
  TFile: class {},
  Notice: class {},
  setIcon: () => {},
}));

const { GraphView } = await import('../src/view/graph-view');
const { attachGraphControls } = await import('../src/view/graph-controls');
const { ViewRoles } = await import('../src/view/graph-roles');
const { TgConfigRoles } = await import('../src/tg-config');
const core = await import('@typedgraph/core');

const NOTES: Record<string, [string, string]> = {
  'Limit.md': ['Constraint', 'constrains:: [[Login]]'],
  'Login.md': ['Feature', 'depends_on:: [[Choice]]'],
  'Choice.md': ['Decision', 'motivated_by:: [[Limit]]'],
  'Other.md': ['Decision', ''],
};
const SECURITY = { purpose: 'Check the rules', select: ['MATCH (c:Constraint) RETURN c', 'MATCH (:Constraint)-[:constrains]->(x) RETURN x'] };

const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

async function openView(roles: unknown, focus: string | null = 'Login.md') {
  const graph = new Graph((link) => `${link.replace(/\.md$/, '')}.md`);
  const put = (path: string, type: string, text: string) => graph.upsertNote({ path, text, frontmatter: { type } });
  for (const [path, [type, text]] of Object.entries(NOTES)) put(path, type, text);
  let file: string | null = roles === null ? null : JSON.stringify({ roles });
  const tgRoles = new TgConfigRoles({ exists: async (p) => p === TG_CONFIG_PATH && file !== null, read: async () => file! });
  let indexed: () => void = () => {};
  let fileOpen: (f: { path: string; extension: string }) => void = () => {};
  const schemas = schemasFromGraph(graph, 'Types/');
  const engine = new core.BuiltinEngine(graph);
  const plugin = {
    settings: { codeMode: 'off', maxElements: 100 },
    index: { ready: true, graph, engine, schemas: () => schemas, onChange: (fn: () => void) => { indexed = fn; } },
    onStylesChanged: () => {},
    makeStyler: () => ({}),
    tgRoles,
    refreshRoles: () => tgRoles.load(),
  };
  const app = {
    workspace: { getActiveFile: () => (focus ? { path: focus } : null), on: (_: string, fn: typeof fileOpen) => { fileOpen = fn; } },
    loadLocalStorage: () => null,
    scope: {},
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const view = new GraphView({ app } as any, plugin as any) as any;
  let shown: GraphElements = { nodes: [], edges: [] };
  let redraw: (() => void)[] = [];
  vi.spyOn(view, 'initResizer').mockImplementation(() => {});
  vi.spyOn(view, 'keepSelection').mockImplementation(() => {});
  // The drawing surface is a stub; the controls over it are the real ones.
  vi.spyOn(view, 'ensureRenderer').mockImplementation(() => {
    if (view.renderer) return view.renderer;
    view.body.empty();
    redraw = [];
    view.renderer = {
      container: view.body.createDiv(),
      settings: { display: { arrows: true, edgeLabels: true, fade: 0, nodeSize: 1, linkSize: 1, hide: [] }, forces: { center: 0, repel: 0, link: 0, distance: 0, edgeRepel: 0, labelRepel: 0, pinOnDrag: true } },
      setStyler: () => {},
      setElements: (e: GraphElements) => { shown = e; for (const fn of redraw) fn(); },
      edgeTypes: () => [],
      onElementsChange: (fn: () => void) => redraw.push(fn),
      onDestroy: () => {},
      destroy: () => {},
    };
    attachGraphControls(view.renderer, 'show', view.filterHost());
    return view.renderer;
  });
  await view.onOpen();
  await flush();
  const root: HTMLElement = view.contentEl;
  const section = (title: string) => [...root.querySelectorAll<HTMLElement>('details')].find((d) => d.querySelector('summary')?.textContent === title)!;
  const row = (name: string) => [...section('Role').querySelectorAll<HTMLElement>('.obsigraph-controls-row')].find((r) => r.querySelector('label span')?.textContent === name);
  return {
    view, graph, put, tgRoles, root, section, row,
    ids: () => shown.nodes.map((n) => n.id).sort(),
    edges: () => shown.edges.length,
    toggleControls: async () => { root.querySelector<HTMLElement>('button[aria-label="Graph controls"]')!.click(); await flush(); },
    count: (name: string) => row(name)?.querySelector('.obsigraph-controls-value')?.textContent,
    choose: (name: string) => row(name)!.querySelector('input')!.dispatchEvent(new Event('change')),
    bar: () => root.querySelector('.obsigraph-role-bar')!.textContent,
    query: (q: string) => { view.input.value = q; view.submit(); },
    changed: () => indexed(),
    follow: (path: string) => fileOpen({ path, extension: 'md' }),
    config: async (next: unknown) => { file = next === null ? null : JSON.stringify({ roles: next }); await tgRoles.load(); await flush(); },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('role picker', () => {
  // @tg: verifies:: [[tests/graph-view#Role picker#Choose a role]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#Choose a role]]
  // @tg: verifies:: [[openspec:graph-view#Role picker#Choose a role]]
  // @tg: verifies:: [[openspec:graph-view#Role picker#Back to everything]]
  it('leaves only what the role sees, counts the rest, and brings it back', async () => {
    const v = await openView({ security: SECURITY });
    await v.toggleControls();
    expect(v.count('security')).toBe('2');
    expect(v.section('Role').textContent).toContain('Check the rules');
    v.query('MATCH (a)-[r]->(b) RETURN a, r, b');
    expect(v.ids()).toEqual(['Choice.md', 'Limit.md', 'Login.md']);
    v.choose('security');
    expect(v.ids()).toEqual(['Limit.md', 'Login.md']);
    expect(v.edges()).toBe(1);
    expect(v.bar()).toContain('Role security: 1 node of this view hidden');
    v.choose('Everything');
    expect(v.ids()).toEqual(['Choice.md', 'Limit.md', 'Login.md']);
    expect(v.bar()).toBe('');
  });

  // @tg: verifies:: [[tests/graph-view#Role picker#Followed note outside the role]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#Followed note outside the role]]
  // @tg: verifies:: [[openspec:graph-view#Role picker#Followed note outside the role]]
  it('keeps the followed note and says that it is outside the role', async () => {
    const v = await openView({ security: SECURITY }, 'Choice.md');
    v.choose('security');
    expect(v.ids()).toEqual(['Choice.md', 'Limit.md', 'Login.md']);
    expect(v.bar()).toContain('the followed note is outside the role');
    v.follow('Limit.md');
    expect(v.ids()).toEqual(['Limit.md', 'Login.md']);
    expect(v.bar()).not.toContain('outside');
  });

  // @tg: verifies:: [[tests/graph-view#Role picker#Role for sections]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#Role for sections]]
  // @tg: verifies:: [[openspec:graph-view#Role picker#Role for sections]]
  it('shows 0 beside a role whose types a vault does not have, and no picker without roles', async () => {
    const v = await openView({ qa: { purpose: 'Test', select: ['MATCH (r:Requirement) RETURN r'] } });
    await v.toggleControls();
    expect(v.count('qa')).toBe('0');
    expect(v.section('Role').classList.contains('obsigraph-hidden')).toBe(false);
    const none = await openView(null);
    expect(none.section('Role').classList.contains('obsigraph-hidden')).toBe(true);
  });

  // @tg: verifies:: [[tests/graph-view#Role picker#Role stays visible]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#Role stays visible]]
  // @tg: verifies:: [[openspec:graph-view#Chosen role stays visible#Controls closed]]
  it('names the role outside the controls, with a way back when no graph is drawn', async () => {
    const v = await openView({ security: SECURITY });
    await v.toggleControls();
    v.choose('security');
    await v.toggleControls();
    expect(v.root.querySelector('.obsigraph-controls-panel')!.classList.contains('is-open')).toBe(false);
    expect(v.bar()).toContain('Role security: 1 node of this view hidden');
    v.query('MATCH (n');
    expect(v.bar()).toContain('Role security');
    v.root.querySelector<HTMLElement>('.obsigraph-role-bar a')!.click();
    expect(v.view.roles.chosen).toBeNull();
  });

  // @tg: verifies:: [[tests/graph-view#Role picker#One evaluation after an edit]] {level: unit}
  // @lat: [[tests/graph-view#Role picker#One evaluation after an edit]]
  it('evaluates only the chosen role after an edit, and each role once per graph version', async () => {
    const run = vi.spyOn(core.BuiltinEngine.prototype, 'run');
    const mine = () => run.mock.calls.map((c) => c[0]).filter((q) => /:Constraint\) RETURN|:Decision/.test(q));
    const v = await openView({ security: { purpose: 'x', select: ['MATCH (c:Constraint) RETURN c'] }, choices: { purpose: 'y', select: ['MATCH (d:Decision) RETURN d'] } });
    expect(mine()).toEqual([]);
    await v.toggleControls();
    expect(mine()).toHaveLength(2);
    v.choose('security');
    expect(mine()).toHaveLength(2);
    v.put('New.md', 'Constraint', '');
    v.changed();
    v.changed();
    await flush();
    expect(mine().slice(2)).toEqual(['MATCH (c:Constraint) RETURN c']);
    await v.toggleControls();
    await v.toggleControls();
    expect(mine()).toHaveLength(4);
    expect(v.count('security')).toBe('2');
  });
});

describe('role with other filters', () => {
  // @tg: verifies:: [[tests/graph-view#Role with other filters#Types under a role]] {level: unit}
  // @lat: [[tests/graph-view#Role with other filters#Types under a role]]
  // @tg: verifies:: [[openspec:graph-view#Role with other filters#Types offered under a role]]
  it('offers only the types the role sees, and Clear filters keeps the role', async () => {
    const v = await openView({ security: SECURITY });
    expect(v.section('Node types').textContent).toContain('Decision');
    v.choose('security');
    expect(v.section('Node types').textContent).toContain('Constraint');
    expect(v.section('Node types').textContent).not.toContain('Decision');
    v.view.filters.setValues('Feature', 'type', ['none']);
    v.view.refresh();
    expect(v.ids()).toEqual(['Limit.md']);
    const clear = [...v.section('Node types').querySelectorAll('a')].find((a) => a.textContent === 'Clear filters')!;
    clear.click();
    expect(v.ids()).toEqual(['Limit.md', 'Login.md']);
    expect(v.view.roles.chosen).toBe('security');
  });

  // @tg: verifies:: [[tests/graph-view#Role with other filters#Expand under a role]] {level: unit}
  // @lat: [[tests/graph-view#Role with other filters#Expand under a role]]
  // @tg: verifies:: [[openspec:graph-view#Role with other filters#Expand under a role]]
  it('adds only the neighbors the role sees', async () => {
    const v = await openView({ security: SECURITY });
    v.query('MATCH (n:Feature) RETURN n');
    v.choose('security');
    expect(v.ids()).toEqual(['Login.md']);
    v.view.expanded.add('Login.md');
    v.view.refresh();
    expect(v.ids()).toEqual(['Limit.md', 'Login.md']);
    expect(v.view.roles.sees('Choice.md')).toBe(false);
  });

  // @tg: verifies:: [[tests/graph-view#Role with other filters#Table under a role]] {level: unit}
  // @lat: [[tests/graph-view#Role with other filters#Table under a role]]
  // @tg: verifies:: [[openspec:graph-view#Role with other filters#Table under a role]]
  it('shows a table whole, with the notice', async () => {
    const v = await openView({ security: SECURITY });
    v.choose('security');
    v.query('MATCH (n) RETURN count(n) AS n');
    expect(v.root.querySelector('table')!.textContent).toContain('4');
    expect(v.bar()).toContain('Role security does not apply to tables');
  });
});

describe('roles that cannot be used', () => {
  // @tg: verifies:: [[tests/graph-view#Unusable roles#Broken role listed]] {level: unit}
  // @lat: [[tests/graph-view#Unusable roles#Broken role listed]]
  // @tg: verifies:: [[openspec:graph-view#Roles that cannot be used#Broken role listed]]
  it('lists a broken role and one whose query fails with the reason, and lets others be chosen', async () => {
    const v = await openView({ typo: { purpose: 'x', selects: [] }, fails: { purpose: 'y', select: ['MATCH (n) RETURN n.title'] }, security: SECURITY });
    await v.toggleControls();
    for (const name of ['typo', 'fails']) {
      expect(v.count(name)).toBe('unavailable');
      expect(v.row(name)!.querySelector('input')!.disabled).toBe(true);
    }
    expect(v.section('Role').textContent).toContain('selects');
    expect(v.section('Role').textContent).toContain('must return nodes or paths');
    expect(v.row('security')!.querySelector('input')!.disabled).toBe(false);
  });

  // @tg: verifies:: [[tests/graph-view#Unusable roles#Chosen role removed]] {level: unit}
  // @lat: [[tests/graph-view#Unusable roles#Chosen role removed]]
  // @tg: verifies:: [[openspec:graph-view#Roles that cannot be used#Chosen role removed]]
  it('shows only the followed note and the reason when the chosen role goes away', async () => {
    const v = await openView({ security: SECURITY });
    v.choose('security');
    await v.config({});
    expect(v.ids()).toEqual(['Login.md']);
    expect(v.bar()).toContain('Role security cannot be used: it is no longer declared');
    v.query('MATCH (n) RETURN n');
    expect(v.ids()).toEqual([]);
    await v.config({ security: SECURITY });
    expect(v.ids()).toEqual(['Limit.md', 'Login.md']);
  });

  // @tg: verifies:: [[tests/graph-view#Unusable roles#Slow role]] {level: unit}
  // @lat: [[tests/graph-view#Unusable roles#Slow role]]
  // @tg: verifies:: [[openspec:graph-view#Roles that cannot be used#Slow role]]
  it('stops a role after one second and does not try it again until something changes', async () => {
    const v = await openView({ slow: SECURITY, quick: { purpose: 'all' } });
    let now = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (now += 600));
    await v.toggleControls();
    expect(v.count('slow')).toBe('unavailable');
    expect(v.section('Role').textContent).toContain('too slow');
    expect(v.count('quick')).toBe('4');
    clock.mockRestore();
    expect(v.view.roles.sight('slow').reason).toContain('too slow');
    v.put('New.md', 'Constraint', '');
    expect(v.view.roles.sight('slow')).toMatchObject({ notes: 3 });
  });

  // @tg: verifies:: [[tests/graph-view#Unusable roles#Role edited without settings sync]] {level: unit}
  // @lat: [[tests/graph-view#Unusable roles#Role edited without settings sync]]
  // @tg: verifies:: [[openspec:graph-view#Roles that cannot be used#Role edited without settings sync]]
  it('offers a role added to the config while the view is open', async () => {
    const v = await openView(null);
    await v.toggleControls();
    await v.config({ security: SECURITY });
    expect(v.count('security')).toBe('2');
    expect(v.section('Role').classList.contains('obsigraph-hidden')).toBe(false);
  });

  it('says why no role can be read', () => {
    const roles = new ViewRoles({ graph: () => new Graph(() => null), schemas: () => { throw new Error('unused'); }, roles: () => ({ roles: {}, errors: new Map(), error: 'broken file' }) });
    roles.chosen = 'x';
    expect(roles.apply({ nodes: [], edges: [] }, null).reason).toBe('broken file');
  });
});

describe('a role over the ontology graph', () => {
  // @lat: [[tests/graph-query-block#Role over the ontology graph]]
  it('keeps only what the role sees of the notes, and no schema node', async () => {
    const graph = new Graph((link) => `${link.replace(/\.md$/, '')}.md`);
    for (const [path, [type, text]] of Object.entries(NOTES)) graph.upsertNote({ path, text, frontmatter: { type } });
    const schemas = core.schemasFromGraph(graph, 'Types/');
    const view = core.joinSchemaGraph(graph, core.schemaGraph(schemas));
    const elements: GraphElements = {
      nodes: [...view.nodes()].map((n) => ({ id: n.id, label: n.id, labels: n.labels, stub: n.stub, path: n.id, props: n.props })),
      edges: [...view.edges()].map((e) => ({ id: e.id, source: e.source, target: e.target, type: e.type, sign: e.sign })),
    };
    const roles = new ViewRoles({ graph: () => graph, schemas: () => schemas, roles: () => ({ roles: { security: SECURITY }, errors: new Map(), error: null }) });
    roles.chosen = 'security';
    const kept = roles.apply(elements, null).elements;
    expect(kept.nodes.map((n) => n.id).sort()).toEqual(['Limit.md', 'Login.md']);
    expect(kept.edges.map((e) => e.type)).not.toContain('tgs:instance_of');
    expect(roles.sees('type:Decision')).toBe(false);
  });
});
