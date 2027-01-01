import { statSync } from 'node:fs';
import { join } from 'node:path';
import { Project } from '../../cli/src/project.mjs';
import { walkProject } from '../../cli/src/walk.mjs';
import { CONFIG_PATH } from './config.mjs';
import { Model } from './model.mjs';
import { limited, SHOW_ALL } from './show.js';
import type { Show } from './types.js';
import type { Word } from './words.js';

/** How often the files are checked while a page is open. */
const CHECK_MS = 1000;

/**
 * The current model of a project. The files' times and sizes are compared once a second while a page listens, and
 * before an answer when nobody does; a change builds a new model, which replaces the old one only if that worked.
 */
// @tg: implements:: [[openspec:explorer#Live files]]
// @tg: implements:: [[explorer#Files checked, not watched]]
// @lat: [[explorer#Files checked, not watched]]
export class LiveProject {
  model: Model;
  /** Grows with every change of the content or of `error`. */
  stamp = 1;
  /** Why the files could not be read last time. */
  error: string | null = null;
  private seen: string;
  private checkedAt = Date.now();
  private listeners = new Set<() => void>();
  private timer: NodeJS.Timeout | null = null;

  /** Throws when the project cannot be read at first. */
  constructor(readonly root: string, private readonly words: Word[] = [], /** Asked with every reading. */ private readonly show: () => Show = () => SHOW_ALL) {
    this.seen = this.signature();
    this.model = new Model(new Project(root), words, show());
  }

  /** Every file a model reads, with its time and size. */
  private signature(): string {
    const project = new Project(this.root);
    const files = new Set([...walkProject(this.root), ...project.mdFiles(), ...project.specPaths(), '.tg/config.json', CONFIG_PATH, '.gitignore']);
    return [...files].map((f) => {
      try {
        const s = statSync(join(this.root, f));
        return `${f}\t${s.mtimeMs}\t${s.size}\t${s.mode}`;
      } catch {
        return f;
      }
    }).join('\n');
  }

  /** What to answer when something fails; the reason may name a file that is left out. */
  problem(e: unknown): string {
    return limited(this.model.show) ? 'This cannot be shown.' : e instanceof Error ? e.message : String(e);
  }

  /** Look for changes now. */
  check(): void {
    let now: string;
    let model: Model | null = null;
    let error: string | null = null;
    try {
      now = this.signature();
      if (now === this.seen) return;
      model = new Model(new Project(this.root), this.words, this.show());
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      now = `error: ${error}`;
      if (now === this.seen) return;
    } finally {
      this.checkedAt = Date.now();
    }
    this.seen = now;
    if (model) this.model = model;
    this.error = error;
    this.stamp++;
    for (const l of this.listeners) l();
  }

  /** Check unless that was done within the last interval. */
  refresh(): void {
    if (Date.now() - this.checkedAt >= CHECK_MS) this.check();
  }

  /** Call `listener` after every change; returns the way to stop. */
  listen(listener: () => void): () => void {
    this.listeners.add(listener);
    this.timer ??= setInterval(() => this.check(), CHECK_MS);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size || !this.timer) return;
      clearInterval(this.timer);
      this.timer = null;
    };
  }
}
