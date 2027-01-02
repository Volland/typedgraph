import { command, EXIT_ERROR, EXIT_OK, register, TRACEABILITY_GROUP, formatFlag, outputFormat, toJson, jsonFlag } from '../cli.mjs';
import { computeContext, contextMarkdown, ContextInputError, type Context } from '../context.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { st } from '../cli/styling.mjs';

// @tg: implements:: [[openspec:tg-context#Context command]] {reviewed: "fp:986b4cf3da01"}
export const context = command({
  name: 'context',
  group: TRACEABILITY_GROUP,
  summary: 'Show the intent that binds code: requirements, decisions, constraints, debt, tests and owners, ranked, cited and cut to a token budget',
  description: st`For use before editing code. It follows typed edges such as ${st.edge('implements')} and ${st.edge('constrains')}, at most two steps from the code; plain ${st.code('@lat')} and ${st.code('@tg')} links do not count, ${st.cmd('tg refs')} lists those.`,
  seeAlso: [{ type: 'command', target: ['impact'] }, { type: 'command', target: ['refs'] }, { type: 'command', target: ['sessions', 'enable'] }],
  args: [{ name: 'target', kind: 'string', variadic: true, complete: ['file', 'section'], description: st`a code file or folder, ${st.value('path#symbol')} (from the project root), docs section (${st.link('file#Section')}) or spec requirement (${st.link('openspec:auth#Login')})` }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'ref', description: st`use the code changed since the merge base of ${st.placeholder('<ref>')} and HEAD, uncommitted changes included; instead of a target or added to it` },
    budget: { kind: 'int', placeholder: 'tokens', description: st`most tokens to print, estimated at four characters each (default: ${st.default('1500')}); what does not fit is left out and counted` },
    format: formatFlag(['md', 'json'], st`${st.default('md')} (default) or ${st.value('json')}`),
    episodes: { kind: 'int', placeholder: 'n', description: st`most past agent prompts to add, from cached sessions that edited the target in the last 90 days (default: ${st.default('3')}; ${st.value('0')} for none); needs ${st.cmd('tg sessions enable')}` },
  },
  exitCodes: {
    [EXIT_OK]: 'context printed, also when nothing binds the target',
    [EXIT_ERROR]: st`usage error, a target or symbol that does not exist, or no git work tree or an unknown ref for ${st.flag('--since')}`,
  },
  supportsRole: true,
  run(ctx, args, flags) {
    const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'md');
    let project: Project;
    try {
      project = ctx.role ? ctx.role.current().project : new Project(ctx.root);
    } catch (e) {
      if (e instanceof NoLatDir) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    const since = flags.get('since');
    if (!args.length && since === undefined) {
      ctx.err('tg context needs a target or --since <ref>\n');
      return EXIT_ERROR;
    }
    const budget = flags.get('budget');
    if (budget !== undefined && (typeof budget !== 'number' || budget < 1)) {
      ctx.err('--budget must be a positive number of tokens\n');
      return EXIT_ERROR;
    }
    let c: Context;
    try {
      const episodes = flags.get('episodes');
      if (episodes !== undefined && episodes < 0) throw new ContextInputError('--episodes must be 0 or more');
      const lens = ctx.role?.current().lens;
      c = computeContext(project, { lens, targets: args, cwd: ctx.cwd, since: typeof since === 'string' ? since : undefined, budget: typeof budget === 'number' ? budget : undefined, episodes }, lens?.graph);
    } catch (e) {
      if (e instanceof ContextInputError) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    ctx.out(format === 'json' ? `${toJson(c, jsonFormat)}\n` : contextMarkdown(c, c.targets));
    return EXIT_OK;
  },
});

register(context);
