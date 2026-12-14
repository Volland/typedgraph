import { AGENT_GROUP, command, EXIT_ERROR, EXIT_OK, register, formatFlag, outputFormat, toJson } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { dismiss, harvest as runHarvest, harvestMarkdown, HarvestInputError } from '../harvest.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { mayRead, NOT_ENABLED, sessionsSettings } from '../sessions-cache.mjs';

const dismissCommand = command({
  name: 'dismiss',
  summary: 'Leave candidates out of later harvests, with a reason',
  args: [{ name: 'id', kind: 'string', variadic: true, required: true, description: 'candidate ids, such as h-3fa9c2d01b7e' }],
  flags: { reason: { kind: 'string', placeholder: 'text', description: 'why the candidates are not intent' } },
  exitCodes: { [EXIT_OK]: 'dismissed', [EXIT_ERROR]: 'usage error, a malformed id, or sessions not enabled' },
  run(ctx, args, flags) {
    if (!mayRead(sessionsSettings(ctx.root, ctx.env))) {
      ctx.err(`${NOT_ENABLED}\n`);
      return EXIT_ERROR;
    }
    try {
      const ids = dismiss(ctx.root, args, flags.get('reason'));
      ctx.out(ctx.json ? `${toJson({ dismissed: ids }, ctx.jsonFormat)}\n` : `Dismissed ${ids.join(', ')}.\n`);
      return EXIT_OK;
    } catch (e) {
      if (!(e instanceof HarvestInputError)) throw e;
      ctx.err(`${e.message}\n`);
      return EXIT_ERROR;
    }
  },
});

const list = command({
  name: '',
  summary: 'List candidate decisions, constraints and concepts from past agent sessions that the docs do not hold yet',
  flags: {
    since: { kind: 'string', placeholder: 'date', description: st`episodes started on or after this date (default: ${st.default('30 days ago')})` },
    session: { kind: 'string', placeholder: 'anchor', description: 'only this session, episode or turn range' },
    file: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only candidates that touched this file' },
    kind: { kind: 'string', placeholder: 'Type', description: 'only candidates of this guessed type' },
    'include-dismissed': { kind: 'bool', description: 'also list dismissed candidates, marked' },
    limit: { kind: 'int', placeholder: 'n', description: st`candidates to list (default: ${st.default('20')})` },
    format: formatFlag(['md', 'json'], st`${st.default('md')} (default) or ${st.value('json')}`),
    'proposed-by': { kind: 'string', placeholder: 'section', description: st`the ${st.edge('proposed_by')} target of suggested records (default: ${st.value('harvest.proposedBy')})` },
  },
  exitCodes: { [EXIT_OK]: 'listed, with or without candidates', [EXIT_ERROR]: 'usage error, or sessions are not enabled' },
  run(ctx, _args, flags) {
    if (!mayRead(sessionsSettings(ctx.root, ctx.env))) {
      ctx.err(`${NOT_ENABLED}\n`);
      return EXIT_ERROR;
    }
    let project: Project;
    try {
      project = new Project(ctx.root);
    } catch (e) {
      if (e instanceof NoLatDir) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    try {
      const h = runHarvest(project, {
        since: flags.get('since'),
        session: flags.get('session'),
        file: flags.get('file'),
        kind: flags.get('kind'),
        includeDismissed: flags.get('include-dismissed'),
        limit: flags.get('limit'),
        proposedBy: flags.get('proposed-by'),
      });
      const [format, jsonFormat] = outputFormat(flags.get('format') ?? 'md', ctx.jsonFormat);
      // `--json` asks for JSON even beside `--format md`, as it always did.
      ctx.out(ctx.json || format === 'json' ? `${toJson(h, jsonFormat)}\n` : harvestMarkdown(h));
      return EXIT_OK;
    } catch (e) {
      if (!(e instanceof HarvestInputError)) throw e;
      ctx.err(`${e.message}\n`);
      return EXIT_ERROR;
    }
  },
});

// @tg: implements:: [[openspec:tg-harvest#Harvest command]]
export const harvest = command({
  name: 'harvest',
  group: AGENT_GROUP,
  summary: 'List candidate decisions, constraints and concepts from past agent sessions that the docs do not hold yet',
  subCommands: { '': list, dismiss: dismissCommand },
});

register(harvest);
