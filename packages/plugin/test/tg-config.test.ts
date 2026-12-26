import './dom';
import { describe, expect, it, vi } from 'vitest';
import { TG_CONFIG_PATH, deserializeConfig, parseConfig, schemaFolderOf, serializeConfig, withSchemaFolder } from '@typedgraph/core';
import { SYNCED_KEYS, syncOnLoad, TgConfigRoles, TgConfigSync, TgConfigWatch, type ConfigAdapter, type SyncedSettings } from '../src/tg-config';

vi.mock('obsidian', () => {
  class TFile {
    constructor(readonly path: string) {}
  }
  /** Stands in for Obsidian's file outside the index: it records who holds it. */
  class TExternalFile extends TFile {
    users = new Set<unknown>();
    addUser(user: unknown) {
      this.users.add(user);
    }
    removeUser(user: unknown) {
      this.users.delete(user);
    }
  }
  return { App: class App {}, PluginSettingTab: class PluginSettingTab {}, Setting: class Setting {}, AbstractInputSuggest: class AbstractInputSuggest {}, TFile, TExternalFile };
});
const { TFile, TExternalFile } = (await import('obsidian')) as unknown as {
  TFile: new (path: string) => { path: string };
  TExternalFile: new (path: string) => { path: string; users: Set<unknown> };
};

/** An in-memory vault adapter. */
function memory(files: Record<string, string> = {}) {
  const data = new Map(Object.entries(files));
  const adapter: ConfigAdapter = {
    exists: async (p) => data.has(p) || [...data.keys()].some((k) => k.startsWith(`${p}/`)),
    read: async (p) => {
      const t = data.get(p);
      if (t === undefined) throw new Error(`no ${p}`);
      return t;
    },
    write: async (p, d) => void data.set(p, d),
    mkdir: async () => {},
  };
  const touch = (p: string, text: string) => void data.set(p, text);
  return { adapter, data, touch };
}

/** The synced settings at their defaults, apart from the schema folder. */
const UNSYNCED = { frontmatterEdges: false, inversePlacement: 'heading', inverseHeading: 'Relations', inversePropertyWinner: 'declared', inverseDeletionWinner: 'keep' } as const;

function sync(files: Record<string, string>, folder = 'Types/', more: Partial<SyncedSettings> = {}) {
  const vault = memory(files);
  const settings: SyncedSettings & { syncTgConfig: boolean } = { ...UNSYNCED, schemaFolder: folder, ...more, syncTgConfig: false };
  const setFolder = vi.fn(async (patch: Partial<SyncedSettings>) => void Object.assign(settings, patch));
  return { ...vault, settings, setFolder, s: new TgConfigSync(vault.adapter, () => settings, setFolder) };
}

describe('tg config sync', () => {
  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Config file values]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Config file values]]
  it('reads a usable schemaFolder and merges a new one keeping other keys', () => {
    const folderOf = (text: string | null) => schemaFolderOf(parseConfig(text).config);
    expect(folderOf('{"schemaFolder": "Ontology"}')).toBe('Ontology/');
    expect(folderOf('{"schemaFolder": "./docs/types/"}')).toBe('docs/types/');
    expect(folderOf('{"schemaFolder": "../up"}')).toBeNull();
    expect(folderOf('{"notes": []}')).toBeNull();
    expect(folderOf('not json')).toBeNull();
    expect(folderOf(null)).toBeNull();
    expect(JSON.parse(serializeConfig(withSchemaFolder(deserializeConfig('{"notes": ["a/**/*.adoc"]}').raw!, 'Ontology/')))).toEqual({ notes: ['a/**/*.adoc'], schemaFolder: 'Ontology' });
    expect(deserializeConfig('[1]').raw).toBeNull();
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#New configuration follows the file]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#New configuration follows the file]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#New configuration]]
  it('turns sync on for a new configuration when the vault has the file, and starts from its folder', async () => {
    const withFile = sync({ [TG_CONFIG_PATH]: '{"schemaFolder": "Ontology"}' });
    await syncOnLoad(withFile.settings, true, withFile.s);
    expect(withFile.settings).toEqual({ ...UNSYNCED, schemaFolder: 'Ontology/', syncTgConfig: true });

    const without = sync({});
    await syncOnLoad(without.settings, true, without.s);
    expect(without.settings).toEqual({ ...UNSYNCED, schemaFolder: 'Types/', syncTgConfig: false });

    // A saved configuration keeps its own choice: off stays off, even with the file there.
    const saved = sync({ [TG_CONFIG_PATH]: '{"schemaFolder": "Ontology"}' });
    await syncOnLoad(saved.settings, false, saved.s);
    expect(saved.settings).toEqual({ ...UNSYNCED, schemaFolder: 'Types/', syncTgConfig: false });
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Setting change writes the file]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Setting change writes the file]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#Two-way sync]]
  it('writes the setting into the file, keeping other keys, and writes nothing when the file already agrees', async () => {
    const { s, data, settings, adapter } = sync({ [TG_CONFIG_PATH]: '{\n  "notes": ["book/**/*.adoc"]\n}\n' }, 'Ontology/');
    await s.push();
    expect(JSON.parse(data.get(TG_CONFIG_PATH)!)).toEqual({ notes: ['book/**/*.adoc'], schemaFolder: 'Ontology' });
    const write = vi.spyOn(adapter, 'write');
    await s.push();
    expect(write).not.toHaveBeenCalled();
    settings.schemaFolder = 'Schemas/';
    await s.push();
    expect(JSON.parse(data.get(TG_CONFIG_PATH)!).schemaFolder).toBe('Schemas');

    // No file yet: one is created. A file that is not a JSON object is left alone.
    const fresh = sync({}, 'Ontology/');
    await fresh.s.push();
    expect(JSON.parse(fresh.data.get(TG_CONFIG_PATH)!)).toEqual({ schemaFolder: 'Ontology' });
    const broken = sync({ [TG_CONFIG_PATH]: 'oops' }, 'Ontology/');
    await broken.s.push();
    expect(broken.data.get(TG_CONFIG_PATH)).toBe('oops');
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#File change updates the setting]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#File change updates the setting]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#Two-way sync]]
  it('adopts an outside edit of the file once, and its own write changes nothing', async () => {
    const { s, touch, settings, setFolder } = sync({ [TG_CONFIG_PATH]: '{"schemaFolder": "Types"}' });
    expect(await s.pull()).toBe(false);
    touch(TG_CONFIG_PATH, '{"schemaFolder": "Ontology"}');
    expect(await s.pull()).toBe(true);
    expect(settings.schemaFolder).toBe('Ontology/');
    expect(await s.pull()).toBe(false);
    expect(setFolder).toHaveBeenCalledTimes(1);
    // The modify event for the plugin's own write pulls the folder it just wrote.
    settings.schemaFolder = 'Schemas/';
    await s.push();
    expect(await s.pull()).toBe(false);
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Parser options synced]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Parser options synced]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#Parser options synced]]
  it('syncs frontmatterEdges as parser.frontmatterEdges, writing the default only into a file that names it', async () => {
    // Off, as a file without the key means: only the folder is written.
    const off = sync({ [TG_CONFIG_PATH]: '{"parser": {"custom": 1}}' });
    await off.s.push();
    expect(JSON.parse(off.data.get(TG_CONFIG_PATH)!)).toEqual({ parser: { custom: 1 }, schemaFolder: 'Types' });
    // On: written into parser, keeping its other keys.
    off.settings.frontmatterEdges = true;
    await off.s.push();
    expect(JSON.parse(off.data.get(TG_CONFIG_PATH)!)).toEqual({ parser: { custom: 1, frontmatterEdges: true }, schemaFolder: 'Types' });
    // An outside edit to false is adopted in one change; then off is written, since the file names the key.
    off.touch(TG_CONFIG_PATH, '{"schemaFolder": "Ontology", "parser": {"frontmatterEdges": false}}');
    expect(await off.s.pull()).toBe(true);
    expect(off.setFolder).toHaveBeenLastCalledWith({ schemaFolder: 'Ontology/', frontmatterEdges: false });
    expect(await off.s.pull()).toBe(false);
    const write = vi.spyOn(off.adapter, 'write');
    await off.s.push();
    expect(write).not.toHaveBeenCalled();
    // A broken value is not adopted.
    off.touch(TG_CONFIG_PATH, '{"schemaFolder": "Ontology", "parser": {"frontmatterEdges": "yes"}}');
    expect(await off.s.pull()).toBe(false);
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Inverse edge options synced]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Inverse edge options synced]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#Inverse edge options synced]]
  it('syncs the inverse edge options as sync.inverseEdges, but not on save', async () => {
    const v = sync({ [TG_CONFIG_PATH]: '{"parser": {"frontmatterEdges": true}, "sync": {"inverseEdges": {"heading": "Links"}}}' });
    // The file's heading and frontmatter option are adopted; the defaults the file leaves out stay.
    expect(await v.s.pull()).toBe(true);
    expect(v.settings).toMatchObject({ frontmatterEdges: true, inverseHeading: 'Links', inversePlacement: 'heading' });
    // Changed options are written beside the heading; an option at its default the file does not name is not.
    Object.assign(v.settings, { inversePlacement: 'frontmatter', inverseDeletionWinner: 'last-edited' });
    await v.s.push();
    expect(JSON.parse(v.data.get(TG_CONFIG_PATH)!)).toEqual({
      parser: { frontmatterEdges: true },
      sync: { inverseEdges: { heading: 'Links', placement: 'frontmatter', deletionWinner: 'last-edited' } },
      schemaFolder: 'Types',
    });
    // A blank heading is not written, and an unknown placement in the file is not adopted.
    v.settings.inverseHeading = '  ';
    v.touch(TG_CONFIG_PATH, '{"schemaFolder": "Types", "sync": {"inverseEdges": {"placement": "sideways", "propertyWinner": "last-edited"}}}');
    expect(await v.s.pull()).toBe(true);
    expect(v.setFolder).toHaveBeenLastCalledWith({ inversePropertyWinner: 'last-edited' });
    await v.s.push();
    expect(JSON.parse(v.data.get(TG_CONFIG_PATH)!).sync.inverseEdges).toEqual({ placement: 'frontmatter', propertyWinner: 'last-edited', deletionWinner: 'last-edited' });
    expect(Object.keys(SYNCED_KEYS)).not.toContain('inverseOnSave');
  });

  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#External change monitoring]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#External change monitoring]]
  // @tg: verifies:: [[openspec:schema-notes#Schema folder from the project config#Two-way sync]]
  it('holds .tg/config.json under external change monitoring from start until stop, keyed by its user', () => {
    const file = new TExternalFile(TG_CONFIG_PATH);
    const files = new Map<string, unknown>();
    const vault = { getFileByPath: vi.fn((p: string) => (files.get(p) ?? null) as never) };
    const user = {};
    const watch = new TgConfigWatch(vault, user);
    // No file yet: nothing to monitor, and a later start tries again.
    expect(watch.start()).toBe(false);
    files.set(TG_CONFIG_PATH, file);
    expect(watch.start()).toBe(true);
    expect(vault.getFileByPath).toHaveBeenLastCalledWith(TG_CONFIG_PATH);
    expect([...file.users]).toEqual([user]);
    // A second start keeps the one hold; stop releases it, and a second stop does nothing.
    expect(watch.start()).toBe(true);
    expect(vault.getFileByPath).toHaveBeenCalledTimes(2);
    watch.stop();
    watch.stop();
    expect(file.users.size).toBe(0);
    expect(watch.matches(file as never)).toBe(true);
    expect(watch.matches(new TFile('Types/code-types.md') as never)).toBe(false);
    // An indexed file needs no monitoring and gets no user.
    const indexed = new TgConfigWatch({ getFileByPath: () => new TFile(TG_CONFIG_PATH) as never }, user);
    expect(indexed.start()).toBe(true);
    indexed.stop();
  });
});

describe('tg config roles', () => {
  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Roles read without sync]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Roles read without sync]]
  it('reads roles and their errors whether or not sync is on, and tells listeners once per change', async () => {
    const { adapter, touch, data } = memory({ [TG_CONFIG_PATH]: '{"roles": {"qa": {"purpose": "Test"}, "typo": {"purpose": "x", "selects": []}}}' });
    const roles = new TgConfigRoles(adapter);
    const heard = vi.fn();
    const stop = roles.onChange(heard);
    expect(roles.current()).toEqual({ roles: {}, errors: new Map(), error: null });
    expect(await roles.load()).toBe(true);
    expect(Object.keys(roles.current().roles)).toEqual(['qa']);
    expect(roles.current().errors.get('typo')).toContain('selects');
    // The same text changes nothing, and keeps the object.
    const before = roles.current();
    expect(await roles.load()).toBe(false);
    expect(roles.current()).toBe(before);
    // A broken file is not a file without roles.
    touch(TG_CONFIG_PATH, '{');
    await roles.load();
    expect(roles.current().error).not.toBeNull();
    data.delete(TG_CONFIG_PATH);
    await roles.load();
    expect(roles.current()).toEqual({ roles: {}, errors: new Map(), error: null });
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    touch(TG_CONFIG_PATH, '{"roles": {}}');
    await roles.load();
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('keeps the roles of the newest read, and says when the file cannot be read', async () => {
    let release: (t: string) => void = () => {};
    const reads = [new Promise<string>((r) => (release = r)), Promise.resolve('{"roles": {"new": {"purpose": "n"}}}'), Promise.reject(new Error('EACCES'))];
    const roles = new TgConfigRoles({ exists: async () => true, read: () => reads.shift()! });
    const slow = roles.load();
    await Promise.resolve();
    await roles.load();
    release('{"roles": {"old": {"purpose": "o"}}}');
    expect(await slow).toBe(false);
    expect(Object.keys(roles.current().roles)).toEqual(['new']);
    await roles.load();
    expect(roles.current().error).toContain('EACCES');
  });
});

describe('settings tab', () => {
  // @tg: verifies:: [[tests/schema-notes#Schema folder from tg config#Sync toggle in the settings]] {level: unit}
  // @lat: [[tests/schema-notes#Schema folder from tg config#Sync toggle in the settings]]
  it('offers "Sync settings with .tg/config.json" beside the schema folder, off by default, and routes it through the plugin', async () => {
    const { ObsigraphSettingTab, DEFAULT_SETTINGS } = await import('../src/settings');
    const plugin = {
      settings: { ...DEFAULT_SETTINGS },
      saveSettings: vi.fn(async () => {}),
      setTgConfigSync: vi.fn(async () => {}),
      index: { invalidate: vi.fn() },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t = new ObsigraphSettingTab({} as any, plugin as any);
    const items = t.getSettingDefinitions().flatMap((g) => ('items' in g ? g.items : [g]));
    const names = items.map((i) => (i && 'name' in i ? i.name : ''));
    expect(names.indexOf('Sync settings with .tg/config.json')).toBe(names.indexOf('Schema folder') + 1);
    expect(items[names.indexOf('Sync settings with .tg/config.json')]).toMatchObject({ control: { type: 'toggle', key: 'syncTgConfig' } });
    expect(DEFAULT_SETTINGS.syncTgConfig).toBe(false);
    await t.setControlValue('syncTgConfig', true);
    expect(plugin.setTgConfigSync).toHaveBeenCalledWith(true);
    expect(plugin.saveSettings).not.toHaveBeenCalled();
  });
});
