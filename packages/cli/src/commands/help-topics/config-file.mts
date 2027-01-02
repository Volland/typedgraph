import { command } from '../../cli.mjs';
import { topicText, type Row } from '../../cli/help.mjs';
import { st } from '../../cli/styling.mjs';
import { CONFIG_FILE, CONFIG_KEYS, TG_GITIGNORE } from '../../config.mjs';

/** `tg help config-file`: where the config file lives, how it is read, and each key it supports. */
// @tg: implements:: [[openspec:tg-cli#Help topics]]
export const configFileTopic = command({
  name: 'config-file',
  aliases: [CONFIG_FILE, 'config.json'],
  summary: st`The project settings file, ${st.loc(CONFIG_FILE)}`,
  help: (fmt) => {
    const derived = TG_GITIGNORE.trim().split('\n').flatMap((f, i) => (i ? [', ', ...st.loc(f)] : st.loc(f)));
    const keys = Object.entries(CONFIG_KEYS).map(([key, meaning]): Row => ({ label: key, pieces: [['cliEnum', key]], description: meaning }));
    return topicText(
      st`Project settings live in ${st.loc(CONFIG_FILE)} in the project root: a JSON object, committed with the project; ${st.loc('.tg/.gitignore')} keeps the derived files beside it (${derived}) out of git. All keys are optional, and command-line options override them. Without the file tg uses the defaults; a file that is not JSON, or a key with a wrong value, is reported by ${st.cmd('tg check')} and the default applies instead. Unknown keys are ignored, except in a role, where one unknown or wrong key makes the whole role unusable.`,
      [['Keys', keys]],
      fmt,
      [
        'Example:',
        '',
        '   {',
        '     "schemaFolder": "Ontology",',
        '     "notes": ["manuscript", "!manuscript/drafts"],',
        '     "sync": { "inverseEdges": { "placement": "end" } },',
        '     "roles": { "reviewer": { "purpose": "Review designs", "select": ["MATCH (d:Decision) RETURN d"] } }',
        '   }',
      ],
    );
  },
});
