import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register } from '../cli.mjs';
import { planRecord } from '../write.mjs';
import { writeCommand } from './write-output.mjs';

// @tg: implements:: [[openspec:tg-write#Record command]]
// @tg: implements:: [[openspec:tg-write#Dry run and base hash]]
export const record = command({
  name: 'record',
  group: EDIT_GROUP,
  summary: 'Add a typed section (a decision, constraint, concept...) to the lat.md docs: a diff first, written with --write',
  args: [{ name: 'type', kind: 'string', required: true, description: 'the type of the section, as tg ontology lists it' }],
  flags: {
    title: { kind: 'string', placeholder: 'text', required: true, description: 'the section heading: one line, at most 120 characters' },
    summary: { kind: 'string', placeholder: 'text', required: true, description: 'the leading paragraph: one paragraph, at most 250 characters' },
    body: { kind: 'string', placeholder: 'markdown', description: 'the rest of the section, in place of the type\'s template' },
    edge: { kind: 'string', placeholder: 'edge', repeatable: true, description: 'a typed edge line, type:: [[target]] {props}; repeat for more' },
    file: { kind: 'string', placeholder: 'path', description: 'the lat.md file to add it to, when several are typed with the type' },
    'proposed-by': { kind: 'string', placeholder: 'target', description: 'add proposed_by:: [[target]] (tg mcp sets it for agents)' },
    write: { kind: 'bool', description: 'write the change; without it nothing is written' },
    base: { kind: 'string', placeholder: 'hash', description: 'with --write, refuse when the file changed since the dry run that printed this base' },
    'no-decided-by': { kind: 'bool', description: 'refuse any decided_by edge (tg mcp sets it: only people decide)' },
  },
  exitCodes: {
    [EXIT_OK]: 'section written, or previewed without --write',
    [EXIT_FINDINGS]: 'not written: the section would add findings, or the file changed since the dry run',
    [EXIT_ERROR]: 'usage error, a bad title, summary, props or edge, or decided_by with --no-decided-by',
  },
  run(ctx, args, flags) {
    if (!args[0] || flags.get('title') === undefined || flags.get('summary') === undefined) {
      ctx.err('tg record needs a type, --title and --summary\n');
      return EXIT_ERROR;
    }
    return writeCommand(
      ctx,
      (project) => planRecord(project, { type: args[0]!, title: flags.get('title'), summary: flags.get('summary'), body: flags.get('body'), edges: flags.get('edge') ?? [], file: flags.get('file'), proposedBy: flags.get('proposed-by') }),
      { write: flags.get('write') === true, base: flags.get('base'), refuseDecidedBy: flags.get('no-decided-by') === true },
    );
  },
});

register(record);
