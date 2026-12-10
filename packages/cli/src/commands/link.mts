import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register } from '../cli.mjs';
import { planLink } from '../write.mjs';
import { writeCommand } from './write-output.mjs';

// @tg: implements:: [[openspec:tg-write#Link command]]
// @tg: implements:: [[openspec:tg-write#Dry run and base hash]]
export const link = command({
  name: 'link',
  group: EDIT_GROUP,
  summary: 'Add one typed edge line to an existing lat.md section: a diff first, written with --write',
  args: [
    { name: 'section', kind: 'string', required: true, description: 'the section, as tg locate prints it' },
    { name: 'edge-type', kind: 'string', required: true, description: 'a declared edge type, such as supersedes' },
    { name: 'target', kind: 'string', required: true, description: 'the link target: a section, spec requirement or code symbol' },
  ],
  flags: {
    props: { kind: 'string', placeholder: 'yaml', description: 'edge properties as a flat mapping, such as {since: "2.3"}' },
    negative: { kind: 'bool', description: 'write the edge with a leading minus (knowingly in conflict)' },
    write: { kind: 'bool', description: 'write the change; without it nothing is written' },
    base: { kind: 'string', placeholder: 'hash', description: 'with --write, refuse when the file changed since the dry run that printed this base' },
    'no-decided-by': { kind: 'bool', description: 'refuse any decided_by edge (tg mcp sets it: only people decide)' },
  },
  exitCodes: {
    [EXIT_OK]: 'edge written, previewed, or already present',
    [EXIT_FINDINGS]: 'not written: the edge would add findings, or the file changed since the dry run',
    [EXIT_ERROR]: 'usage error, no such section, a bad edge type, target or props, or decided_by with --no-decided-by',
  },
  run(ctx, args, flags) {
    if (args.length !== 3) {
      ctx.err('tg link needs a section, an edge type and a target\n');
      return EXIT_ERROR;
    }
    if (flags.get('no-decided-by') === true && args[1]!.trim() === 'decided_by') {
      ctx.err('only people decide: an agent may not write decided_by; record who proposed it with proposed_by\n');
      return EXIT_ERROR;
    }
    return writeCommand(ctx, (project) => planLink(project, { section: args[0]!, edgeType: args[1]!, target: args[2]!, props: flags.get('props'), negative: flags.get('negative') === true }), {
      write: flags.get('write') === true,
      base: flags.get('base'),
      refuseDecidedBy: flags.get('no-decided-by') === true,
    });
  },
});

register(link);
