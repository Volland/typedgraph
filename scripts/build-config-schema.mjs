// Generate spec/tg-config.schema.json, the JSON Schema of `.tg/config.json`, from the `TgConfigFile` type in
// packages/core/src/config.ts with ts-json-schema-generator. Run `npm run config-schema` after changing the type;
// packages/core/test/config-schema.test.ts fails while the committed file is stale.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGenerator } from 'ts-json-schema-generator';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_SCHEMA_FILE = join(ROOT, 'spec/tg-config.schema.json');

/** The schema as the committed file holds it: indented JSON with a final newline. */
export function configSchemaText() {
  const schema = createGenerator({
    path: join(ROOT, 'packages/core/src/config.ts'),
    type: 'TgConfigFile',
    expose: 'none',
    topRef: false,
    skipTypeCheck: true,
    additionalProperties: false,
    sortProps: false,
    extraTags: ['patternErrorMessage'],
  }).createSchema('TgConfigFile');
  const { $schema, description: _, definitions, ...rest } = schema;
  // VS Code renders `markdownDescription` (the doc comments use backticks) and falls back to `description`.
  const describe = (props) => {
    for (const prop of Object.values(props ?? {})) {
      if (prop.description) prop.markdownDescription = prop.description;
      describe(prop.properties);
      // A key with a short and a long form, such as `code`, describes the keys of the long one.
      for (const form of prop.anyOf ?? []) describe(form.properties);
      // A map of named objects, such as `roles`, describes its values.
      describe(prop.additionalProperties?.properties);
    }
  };
  describe(rest.properties);
  return `${JSON.stringify(
    {
      $schema,
      title: 'tg project config (.tg/config.json)',
      description: 'The committed config of a Typed Graph project, read by the tg CLI, the Obsidian plugin and the VS Code extension. Generated from TgConfigFile in packages/core/src/config.ts.',
      ...rest,
      ...(definitions && Object.keys(definitions).length ? { definitions } : {}),
    },
    null,
    2,
  )}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(CONFIG_SCHEMA_FILE, configSchemaText());
  console.log(`wrote ${CONFIG_SCHEMA_FILE}`);
}
