export const SETUP_GROUP = 'Setup';
export const AGENT_GROUP = 'Agent integration';
export const EDIT_GROUP = 'Editing';
export const LOWLEVEL_SETUP_GROUP = 'Setup / Low-level';
export const ONTOLOGY_GROUP = 'Ontology and schema';
export const QUERY_GROUP = 'Queries';
export const SEARCH_GROUP = 'Search and read';
export const TRACEABILITY_GROUP = 'Traceability';
export const VALIDATION_GROUP = 'Validation';
/** Sub-commands that move data in and out of tg, such as `ontology export` and `ontology import`; headed by its name. */
export const IMPORT_EXPORT_GROUP = 'Import and export';

export interface GroupDefinition {
    name?: string;
    summary?: string;
}

/**
 * The command groups help knows, in the order help lists their sections; each section is headed by the group's
 * summary.
 */
// @tg: implements:: [[openspec:tg-cli#Help, version and usage errors]]
export const ALL_GROUPS: GroupDefinition[] = [
    {
        name: AGENT_GROUP,
        summary: 'Integrate with coding agents',
    },
    {
        name: SETUP_GROUP,
        summary: 'Setup a new or existing project',
    },
    {
        name: LOWLEVEL_SETUP_GROUP,
        summary: 'Low-level setup tasks',
    },
    {
        name: ONTOLOGY_GROUP,
        summary: 'Manage the ontology and schema',
    },
    {
        name: VALIDATION_GROUP,
        summary: 'Validate the graph',
    },
    {
        name: QUERY_GROUP,
        summary: 'Run queries against the graph',
    },
    {
        name: EDIT_GROUP,
        summary: 'Edit the notes that make up the graph',
    },
    {
        name: SEARCH_GROUP,
        summary: 'Search and read the graph',
    },
    {
        name: TRACEABILITY_GROUP,
        summary: 'Trace between code and requirements',
    },
];

export const GROUPS_BY_NAME: Record<string, GroupDefinition> = Object.fromEntries(ALL_GROUPS.map((g) => [g.name, g]));
