import { describe, expect, it } from 'vitest';
import { isSchemaNote, MISSING_ONTOLOGY, noOntologyMessage, validateVault, type NoteInput } from '../src/index.js';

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

  it('counts only notes whose frontmatter parses as a YAML mapping', () => {
    expect(isSchemaNote(note('Types/Task.md', { schema: {} }), 'Types/')).toBe(true);
    expect(isSchemaNote(note('Types/Task.md', null), 'Types/')).toBe(false);
    expect(isSchemaNote({ ...note('Types/Task.md', null), frontmatterError: 'frontmatter is not valid YAML' }, 'Types/')).toBe(false);
    const notes = [note('Types/plain.md', null, '# Notes\n')];
    expect(validateVault(notes)[0]?.code).toBe(MISSING_ONTOLOGY);
  });

  it('tells a folder without markdown notes from one whose markdown notes are no schema notes', () => {
    expect(noOntologyMessage('Types/')).toBe('No ontology declared: Types/ has no schema notes. Run tg init to install one of the packaged ontologies, or add schema notes to Types/.');
    const tail = 'A schema note declares its types in YAML frontmatter: fix the notes meant as schema notes, or run tg init to install one of the packaged ontologies.';
    expect(noOntologyMessage('Types', [note('Types/README.md', null, '# Read me\n')])).toBe(`No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. ${tail}`);
    expect(noOntologyMessage('Types/', [note('Types/empty.md', null, '---\n---\n')])).toContain('empty.md has empty frontmatter.');
    const many = ['a', 'b', 'c', 'd', 'e'].map((x) => note(`Types/${x}.md`, null, '# X\n'));
    expect(noOntologyMessage('Types/', many)).toBe(`No ontology declared: Types/ has 5 markdown notes, but none of them is a schema note: a.md has no frontmatter, b.md has no frontmatter, c.md has no frontmatter, and 2 more. ${tail}`);
    // validateVault names only the markdown notes directly in the folder.
    const found = validateVault([note('Types/README.md', null, '# Read me\n'), note('Types/sub/x.md', null), note('Types/x.adoc', null), note('a.md', { type: 'Task' })]);
    expect(found[0]?.message).toBe(`No ontology declared: Types/ has one markdown note, but it is not a schema note: README.md has no frontmatter. ${tail}`);
  });

  it('reports nothing about the ontology when a schema note lies directly in the folder', () => {
    const notes = [note('Types/Task.md', { schema: {} }), note('a.md', { type: 'Task' })];
    expect(validateVault(notes).map((f) => f.code)).not.toContain(MISSING_ONTOLOGY);
  });
});
