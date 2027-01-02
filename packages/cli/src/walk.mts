import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Exclusion, type FolderState } from './exclude.mjs';

/**
 * Every file under `root` as a project-relative posix path that `exclusion` does not leave out. Without one that is
 * every file but those in nested `.gitignore` files, `node_modules` and top-level dot entries.
 */
// @tg: implements:: [[openspec:symbol-provider#Source walker]]
export function walkProject(root: string, exclusion = new Exclusion(root)): string[] {
  const out: string[] = [];
  const visit = (rel: string, state: FolderState): void => {
    let names: string[];
    try {
      names = readdirSync(join(root, rel)).sort();
    } catch {
      return;
    }
    for (const name of names) {
      const childRel = rel ? `${rel}/${name}` : name;
      let isDir: boolean;
      try {
        isDir = statSync(join(root, childRel)).isDirectory();
      } catch {
        continue;
      }
      const { excluded, folder } = exclusion.step(state, childRel, isDir);
      if (folder) visit(childRel, folder);
      else if (!isDir && !excluded) out.push(childRel);
    }
  };
  visit('', exclusion.start());
  return out;
}
