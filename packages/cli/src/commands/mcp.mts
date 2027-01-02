import { command, EXIT_ERROR, EXIT_OK, register } from '../cli.mjs';
import { TG_CONFIG_PATH } from '@typedgraph/core';
import { NoLatDir, Project } from '../project.mjs';
import { servedRole, type RoleScope } from '../role-scope.mjs';
import { RoleInputError } from '../roles.mjs';
import { bareTarget, proposerProblem } from '../write.mjs';
import { st } from '../cli/styling.mjs';

export const mcp = command({
  name: 'mcp',
  summary: 'Serve tg commands as tools to a coding agent, as an MCP server over stdio',
  description: st`The agent starts it, in the project folder or with ${st.flag('--dir')}; ${st.cmd('tg init')} registers it for Claude Code in ${st.loc('.mcp.json')}. It serves the read commands as tools such as ${st.cmd('tg_search')} and ${st.cmd('tg_context')}, and two that write, ${st.cmd('tg_record')} and ${st.cmd('tg_link')}: they return a diff unless the agent asks them to apply it, and never write ${st.edge('decided_by')}. The session tools are there when sessions are enabled.`,
  seeAlso: [{ type: 'command', target: ['init'] }, { type: 'command', target: ['role'] }, { type: 'command', target: ['record'] }],
  group: 'Agent integration',
  flags: {
    'proposed-by': { kind: 'string', placeholder: 'target', complete: 'section', description: st`the docs section of this agent, such as ${st.link('agents#Claude')}, in a file of type ${st.type('TeamAgent')}; every section ${st.cmd('tg_record')} adds gets a ${st.edge('proposed_by')} edge to it. Not with ${st.flag('--role')}` },
    role: { kind: 'string', placeholder: 'name', description: st`serve only what this role of ${st.loc(TG_CONFIG_PATH)} sees, with read tools only; the role needs a ${st.value('select')} and is read once, at the start. A focus, not access control: the agent's own file tools still see everything` },
  },
  exitCodes: {
    [EXIT_OK]: 'the client closed the connection',
    [EXIT_ERROR]: st`usage error, no project found, a ${st.flag('--proposed-by')} target that is not a ${st.type('TeamAgent')} section, a ${st.flag('--role')} that is unknown, broken or has no ${st.value('select')}, or both options together`,
  },
  async run(ctx, _args, flags) {
    const proposedBy = flags.get('proposed-by');
    const roleName = flags.get('role');
    let scope: RoleScope | null = null;
    if (roleName !== undefined) {
      if (proposedBy !== undefined) {
        ctx.err('--role serves read tools only, so it cannot be used with --proposed-by\n');
        return EXIT_ERROR;
      }
      try {
        scope = servedRole(ctx.root, roleName);
      } catch (e) {
        if (!(e instanceof RoleInputError) && !(e instanceof NoLatDir)) throw e;
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
    }
    if (proposedBy !== undefined) {
      let problem: string | null;
      try {
        problem = proposerProblem(new Project(ctx.root), proposedBy);
      } catch (e) {
        if (!(e instanceof NoLatDir)) throw e;
        problem = e.message;
      }
      if (problem) {
        ctx.err(`${problem}\n`);
        return EXIT_ERROR;
      }
    }
    // Loaded on demand so the SDK costs nothing for every other command.
    const { createRoleMcpServer, createTgMcpServer } = await import('./mcp-server.mjs');
    const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
    const server = scope ? createRoleMcpServer(ctx.root, ctx, scope) : createTgMcpServer(ctx.root, ctx, { proposedBy: proposedBy === undefined ? undefined : `[[${bareTarget(proposedBy)}]]` });
    await server.connect(new StdioServerTransport());
    // A file or /dev/null as stdin ends without a close.
    await new Promise<void>((resolve) => process.stdin.once('end', resolve).once('close', resolve));
    return 0;
  },
});

register(mcp);
