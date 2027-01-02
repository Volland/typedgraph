import agents from '../../templates/agents.md';
import cursor from '../../templates/cursor-rules.md';
import docsSkill from '../../templates/skills/tg-docs/SKILL.md';
import graphSkill from '../../templates/skills/tg-graph/SKILL.md';
import traceSkill from '../../templates/skills/tg-trace/SKILL.md';
import impactSkill from '../../templates/skills/tg-impact/SKILL.md';
import auditSkill from '../../templates/skills/tg-audit/SKILL.md';
import migrateSkill from '../../templates/skills/tg-migrate/SKILL.md';
import teamSkill from '../../templates/skills/tg-team/SKILL.md';
import harvestSkill from '../../templates/skills/tg-harvest/SKILL.md';
import openspecPropose from '../../templates/openspec/propose.md';
import openspecApply from '../../templates/openspec/apply.md';
import openspecArchive from '../../templates/openspec/archive.md';
import openspecExplore from '../../templates/openspec/explore.md';
import ontologyGuide from '../../templates/ontology/code-ontology.md';
import ontologySchema from '../../templates/ontology/code-types.md';
import teamSchema from '../../templates/ontology/team-types.md';
import sessionSchema from '../../templates/ontology/session-types.md';
import coreSchema from '../../templates/ontology/core-types.md';
import decisionTemplate from '../../templates/ontology/templates/Decision.md';
import requirementTemplate from '../../templates/ontology/templates/Requirement.md';
import scenarioTemplate from '../../templates/ontology/templates/Scenario.md';
import constraintTemplate from '../../templates/ontology/templates/Constraint.md';
import conceptTemplate from '../../templates/ontology/templates/Concept.md';
import changeTemplate from '../../templates/ontology/templates/Change.md';
import openspecRules from '../../templates/openspec/config-rules.md';
import stageAuthor from '../../templates/specs/stage-author.md';
import stagePlan from '../../templates/specs/stage-plan.md';
import stageTasks from '../../templates/specs/stage-tasks.md';
import stageImplement from '../../templates/specs/stage-implement.md';
import kiroSteering from '../../templates/specs/kiro-steering.md';
import adrTemplate from '../../templates/specs/adr-template.md';
import adrFirst from '../../templates/specs/adr-first.md';
import { detectSpecs, forSpecs, forStage, SPEC_SETUPS, SPEC_STAGES, specOntology, specSection, type SpecStage } from '../specs.mjs';
import { command, EXIT_ERROR, EXIT_OK, LOWLEVEL_SETUP_GROUP, register } from '../cli.mjs';
import { detectIntegrations, forIntegrations, INTEGRATION_IDS, parseIntegrations } from '../integrations.mjs';
import { resolveSchemaFolder, resolveTemplatesFolder, SCHEMA_FOLDER_FLAG, TEMPLATES_FOLDER_FLAG } from '../config.mjs';
import { DEFAULT_SCHEMA_FOLDER, DEFAULT_TEMPLATES_FOLDER } from '@typedgraph/core';
import { st } from '../cli/styling.mjs';

/**
 * Template text for a project whose schema folder is `folder` (with a trailing slash): the bundled text names
 * the folder with the `{{schema-folder}}` placeholder, which stands for the folder with its trailing slash.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Schema folder choice]]
export function forSchema(text: string, folder: string = DEFAULT_SCHEMA_FOLDER): string {
  return text.replaceAll('{{schema-folder}}', folder);
}

/**
 * Template text for a project whose type templates live in `folder` (with a trailing slash): the bundled text
 * names that folder with the `{{templates-folder}}` placeholder, which stands for the folder with its trailing slash.
 */
// @tg: implements:: [[openspec:tg-cli#Templates folder]]
export function forTemplates(text: string, folder: string = DEFAULT_TEMPLATES_FOLDER): string {
  return text.replaceAll('{{templates-folder}}', folder);
}

// @tg: implements:: [[openspec:tg-agent-integration#Ontology-aware guidance]]
// @tg: implements:: [[openspec:tg-agent-integration#Bundled skills]]
export const TEMPLATES = { agents, cursor, docsSkill, graphSkill, traceSkill, impactSkill, auditSkill, ontologyGuide, ontologySchema, coreSchema };

/** Skills installed for Claude Code, by folder name under `.claude/skills/`. */
// @tg: implements:: [[openspec:tg-agent-integration#Bundled skills]]
// @tg: implements:: [[openspec:tg-harvest#Harvest skill]]
export const SKILLS: Record<string, string> = { 'tg-docs': docsSkill, 'tg-graph': graphSkill, 'tg-trace': traceSkill, 'tg-impact': impactSkill, 'tg-audit': auditSkill, 'tg-migrate': migrateSkill, 'tg-team': teamSkill, 'tg-harvest': harvestSkill };

/** Blocks appended to OpenSpec's skills and commands, by workflow stage. */
/** Template notes for the code ontology's types, by type name; `tg init` writes them to `<templates folder><Type>.md`. */
export const ONTOLOGY_TEMPLATES: Record<string, string> = {
  Decision: decisionTemplate,
  Requirement: requirementTemplate,
  Scenario: scenarioTemplate,
  Constraint: constraintTemplate,
  Concept: conceptTemplate,
  Change: changeTemplate,
};

export const OPENSPEC_PATCHES = { propose: openspecPropose, apply: openspecApply, archive: openspecArchive, explore: openspecExplore };

/** Blocks appended to other spec frameworks' skills and commands, by stage; `{{requirement}}` and the like are filled per framework. */
export const STAGE_PATCHES: Record<SpecStage, string> = { author: stageAuthor, plan: stagePlan, tasks: stageTasks, implement: stageImplement };

/** Files tg writes for a chosen framework: Kiro's steering file, a first ADR and the ADR template. */
export const SPEC_TEMPLATES = { kiroSteering, adrTemplate, adrFirst };

// @tg: implements:: [[openspec:tg-agent-integration#Instruction generation]]
// @tg: implements:: [[openspec:tg-agent-integration#Skill text available]]
// @tg: implements:: [[openspec:tg-agent-integration#Team ontology template]]
// @tg: implements:: [[openspec:tg-sessions#Session ontology template]]
const TARGETS: Record<string, string> = {
  'agents.md': agents,
  'claude.md': agents,
  'cursor-rules.md': cursor,
  'skill.md': docsSkill,
  'graph-skill.md': graphSkill,
  'trace-skill.md': traceSkill,
  'impact-skill.md': impactSkill,
  'audit-skill.md': auditSkill,
  'migrate-skill.md': migrateSkill,
  'team-skill.md': teamSkill,
  'harvest-skill.md': harvestSkill,
  'openspec-propose.md': openspecPropose,
  'openspec-apply.md': openspecApply,
  'openspec-archive.md': openspecArchive,
  'openspec-explore.md': openspecExplore,
  'ontology.md': ontologyGuide,
  'ontology-schema.md': ontologySchema,
  'team-types.md': teamSchema,
  'session-types.md': sessionSchema,
  'core-types.md': coreSchema,
  'openspec-rules.md': openspecRules,
  ...Object.fromEntries(Object.entries(ONTOLOGY_TEMPLATES).map(([type, text]) => [`template-${type.toLowerCase()}.md`, text])),
  'kiro-steering.md': kiroSteering,
  'adr-template.md': adrTemplate,
  ...Object.fromEntries(SPEC_SETUPS.map((s) => [`spec-${s.id}.md`, specSection(s.id)])),
  ...Object.fromEntries(SPEC_SETUPS.filter((s) => Object.keys(s.patches).length).flatMap((s) => SPEC_STAGES.filter((st) => s.patches[st]).map((st) => [`${s.id}-${st}.md`, forStage(STAGE_PATCHES[st], s)]))),
};

// @tg: implements:: [[openspec:tg-agent-integration#Instruction generation]] {reviewed: "fp:34a1d533fd1a"}
// @tg: implements:: [[openspec:spec-frameworks#Skills follow the frameworks]] {reviewed: "fp:34a1d533fd1a"}
export const gen = command({
  name: 'gen',
  group: LOWLEVEL_SETUP_GROUP,
  summary: 'Print one of the files that come with tg: agent instructions, skills, steps for spec framework skills, ontologies and note templates',
  description: st`Writes nothing. Use it to see what ${st.cmd('tg init')} would write, to compare your copy after an update, or to add a file that ${st.cmd('tg init')} leaves out, such as ${st.loc('team-types.md')}.`,
  seeAlso: [{ type: 'command', target: ['init'] }, { type: 'command', target: ['upgrade'] }],
  args: [{ name: 'target', kind: 'string', required: true, description: st`file to print, such as ${st.value('claude.md')}, ${st.value('skill.md')} or ${st.value('team-types.md')}; an unknown target lists them all` }],
  flags: {
    integrations: { kind: 'choice', separator: ',', choices: [...INTEGRATION_IDS, 'none'], description: st`comma-separated integrations, or ${st.value('none')} (default: those in use); ${st.value('lat')} adds the ${st.cmd('lat check')} steps` },
    'schema-folder': SCHEMA_FOLDER_FLAG,
    'templates-folder': TEMPLATES_FOLDER_FLAG,
  },
  noProject: true,
  exitCodes: {
    [EXIT_OK]: 'file printed',
    [EXIT_ERROR]: 'usage error or unknown target',
  },
  run(ctx, args, flags) {
    // Text that names spec frameworks is filled for the ones this project uses (OpenSpec when none).
    const specs = detectSpecs(ctx.root);
    const target = (args[0] ?? '').toLowerCase();
    const text = target === 'spec-ontology.md' ? specOntology(specs.length ? specs : SPEC_SETUPS.map((s) => s.id)) : TARGETS[target];
    if (text === undefined || text === null) {
      ctx.err(`unknown target "${args[0] ?? ''}"; supported: ${[...Object.keys(TARGETS), 'spec-ontology.md'].join(', ')}\n`);
      return EXIT_ERROR;
    }
    // Conditional sections follow `--integrations`, else the ones this project uses.
    const flag = flags.get('integrations');
    const chosen = flag === undefined ? { ids: detectIntegrations(ctx.root) } : parseIntegrations(flag);
    if ('error' in chosen) {
      ctx.err(`${chosen.error}\n`);
      return EXIT_ERROR;
    }
    // Text that names the schema folder is filled for the folder this project uses (`Types/` when none).
    const schema = resolveSchemaFolder(ctx.root, flags.get('schema-folder'));
    const templates = resolveTemplatesFolder(ctx.root, flags.get('templates-folder'));
    const error = schema.error ?? templates.error;
    if (error) {
      ctx.err(`${error}\n`);
      return EXIT_ERROR;
    }
    ctx.out(forTemplates(forSchema(forIntegrations(forSpecs(text, specs), chosen.ids), schema.folder), templates.folder));
    return EXIT_OK;
  },
});

register(gen);
