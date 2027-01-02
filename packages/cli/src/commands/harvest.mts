import { AGENT_GROUP, command, EXIT_ERROR, EXIT_OK, register, formatFlag, outputFormat, toJson, jsonFlag } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { dismiss, harvest as runHarvest, harvestMarkdown, HarvestInputError } from '../harvest.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { mayRead, NOT_ENABLED, sessionsSettings } from '../sessions-cache.mjs';

const dismissCommand = command({
  name: 'dismiss',
  summary: 'Leave candidates out of later harvests on this machine',
  description: st`The ids are kept in ${st.loc('.tg/sessions/harvest.json')}, which git ignores; remove an entry there to take a dismissal back.`,
  seeAlso: [{ type: 'command', target: ['harvest'] }],
  args: [{ name: 'id', kind: 'string', variadic: true, required: true, description: st`candidate ids, as ${st.cmd('tg harvest')} prints them, such as ${st.value('h-3fa9c2d01b7e')}` }],
  flags: { json: jsonFlag('pretty'), reason: { kind: 'string', placeholder: 'text', description: 'why the candidates are not intent, saved with them' } },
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
  description: st`Reads only the sessions that ${st.cmd('tg sessions index')} has cached. Fixed rules find the candidates, without a model, so some are not real decisions. Each comes with its quote, the turns it cites and a command that records it.`,
  seeAlso: [{ type: 'command', target: ['sessions'] }, { type: 'command', target: ['record'] }, { type: 'topic', target: ['config-file'] }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'date', description: st`only episodes started on or after this date, such as ${st.value('2026-12-01')} (default: ${st.default('30 days ago')})` },
    session: { kind: 'string', placeholder: 'anchor', description: st`only this session, episode or turn range, whatever its date, such as ${st.value('session:claude/3f9a2c1b#e2')}` },
    file: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only candidates that touched this file, given from the project root' },
    kind: { kind: 'string', placeholder: 'Type', description: st`only candidates of this guessed type, such as ${st.type('Decision')}, ${st.type('Constraint')} or ${st.type('Concept')}` },
    'include-dismissed': { kind: 'bool', description: 'also list dismissed candidates, marked' },
    limit: { kind: 'int', placeholder: 'n', description: st`candidates to list, strongest signal first (default: ${st.default('20')})` },
    format: formatFlag(['md', 'json'], st`${st.default('md')} (default) or ${st.value('json')}`),
    'proposed-by': { kind: 'string', placeholder: 'section', description: st`the docs section of the agent, such as ${st.link('team#Claude')}, for the ${st.edge('proposed_by')} edge of suggested records (default: ${st.value('harvest.proposedBy')} in ${st.loc('.tg/config.json')}, if set)` },
  },
  exitCodes: { [EXIT_OK]: 'listed, with or without candidates', [EXIT_ERROR]: 'usage error, or sessions are not enabled' },
  run(ctx, _args, flags) {
    const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'md');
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
      ctx.out(format === 'json' ? `${toJson(h, jsonFormat)}\n` : harvestMarkdown(h));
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
