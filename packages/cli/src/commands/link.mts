import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, jsonFlag } from '../cli.mjs';
import { planLink, planUnlink } from '../write.mjs';
import { writeCommand } from './write-output.mjs';
import { st } from '../cli/styling.mjs';

// @tg: implements:: [[openspec:tg-write#Link command]] {reviewed: "fp:f840779adaab"}
// @tg: implements:: [[openspec:tg-write#Dry run and base hash]] {reviewed: "fp:f840779adaab"}
export const link = command({
  name: 'link',
  group: EDIT_GROUP,
  summary: st`Add one typed edge line to a lat.md section or a code declaration: a diff first, written with ${st.flag('--write')}`,
  seeAlso: [{ type: 'topic', target: ['diagnostics'] }],
  args: [
    { name: 'section', kind: 'string', required: true, complete: 'section', description: st`the section, as ${st.cmd('tg locate')} prints it, or a code declaration as ${st.value('src/a.ts#Class#method')}` },
    { name: 'edge-type', kind: 'string', required: true, description: st`a declared edge type, such as ${st.edge('supersedes')}` },
    { name: 'target', kind: 'string', required: true, complete: ['section', 'file'], description: 'the link target: a section, spec requirement or code symbol' },
  ],
  flags: {
    json: jsonFlag('pretty'),
    props: { kind: 'string', placeholder: 'yaml', description: st`edge properties as a flat mapping, such as ${st.value('{since: "2.3"}')}` },
    negative: { kind: 'bool', description: 'write the edge with a leading minus (knowingly in conflict)' },
    write: { kind: 'bool', description: 'write the change; without it nothing is written' },
    base: { kind: 'string', placeholder: 'hash', description: st`with ${st.flag('--write')}, refuse when the file changed since the dry run that printed this base` },
    'no-decided-by': { kind: 'bool', description: st`refuse any ${st.edge('decided_by')} edge (${st.cmd('tg mcp')} sets it: only people decide)` },
  },
  exitCodes: {
    [EXIT_OK]: 'edge written, previewed, or already present',
    [EXIT_FINDINGS]: 'not written: the edge would add findings, or the file changed since the dry run',
    [EXIT_ERROR]: st`usage error, no such section, a bad edge type, target or props, or ${st.edge('decided_by')} with ${st.flag('--no-decided-by')}`,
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

// @tg: implements:: [[openspec:tg-write#Unlink command]]
export const unlink = command({
  name: 'unlink',
  group: EDIT_GROUP,
  summary: st`Remove a typed edge from a lat.md section or a code declaration: a diff first, written with ${st.flag('--write')}`,
  seeAlso: [{ type: 'topic', target: ['diagnostics'] }],
  args: [
    { name: 'section', kind: 'string', required: true, complete: 'section', description: st`the section, or a code declaration as ${st.value('src/a.ts#Class#method')}` },
    { name: 'edge-type', kind: 'string', required: true, description: st`the edge type of the edge to remove` },
    { name: 'target', kind: 'string', required: true, complete: ['section', 'file'], description: 'the link target of the edge' },
  ],
  flags: {
    json: jsonFlag('pretty'),
    props: { kind: 'string', placeholder: 'yaml', description: st`properties of the edge to remove, such as ${st.value('{ticket: "PLAT-481"}')}: it may have others, but an edge with exactly these wins; ${st.value("'{}'")} is the edge without properties` },
    all: { kind: 'bool', description: 'remove every edge that matches; without it nothing is removed when different edges match' },
    negative: { kind: 'bool', description: 'remove an edge written with a leading minus; without it only edges without one match' },
    write: { kind: 'bool', description: 'write the change; without it nothing is written' },
    base: { kind: 'string', placeholder: 'hash', description: st`with ${st.flag('--write')}, refuse when the file changed since the dry run that printed this base` },
  },
  exitCodes: {
    [EXIT_OK]: 'edge removed, previewed, or not there and nothing like it',
    [EXIT_FINDINGS]: 'not written: removing it would add findings, or the file changed since the dry run',
    [EXIT_ERROR]: st`usage error, no such section or declaration, a bad edge type, target or props, different edges match without ${st.flag('--all')}, only similar edges exist, or an edge to remove by hand (a docs line with other targets, a block comment)`,
  },
  run(ctx, args, flags) {
    if (args.length !== 3) {
      ctx.err('tg unlink needs a section, an edge type and a target\n');
      return EXIT_ERROR;
    }
    return writeCommand(ctx, (project) => planUnlink(project, { section: args[0]!, edgeType: args[1]!, target: args[2]!, props: flags.get('props'), negative: flags.get('negative') === true, all: flags.get('all') === true }), {
      write: flags.get('write') === true,
      base: flags.get('base'),
    });
  },
});

register(unlink);
