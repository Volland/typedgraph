import { command, EXIT_ERROR, EXIT_OK, register, TRACEABILITY_GROUP, formatFlag, outputFormat, toJson, jsonFlag } from '../cli.mjs';
import { computeContext, contextMarkdown, ContextInputError, type Context } from '../context.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { st } from '../cli/styling.mjs';

// @tg: implements:: [[openspec:tg-context#Context command]] {reviewed: "fp:986b4cf3da01"}
export const context = command({
  name: 'context',
  group: TRACEABILITY_GROUP,
  summary: 'Show the intent that binds code: requirements, decisions, constraints, debt, tests and owners, ranked, cited and cut to a token budget',
  args: [{ name: 'target', kind: 'string', variadic: true, complete: ['file', 'section'], description: 'a file, path#symbol, lat.md section or spec requirement' }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'ref', description: st`use the declarations changed since the merge base of ${st.placeholder('<ref>')} and HEAD` },
    budget: { kind: 'int', placeholder: 'tokens', description: st`estimated tokens to fill, four characters each (default: ${st.default('1500')})` },
    format: formatFlag(['md', 'json'], st`${st.default('md')} (default) or ${st.value('json')}`),
    episodes: { kind: 'int', placeholder: 'n', description: st`cached agent episodes that edited the target to add last, when sessions are enabled (default: ${st.default('3')}; ${st.value('0')} turns them off)` },
  },
  exitCodes: {
    [EXIT_OK]: 'context printed',
    [EXIT_ERROR]: 'usage error, or a target or symbol that does not exist',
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
