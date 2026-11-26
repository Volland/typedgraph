import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => ({ App: class App {}, PluginSettingTab: class PluginSettingTab {}, Setting: class Setting {} }));

const { ObsigraphSettingTab, DEFAULT_SETTINGS } = await import('../src/settings');

function tab() {
  const reindex = vi.fn(async () => {});
  const refresh = vi.fn(async () => {});
  const plugin = {
    settings: { ...DEFAULT_SETTINGS },
    saveSettings: vi.fn(async () => {}),
    setCodeMode: vi.fn(async () => {}),
    requestReindex: vi.fn(),
    hasScope: vi.fn(() => false),
    index: { reindex, invalidate: vi.fn(), code: { refresh } },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { t: new ObsigraphSettingTab({} as any, plugin as any), plugin, reindex, refresh };
}

describe('settings tab', () => {
  // @tg: verifies:: [[tests/edge-settings#Toggles in the settings tab]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/edge-settings#Toggles in the settings tab]]
  // @tg: verifies:: [[openspec:graph-model#Edge options as plugin settings#Defaults]]
  it('offers the edge options as toggles, off by default, and the AsciiDoc option, in the declarative settings', () => {
    const { t, plugin } = tab();
    const items = t.getSettingDefinitions().flatMap((g) => ('items' in g ? g.items : [g]));
    const toggle = (name: string) => items.find((i) => i !== undefined && 'name' in i && i.name === name);
    expect(toggle('Frontmatter links as edges')).toMatchObject({ control: { type: 'toggle', key: 'frontmatterEdges' } });
    expect(toggle('Plain links as links_to edges')).toMatchObject({ control: { type: 'toggle', key: 'linkEdges' } });
    expect(toggle('AsciiDoc notes')).toMatchObject({ control: { type: 'toggle', key: 'asciidoc' } });
    expect(plugin.settings.frontmatterEdges).toBe(false);
    expect(plugin.settings.linkEdges).toBe(false);
  });

  // @tg: verifies:: [[tests/edge-settings#Changing a toggle re-indexes]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/edge-settings#Changing a toggle re-indexes]]
  // @tg: verifies:: [[openspec:graph-model#Edge options as plugin settings]]
  it('re-indexes the vault when an edge or AsciiDoc option changes, and only then', async () => {
    const { t, plugin, reindex } = tab();
    await t.setControlValue('linkEdges', true);
    expect(plugin.settings.linkEdges).toBe(true);
    await t.setControlValue('frontmatterEdges', true);
    expect(reindex).toHaveBeenCalledTimes(2);
    await t.setControlValue('asciidoc', false);
    expect(reindex).toHaveBeenCalledTimes(3);
    await t.setControlValue('showDiagnostics', false);
    expect(reindex).toHaveBeenCalledTimes(3);
  });

  // @tg: verifies:: [[tests/edge-settings#Declarative settings match the legacy tab]] {since: "2026-10-13", level: unit}
  // @lat: [[tests/edge-settings#Declarative settings match the legacy tab]]
  it('lists every legacy setting in the declarative settings', () => {
    const { t } = tab();
    const keys = t
      .getSettingDefinitions()
      .flatMap((g) => ('items' in g ? (g.items ?? []) : [g]))
      .flatMap((i) => (i && 'control' in i && i.control ? [i.control.key] : []));
    expect(keys).toEqual(
      expect.arrayContaining(['defaultBackend', 'maxElements', 'maxPathDepth', 'refreshDebounceMs', 'codeMode', 'codeRoot', 'sidecarUrl', 'schemaFolder', 'schemaBaseIri', 'frontmatterEdges', 'linkEdges', 'asciidoc', 'showDiagnostics']),
    );
  });

  // @tg: verifies:: [[tests/inverse-edges#Plugin writes inverse edges on command and on save]] {level: unit}
  // @lat: [[tests/inverse-edges#Plugin writes inverse edges on command and on save]]
  it('offers the inverse edge options, off, declared and keep by default', async () => {
    const { t, plugin } = tab();
    const items = t.getSettingDefinitions().flatMap((g) => ('items' in g ? (g.items ?? []) : [g]));
    const keys = items.flatMap((i) => (i && 'control' in i && i.control ? [i.control.key] : []));
    expect(keys).toEqual(expect.arrayContaining(['inverseOnSave', 'inversePlacement', 'inverseHeading', 'inversePropertyWinner', 'inverseDeletionWinner']));
    expect([plugin.settings.inverseOnSave, plugin.settings.inversePlacement, plugin.settings.inversePropertyWinner, plugin.settings.inverseDeletionWinner]).toEqual([false, 'heading', 'declared', 'keep']);
    await t.setControlValue('inverseHeading', '  ');
    expect(plugin.settings.inverseHeading).toBe('Relations');
  });

  it('applies the legacy side effects: code mode, code folder and base IRI', async () => {
    const { t, plugin, refresh } = tab();
    await t.setControlValue('codeMode', 'all');
    await t.setControlValue('codeMode', 'bogus');
    expect(plugin.setCodeMode.mock.calls).toEqual([['all'], ['off']]);
    await t.setControlValue('codeRoot', '  src/app ');
    expect(plugin.settings.codeRoot).toBe('src/app');
    expect(refresh).toHaveBeenCalledTimes(1);
    await t.setControlValue('schemaBaseIri', '   ');
    expect(plugin.settings.schemaBaseIri).toBe(DEFAULT_SETTINGS.schemaBaseIri);
    await t.setControlValue('schemaBaseIri', ' urn:x: ');
    expect(plugin.settings.schemaBaseIri).toBe('urn:x:');
  });
});
