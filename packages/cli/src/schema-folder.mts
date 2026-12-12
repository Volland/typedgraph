import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isSchemaNote, MISSING_ONTOLOGY, noOntologyMessage, type NoteInput } from '@typedgraph/core';
import type { ExistingNote } from '@typedgraph/core/src/shacl.js';
import { parseNote } from '@typedgraph/node-vault';

/** Finding code of `tg validate` and `tg ontology check`, and the code `--ignore` takes in `tg cypher` and `tg ontology`, when there is no ontology to read. */
export { MISSING_ONTOLOGY };

/**
 * The "No ontology declared" message of `tg ontology` when `folder` (relative
 * to `root`, with a trailing slash) gives no schema notes (`isSchemaNote` in
 * core): it is missing, is not a directory, or none of the markdown notes
 * directly inside it has frontmatter that parses as a YAML mapping; null when
 * it holds at least one.
 */
// @tg: implements:: [[openspec:tg-cli#Schema folder required]]
// @tg: implements:: [[cli#Code ontology#Schema folder required]] {since: "2026-11-26"}
// @lat: [[cli#Code ontology#Schema folder required]]
export function missingOntology(root: string, folder: string): string | null {
  const notes = readSchemaNotes(root, folder);
  return notes.some((n) => isSchemaNote(n, folder)) ? null : noOntologyMessage(folder, notes);
}

/** A markdown note directly in the schema folder, with its frontmatter parsed as `tg validate` parses it. */
export type SchemaFolderNote = ExistingNote & Required<Pick<NoteInput, 'frontmatterError'>>;

/** Markdown notes directly in the schema folder, with parsed frontmatter, or why it could not be read. */
export function readSchemaNotes(vault: string, folder: string): SchemaFolderNote[] {
  const dir = join(vault, folder);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && statSync(join(dir, f)).isFile())
    .sort()
    .map((f) => {
      const { path, text, frontmatter, frontmatterError } = parseNote(`${folder}${f}`, readFileSync(join(dir, f), 'utf8'), 'md');
      return { path, text, frontmatter, frontmatterError };
    });
}

