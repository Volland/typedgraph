import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without types
import { CONFIG_SCHEMA_FILE, configSchemaText } from '../../../scripts/build-config-schema.mjs';
import { CONFIG_FOLDER_PATTERN, configFolder, DEFAULT_INVERSE_HEADING, DEFAULT_SCHEMA_FOLDER, INVERSE_EDGE_CHOICES, DEFAULT_TEMPLATES_FOLDER, schemaFolderProblem } from '../src/index.js';

const schema = JSON.parse(readFileSync(join(import.meta.dirname, '../../../spec/tg-config.schema.json'), 'utf8'));
const validate = new Ajv({ strict: false }).compile(schema);

describe('JSON Schema of .tg/config.json', () => {
  // @lat: [[tests/cli-core#Config file schema#Generated from TgConfigFile]]
  it('is the one generated from TgConfigFile (run npm run build:config-schema)', () => {
    expect(readFileSync(CONFIG_SCHEMA_FILE, 'utf8')).toBe(configSchemaText());
  }, 60_000);

  // @lat: [[tests/cli-core#Config file schema#Keys and types]]
  it('accepts a config and $schema, and rejects unknown keys and wrong types', () => {
    expect(validate({ $schema: './schema.json', notes: ['book/**/*.adoc'], schemaFolder: 'Ontology', templatesFolder: './docs/tpl/' })).toBe(true);
    expect(validate({})).toBe(true);
    expect(validate({ schemaFoler: 'Ontology' })).toBe(false);
    expect(validate({ notes: 'book/**/*.adoc' })).toBe(false);
    expect(validate({ schemaFolder: 3 })).toBe(false);
    expect(validate({ parser: { frontmatterEdges: true } })).toBe(true);
    expect(validate({ parser: { frontmatterEdges: 'yes' } })).toBe(false);
    expect(validate({ parser: { frontmatterEdge: true } })).toBe(false);
    expect(validate({ sync: { inverseEdges: { placement: 'frontmatter', heading: 'Links', propertyWinner: 'last-edited', deletionWinner: 'keep' } } })).toBe(true);
    expect(validate({ sync: { inverseEdges: { placement: 'sideways' } } })).toBe(false);
    expect(validate({ sync: { inverseEdges: { heading: ' ' } } })).toBe(false);
    expect(validate({ sync: { inverseEdges: { onSave: true } } })).toBe(false);
    expect(validate({ parser: { inverseEdges: {} } })).toBe(false);
    expect(schema.properties.sync.properties.inverseEdges.properties.deletionWinner.enum).toEqual([...INVERSE_EDGE_CHOICES.deletionWinner]);
    expect(schema.properties.sync.properties.inverseEdges.properties.heading.default).toBe(DEFAULT_INVERSE_HEADING);
    expect(schema.properties.schemaFolder.default).toBe(configFolder(DEFAULT_SCHEMA_FOLDER));
    expect(schema.properties.templatesFolder.default).toBe(configFolder(DEFAULT_TEMPLATES_FOLDER));
  });

  // @lat: [[tests/cli-core#Config file schema#Folder pattern agrees with tg]]
  it('checks folders the way schemaFolderProblem does', () => {
    for (const key of ['schemaFolder', 'templatesFolder']) expect(schema.properties[key].pattern).toBe(CONFIG_FOLDER_PATTERN);
    const pattern = new RegExp(CONFIG_FOLDER_PATTERN, 'u');
    const values = ['Types', 'Types/', './Types', ' Ontology ', 'docs/types/', 'docs\\types', 'a..b', '..a/b', 'a/..b', 'a/b..', '.hidden', './.x', 'x/./y',
      '', ' ', '.', './', './.', '././', '/', '//', '\\', './/', './/x', '/abs', '\\abs', 'C:/x', 'c:', ' /x',
      '..', '../up', '..\\up', 'a/..', 'a/../b', 'a\\..\\b', './../x', ' ../x', 'a/.. ', 'a/../', 'a/.. /', '.. '];
    for (const v of values) expect(pattern.test(v), JSON.stringify(v)).toBe(schemaFolderProblem(v) === null);
    for (const key of ['schemaFolder', 'templatesFolder']) {
      expect(validate({ [key]: '../up' })).toBe(false);
      expect(validate({ [key]: 'Ontology' })).toBe(true);
    }
  });
});
