import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { noteFormat, type OkfNote } from '@typedgraph/core';
import { parseNote } from '@typedgraph/node-vault';
import { walkProject } from './walk.mjs';

/**
 * Read every markdown file under `dir` with its frontmatter parsed as YAML, plus the paths of all other files.
 * With `asciidoc`, `.adoc` notes are read too, so that an export can report them as left out.
 */
export function readOkfNotes(dir: string, options: { asciidoc?: boolean } = {}): { notes: OkfNote[]; others: string[] } {
  const notes: OkfNote[] = [];
  const others: string[] = [];
  for (const path of walkProject(dir)) {
    const adoc = options.asciidoc === true && noteFormat(path) === 'adoc';
    if (!adoc && !path.toLowerCase().endsWith('.md')) {
      others.push(path);
      continue;
    }
    notes.push(parseNote(path, readFileSync(join(dir, path), 'utf8'), adoc ? 'adoc' : 'md'));
  }
  return { notes, others };
}
