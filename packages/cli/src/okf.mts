import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OkfNote } from '@obsigraph/core';
import { parseNote } from '@obsigraph/node-vault';
import { walkProject } from './walk.mjs';

/** Read every markdown file under `dir` with its frontmatter parsed as YAML, plus the paths of all other files. */
export function readOkfNotes(dir: string): { notes: OkfNote[]; others: string[] } {
  const notes: OkfNote[] = [];
  const others: string[] = [];
  for (const path of walkProject(dir)) {
    if (!path.toLowerCase().endsWith('.md')) {
      others.push(path);
      continue;
    }
    notes.push(parseNote(path, readFileSync(join(dir, path), 'utf8'), 'md'));
  }
  return { notes, others };
}
