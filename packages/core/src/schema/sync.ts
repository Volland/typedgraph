import type { Graph } from '../graph/graph.js';
import { canonicalType, edgeSemantics, isPlain } from './inverse.js';
import { applyInverseEdits, planInverseSync, type DeletionPolicy, type InverseAction, type InversePlacement, type SourceOfTruth } from './maintain.js';
import type { SchemaSet } from './schema.js';

/** The inverse-edge options as the Obsidian plugin and the VS Code extension store them. */
export interface InverseSettings {
  inverseOnSave: boolean;
  inversePlacement: InversePlacement;
  inverseHeading: string;
  inversePropertyWinner: SourceOfTruth;
  inverseDeletionWinner: DeletionPolicy;
}

/** What the sync needs from the vault or workspace, so it runs the same in Obsidian, VS Code and tests. */
export interface SyncFiles {
  read(path: string): Promise<string | null>;
  mtime(path: string): number | null;
  /** Rewrite a note from its current text; the function receives that text. */
  process(path: string, fn: (text: string) => string): Promise<void>;
}

export interface SyncResult {
  actions: InverseAction[];
  /** Notes written. */
  written: string[];
}

/**
 * Keep both ends of inverse and symmetric edges written, with the plugin's settings: read the notes
 * the plan needs, plan with {@link planInverseSync}, then rewrite each changed note from its current
 * text, so an edit made in between is kept and the edits it invalidates are dropped.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]]
export async function syncInverseEdges(graph: Graph, set: SchemaSet, files: SyncFiles, settings: InverseSettings, only?: ReadonlySet<string>): Promise<SyncResult> {
  const sem = edgeSemantics(set);
  if (isPlain(sem)) return { actions: [], written: [] };
  // The planner reads the lines of the edges it may touch: both ends of every paired edge in scope.
  const need = new Set<string>();
  for (const e of graph.edges()) {
    const { type } = canonicalType(e.type, sem);
    if (!sem.symmetric.has(type) && !sem.inverseName.has(type)) continue;
    if (only && !only.has(e.source) && !only.has(e.target)) continue;
    need.add(e.source);
    need.add(e.target);
  }
  const texts = new Map<string, string>();
  for (const p of need) {
    const t = await files.read(p);
    if (t !== null) texts.set(p, t);
  }
  const plan = planInverseSync(graph, set, (p) => texts.get(p) ?? null, {
    placement: settings.inversePlacement,
    heading: settings.inverseHeading,
    propertyWinner: settings.inversePropertyWinner,
    deletionWinner: settings.inverseDeletionWinner,
    mtime: (p) => files.mtime(p),
    only,
  });
  const written: string[] = [];
  for (const [path, edits] of plan.edits) {
    await files.process(path, (text) => applyInverseEdits(text, edits).text);
    written.push(path);
  }
  return { actions: plan.actions, written };
}

/** One line saying what a sync did, as both editors show it. */
export function syncSummary(r: SyncResult): string {
  const changes = r.actions.filter((a) => a.kind !== 'skip').length;
  const skipped = r.actions.length - changes;
  if (!changes && !skipped) return 'Every inverse and symmetric edge is written on both ends.';
  return `Inverse edges: ${changes} change${changes === 1 ? '' : 's'} in ${r.written.length} note${r.written.length === 1 ? '' : 's'}${skipped ? `, ${skipped} skipped` : ''}.`;
}

/** Starts and clears the pause timer of `OnSaveSync`. */
export interface SyncTimers {
  set(callback: () => void, ms: number): unknown;
  clear(id: unknown): void;
}

/**
 * Runs a sync for the notes saved since the last run, after a pause, and never for its own writes,
 * so saving a note keeps the notes it links to in step without a loop.
 */
export class OnSaveSync {
  private pending = new Set<string>();
  private own = new Set<string>();
  private timer: unknown = null;

  /** `timers` come from the host: the plugin passes `window`'s, for popout windows, and Node hosts their own. */
  constructor(
    private readonly run: (only: ReadonlySet<string>) => Promise<SyncResult>,
    private readonly delayMs: () => number,
    private readonly timers: SyncTimers,
  ) {}

  /** A note changed in the graph. */
  changed(paths: Iterable<string>): void {
    for (const p of paths) {
      if (this.own.delete(p)) continue;
      this.pending.add(p);
    }
    if (!this.pending.size) return;
    if (this.timer) this.timers.clear(this.timer);
    this.timer = this.timers.set(() => void this.flush(), this.delayMs());
  }

  async flush(): Promise<SyncResult | null> {
    this.timer = null;
    if (!this.pending.size) return null;
    const only = this.pending;
    this.pending = new Set();
    const r = await this.run(only);
    for (const p of r.written) this.own.add(p);
    return r;
  }

  cancel(): void {
    if (this.timer) this.timers.clear(this.timer);
    this.timer = null;
    this.pending.clear();
  }
}
