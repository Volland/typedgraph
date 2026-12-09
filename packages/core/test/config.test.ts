import { describe, expect, it } from 'vitest';
import { checkConfig, deserializeConfig, frontmatterEdgesOf, parseConfig, schemaFolderOf, serializeConfig, templatesFolderOf, withConfig, withSchemaFolder } from '../src/index.js';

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

  it('checks the parser options and merges a patch into parser key by key', () => {
    expect(parseConfig('{"parser": {"frontmatterEdges": true, "custom": 1}}')).toEqual({ config: { notes: [], parser: { frontmatterEdges: true } }, error: null });
    expect(frontmatterEdgesOf(parseConfig('{"parser": {"frontmatterEdges": false}}').config)).toBe(false);
    expect(frontmatterEdgesOf({ notes: [] })).toBeUndefined();
    expect(checkConfig({ notes: ['a'], parser: [] })).toEqual({ config: { notes: ['a'] }, error: '.tg/config.json: "parser" must be an object' });
    expect(checkConfig({ parser: { frontmatterEdges: 'yes' } })).toEqual({ config: { notes: [], parser: {} }, error: '.tg/config.json: "parser.frontmatterEdges" must be true or false' });
    expect(withConfig({ parser: { custom: 1, frontmatterEdges: true } }, { parser: { frontmatterEdges: false } })).toEqual({ parser: { custom: 1, frontmatterEdges: false } });
    expect(withConfig({ parser: 'oops' }, { parser: { frontmatterEdges: true } })).toEqual({ parser: { frontmatterEdges: true } });
  });
});
