import { describe, expect, it } from 'vitest';
import { MISSING_ONTOLOGY, noOntologyMessage, validateVault, type NoteInput } from '../src/index.js';

const note = (path: string, frontmatter: Record<string, unknown> | null = null, text = ''): NoteInput => ({ path, text, frontmatter });

// @tg: verifies:: [[openspec:tg-validate#Missing ontology]]
describe('validateVault without schema notes', () => {
  it('puts a missing-ontology error on the schema folder first, also with schemaOnly', () => {
    const notes = [note('a.md', { type: 'Task' })];
    const expected = { code: MISSING_ONTOLOGY, severity: 'error', path: 'Types', line: null, message: noOntologyMessage('Types/') };
    expect(validateVault(notes)[0]).toEqual(expected);
    expect(validateVault(notes, { schemaOnly: true })).toEqual([expected]);
    expect(expected.message).toBe('No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.');
  });

  it('names the configured folder and ignores notes below it or that are not markdown', () => {
    const notes = [note('Schemas/sub/Task.md', { schema: {} }), note('Schemas/Task.adoc', { schema: {} })];
    const found = validateVault(notes, { schemaFolder: 'Schemas' });
    expect(found.filter((f) => f.code === MISSING_ONTOLOGY).map((f) => [f.path, f.message])).toEqual([['Schemas', noOntologyMessage('Schemas/')]]);
  });

  it('reports nothing about the ontology when a schema note lies directly in the folder', () => {
    const notes = [note('Types/Task.md', { schema: {} }), note('a.md', { type: 'Task' })];
    expect(validateVault(notes).map((f) => f.code)).not.toContain(MISSING_ONTOLOGY);
  });
});
