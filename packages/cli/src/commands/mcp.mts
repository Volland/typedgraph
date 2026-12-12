import { command, EXIT_ERROR, EXIT_OK, register } from '../cli.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { bareTarget, proposerProblem } from '../write.mjs';
import { st } from '../cli/styling.mjs';

export const mcp = command({
  name: 'mcp',
  summary: 'Start the MCP server over stdio',
  group: 'Agent integration',
  flags: {
    'proposed-by': { kind: 'string', placeholder: 'target', complete: 'section', description: st`the ${st.type('TeamAgent')} section of this agent; every ${st.cmd('tg_record')} write adds ${st.edge('proposed_by')} to it` },
  },
  exitCodes: {
    [EXIT_OK]: 'the client closed the connection',
    [EXIT_ERROR]: st`usage error or a ${st.flag('--proposed-by')} target that is not a ${st.type('TeamAgent')} section`,
  },
  async run(ctx, _args, flags) {
    const proposedBy = flags.get('proposed-by');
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
    const { createTgMcpServer } = await import('./mcp-server.mjs');
    const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
    await createTgMcpServer(ctx.root, ctx, { proposedBy: proposedBy === undefined ? undefined : `[[${bareTarget(proposedBy)}]]` }).connect(new StdioServerTransport());
    await new Promise<void>((resolve) => process.stdin.once('close', resolve));
    return 0;
  },
});

register(mcp);
