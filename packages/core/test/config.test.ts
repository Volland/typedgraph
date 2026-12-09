import { describe, expect, it } from 'vitest';
import { checkConfig, deserializeConfig, parseConfig, schemaFolderOf, serializeConfig, templatesFolderOf, withConfig, withSchemaFolder } from '../src/index.js';

describe('.tg/config.json', () => {
  it('parses a missing, broken and valid file, keeping what is not broken', () => {
    expect(parseConfig(null)).toEqual({ config: { notes: [] }, error: null });
    expect(parseConfig('{').error).toMatch(/^\.tg\/config\.json: /);
    expect(parseConfig('[1]')).toEqual({ config: { notes: [] }, error: '.tg/config.json: must be a JSON object' });
    expect(parseConfig('{"notes": ["a/**/*.adoc"], "schemaFolder": "Ontology", "templatesFolder": "Tpl"}')).toEqual({
      config: { notes: ['a/**/*.adoc'], schemaFolder: 'Ontology', templatesFolder: 'Tpl' },
      error: null,
    });
    expect(checkConfig({ notes: 'x', schemaFolder: '../up', templatesFolder: 'Tpl' })).toEqual({
      config: { notes: [], templatesFolder: 'Tpl' },
      error: '.tg/config.json: "notes" must be a list of glob strings; .tg/config.json: "schemaFolder" must stay inside the project',
    });
  });

  it('names the folders with a trailing slash, or null', () => {
    expect(schemaFolderOf({ notes: [], schemaFolder: './docs/types/' })).toBe('docs/types/');
    expect(schemaFolderOf({ notes: [] })).toBeNull();
    expect(templatesFolderOf({ notes: [], templatesFolder: 'Tpl' })).toBe('Tpl/');
    expect(templatesFolderOf({ notes: [] })).toBeNull();
  });

  it('merges a patch keeping other keys and their order, and writes indented JSON', () => {
    const { raw } = deserializeConfig('{"custom": 1, "schemaFolder": "Types"}');
    expect(Object.keys(withConfig(raw!, { notes: ['*.adoc'], schemaFolder: 'Ontology' }))).toEqual(['custom', 'schemaFolder', 'notes']);
    expect(serializeConfig(withSchemaFolder(raw!, './Ontology/'))).toBe('{\n  "custom": 1,\n  "schemaFolder": "Ontology"\n}\n');
    expect(deserializeConfig(null).raw).toEqual({});
  });
});
