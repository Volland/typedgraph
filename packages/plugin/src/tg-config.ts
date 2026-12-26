import {
  TG_CONFIG_PATH,
  checkConfig,
  configFolder,
  DEFAULT_INVERSE_HEADING,
  deserializeConfig,
  frontmatterEdgesOf,
  inverseEdgesOf,
  normalizeFolder,
  parseConfig,
  schemaFolderOf,
  schemaFolderProblem,
  serializeConfig,
  withConfig,
  type DeletionPolicy,
  type InversePlacement,
  type RoleConfig,
  type SourceOfTruth,
  type TgConfig,
  type TgConfigPatch,
} from '@typedgraph/core';
import { TExternalFile, type TAbstractFile, type TFile, type Vault } from 'obsidian';

/** The part of Obsidian's `DataAdapter` the sync uses; it reaches dot folders, which the vault API does not. */
export interface ConfigAdapter {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  mkdir(path: string): Promise<void>;
}

/** The plugin settings "Sync settings with .tg/config.json" keeps in step with the file. */
export interface SyncedSettings {
  schemaFolder: string;
  frontmatterEdges: boolean;
  inversePlacement: InversePlacement;
  inverseHeading: string;
  inversePropertyWinner: SourceOfTruth;
  inverseDeletionWinner: DeletionPolicy;
}

/** How one synced setting is stored in `.tg/config.json`. */
interface SyncedKey<V> {
  /** The value a checked config names, in the form the setting holds it; undefined when it names none. */
  read(config: TgConfig): V | undefined;
  /** The setting's value in the form `read` gives, to compare with the file; null when it cannot be written. */
  normalize(value: V): V | null;
  /** The config patch that stores a normalized value. */
  write(value: V): TgConfigPatch;
  /**
   * What a file without the key means: a setting with this value is not written into such a file, so the file is
   * not filled with defaults. Without one the setting is always written.
   */
  fallback?: V;
}

/** Every synced setting and how it is stored; `schemaFolder` is always written, as the CLI reads it. */
export const SYNCED_KEYS: { [K in keyof SyncedSettings]: SyncedKey<SyncedSettings[K]> } = {
  schemaFolder: {
    read: (c) => schemaFolderOf(c) ?? undefined,
    normalize: (v) => (schemaFolderProblem(v) === null ? normalizeFolder(configFolder(v)) : null),
    write: (v) => ({ schemaFolder: configFolder(v) }),
  },
  frontmatterEdges: {
    read: frontmatterEdgesOf,
    normalize: (v) => v,
    write: (v) => ({ parser: { frontmatterEdges: v } }),
    fallback: false,
  },
  inversePlacement: {
    read: (c) => inverseEdgesOf(c).placement,
    normalize: (v) => v,
    write: (v) => ({ sync: { inverseEdges: { placement: v } } }),
    fallback: 'heading',
  },
  inverseHeading: {
    read: (c) => inverseEdgesOf(c).heading,
    normalize: (v) => v.trim() || null,
    write: (v) => ({ sync: { inverseEdges: { heading: v } } }),
    fallback: DEFAULT_INVERSE_HEADING,
  },
  inversePropertyWinner: {
    read: (c) => inverseEdgesOf(c).propertyWinner,
    normalize: (v) => v,
    write: (v) => ({ sync: { inverseEdges: { propertyWinner: v } } }),
    fallback: 'declared',
  },
  inverseDeletionWinner: {
    read: (c) => inverseEdgesOf(c).deletionWinner,
    normalize: (v) => v,
    write: (v) => ({ sync: { inverseEdges: { deletionWinner: v } } }),
    fallback: 'keep',
  },
};

const SYNCED = Object.keys(SYNCED_KEYS) as (keyof SyncedSettings)[];

/**
 * Two-way sync of the plugin's settings in {@link SYNCED_KEYS} with `.tg/config.json`, so the plugin and the tg
 * CLI read the same schema folder, parse notes alike and write inverse edges alike: `pull` adopts what the file names and `push` writes the
 * settings into the file. {@link TgConfigWatch} says when the file changed.
 */
// @tg: implements:: [[openspec:schema-notes#Schema folder from the project config]]
export class TgConfigSync {
  constructor(
    private readonly adapter: ConfigAdapter,
    private readonly get: () => SyncedSettings,
    private readonly set: (patch: Partial<SyncedSettings>) => Promise<void>,
  ) {}

  exists(): Promise<boolean> {
    return this.adapter.exists(TG_CONFIG_PATH);
  }

  private async read(): Promise<string | null> {
    try {
      if (!(await this.adapter.exists(TG_CONFIG_PATH))) return null;
      return await this.adapter.read(TG_CONFIG_PATH);
    } catch {
      return null;
    }
  }

  /** The settings the file names that differ from the plugin's; empty when there is no file or it agrees. */
  async incoming(): Promise<Partial<SyncedSettings>> {
    const config = parseConfig(await this.read()).config;
    const current = this.get();
    const patch: Partial<SyncedSettings> = {};
    for (const key of SYNCED) {
      const entry = SYNCED_KEYS[key] as SyncedKey<unknown>;
      const value = entry.read(config);
      if (value !== undefined && value !== entry.normalize(current[key])) (patch as Record<string, unknown>)[key] = value;
    }
    return patch;
  }

  /** Adopt the settings the file names that differ from the plugin's, in one change; true when any changed. */
  async pull(): Promise<boolean> {
    const patch = await this.incoming();
    if (!Object.keys(patch).length) return false;
    await this.set(patch);
    return true;
  }

  /**
   * Write the settings into the file, keeping its other keys: each one that differs from what the file says, unless
   * the file does not name it and it has the default value. Nothing is written when the file already agrees.
   */
  async push(): Promise<void> {
    const { raw } = deserializeConfig(await this.read());
    // A file that is not a JSON object belongs to someone; it is left as it is.
    if (raw === null) return;
    const config = checkConfig(raw).config;
    const current = this.get();
    let next = raw;
    for (const key of SYNCED) {
      const entry = SYNCED_KEYS[key] as SyncedKey<unknown>;
      const value = entry.normalize(current[key]);
      if (value === null) continue;
      const stored = entry.read(config);
      if (stored === value || (stored === undefined && 'fallback' in entry && value === entry.fallback)) continue;
      next = withConfig(next, entry.write(value));
    }
    if (next === raw) return;
    try {
      if (!(await this.adapter.exists('.tg'))) await this.adapter.mkdir('.tg');
      await this.adapter.write(TG_CONFIG_PATH, serializeConfig(next));
    } catch {
      // A read-only vault keeps the setting; the next change tries again.
    }
  }
}

/** The roles `.tg/config.json` declares, as the Graph view offers them. */
export interface ProjectRoles {
  /** The roles that can be evaluated. */
  roles: Readonly<Record<string, RoleConfig>>;
  /** Why each broken role cannot be used, by name. */
  errors: ReadonlyMap<string, string>;
  /** Why no role can be read at all, or null. */
  error: string | null;
}

const NO_ROLES: ProjectRoles = { roles: {}, errors: new Map(), error: null };

/**
 * The `roles` of `.tg/config.json`, read whether or not the settings are synced with it. They are never written and
 * are no plugin setting: a role belongs to the project.
 */
// @tg: implements:: [[openspec:graph-view#Roles that cannot be used]]
export class TgConfigRoles {
  private value: ProjectRoles = NO_ROLES;
  private text: string | null = null;
  private loads = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly adapter: Pick<ConfigAdapter, 'exists' | 'read'>) {}

  /** The roles as last read; the same object until the file changes. */
  current(): ProjectRoles {
    return this.value;
  }

  /** Subscribe to changes of the roles; returns an unsubscribe function. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Read the file again; true when its text changed. */
  async load(): Promise<boolean> {
    const load = ++this.loads;
    let text: string | null = null;
    let failed: string | null = null;
    try {
      if (await this.adapter.exists(TG_CONFIG_PATH)) text = await this.adapter.read(TG_CONFIG_PATH);
    } catch (e) {
      // Not the same as a file without roles, which would drop a chosen role as if someone had removed it.
      failed = `${TG_CONFIG_PATH} could not be read: ${e instanceof Error ? e.message : String(e)}`;
    }
    // A later read has the newer text.
    if (load !== this.loads) return false;
    if (failed === null && text === this.text && !this.value.error) return false;
    if (failed !== null && failed === this.value.error) return false;
    this.text = text;
    if (failed !== null) this.value = { ...NO_ROLES, error: failed };
    else {
      const { config, roleErrors, rolesError } = parseConfig(text);
      this.value = { roles: config.roles ?? {}, errors: roleErrors ?? new Map(), error: rolesError ?? null };
    }
    for (const fn of this.listeners) fn();
    return true;
  }
}

/**
 * Change monitoring for `.tg/config.json`. Obsidian does not index dot folders, so `Vault.getFileByPath` returns a
 * `TExternalFile` for it, which reports external changes as vault `modify` events only while it has a user. The
 * watch is that user, keyed by `user`, from `start` until `stop`.
 */
// @tg: implements:: [[openspec:schema-notes#Schema folder from the project config]]
export class TgConfigWatch {
  private file: TFile | null = null;

  constructor(
    private readonly vault: Pick<Vault, 'getFileByPath'>,
    private readonly user: unknown,
  ) {}

  /** Start monitoring the file when it exists and is not monitored yet; true while it is monitored. */
  start(): boolean {
    if (this.file) return true;
    const file = this.vault.getFileByPath(TG_CONFIG_PATH);
    if (!file) return false;
    // `TExternalFile` is missing from Obsidian versions before it, where `instanceof` would throw.
    typeof TExternalFile === 'function' && file instanceof TExternalFile && file.addUser(this.user);
    this.file = file;
    return true;
  }

  /** Stop monitoring; the last user's release also clears Obsidian's cached data for the file. */
  stop(): void {
    const file = this.file;
    if (!file) return;
    this.file = null;
    typeof TExternalFile === 'function' && file instanceof TExternalFile && file.removeUser(this.user);
  }

  /** True for a vault event about `.tg/config.json`. */
  matches(file: TAbstractFile): boolean {
    return file.path === TG_CONFIG_PATH;
  }
}

/**
 * Settings just loaded: a new configuration (`isNew`, no saved data yet) turns sync on when the vault has a
 * `.tg/config.json`, and with sync on the settings the file names replace the plugin's.
 */
// @tg: implements:: [[openspec:schema-notes#Schema folder from the project config]]
export async function syncOnLoad(settings: { syncTgConfig: boolean }, isNew: boolean, sync: Pick<TgConfigSync, 'exists' | 'pull'>): Promise<void> {
  if (isNew) settings.syncTgConfig = await sync.exists().catch(() => false);
  if (settings.syncTgConfig) await sync.pull();
}
