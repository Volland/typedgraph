import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConfig, deserializeConfig, TG_CONFIG_PATH, type RoleConfig } from '@typedgraph/core';
import { parse as parseYaml } from 'yaml';
import { agentFile, agentPath, CLAUDE_CODE_VERSION, isGenerated } from './role-agent.mjs';

/**
 * The roles `tg init` offers, over the types of the bundled code ontology. Each selects what its reader needs and
 * excludes nothing: in the roles experiment selecting made reviews cheaper and hiding decisions did not make them better.
 */
// @tg: implements:: [[cli#Roles#Default roles select and exclude nothing]]
export const DEFAULT_ROLES = {
  reviewer: {
    purpose: 'Review a change against the constraints and the requirements it is meant to meet',
    select: [
      'MATCH (c:Constraint) RETURN c',
      'MATCH (:Constraint)-[:constrains]->(x) RETURN x',
      "MATCH (r:Requirement) WHERE r.status IN ['pending', 'draft'] RETURN r",
    ],
    budget: 12000,
  },
  security: {
    purpose: 'Check a change against the rules nobody here can change, what they bind, and what the system must not do',
    select: [
      'MATCH (c:Constraint) RETURN c',
      'MATCH (:Constraint)-[:constrains]->(x) RETURN x',
      "MATCH (r:Requirement) WHERE r.text CONTAINS 'SHALL NOT' OR r.text CONTAINS 'MUST NOT' RETURN r",
    ],
    budget: 12000,
  },
  qa: {
    purpose: 'Test the behavior of the system against its requirements and their scenarios',
    select: ['MATCH (r:Requirement) RETURN r', 'MATCH (s:Scenario) RETURN s'],
    budget: 20000,
  },
} as const satisfies Record<string, Omit<RoleConfig, 'select'> & { readonly select: readonly string[] }>;

export type DefaultRole = keyof typeof DEFAULT_ROLES;
export const DEFAULT_ROLE_IDS = Object.keys(DEFAULT_ROLES) as DefaultRole[];

const read = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

/** The role names in `.tg/config.json`, broken ones too; null when it has no `roles`, so nobody decided about them yet. */
export function rolesInConfig(root: string): string[] | null {
  const roles = deserializeConfig(read(join(root, TG_CONFIG_PATH))).raw?.roles;
  if (roles === undefined) return null;
  return typeof roles === 'object' && roles !== null ? Object.keys(roles) : [];
}

/** Whether a schema note declares every type and edge type the default roles query. */
export function declaresRoleTypes(schemaNote: string): boolean {
  try {
    const fm = parseYaml(/^---\r?\n([\s\S]*?)\r?\n---/.exec(schemaNote)?.[1] ?? '') as { schemas?: object; edgeTypes?: object } | null;
    return ['Constraint', 'Requirement', 'Scenario'].every((t) => t in (fm?.schemas ?? {})) && 'constrains' in (fm?.edgeTypes ?? {});
  } catch {
    return false;
  }
}

/**
 * The config entries and Claude Code agents for these default roles. A role the project declares keeps its own
 * definition, and an agent file that was edited is kept.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Default roles]]
export function planRoles(root: string, wanted: readonly DefaultRole[], claude: boolean, add: (rel: string, after: string) => void, notes: string[]): Record<string, RoleConfig> {
  const missing: Record<string, RoleConfig> = {};
  if (!wanted.length) return missing;
  const { raw, error } = deserializeConfig(read(join(root, TG_CONFIG_PATH)));
  const checked = raw && checkConfig(raw);
  const broken = error ?? checked?.rolesError;
  if (!checked || broken) {
    notes.push(`${broken}; no roles were added.`);
    return missing;
  }
  const names = rolesInConfig(root) ?? [];
  let agents = 0;
  for (const name of wanted) {
    const { purpose, select, budget } = DEFAULT_ROLES[name];
    if (!names.includes(name)) missing[name] = { purpose, select: [...select], budget };
    // A broken role of the project has no usable definition, and one without `select` cannot be served.
    const role = missing[name] ?? checked.config.roles?.[name];
    if (!claude) continue;
    if (!role?.select) {
      notes.push(`Role "${name}" in ${TG_CONFIG_PATH} is broken or has no "select", so it got no agent; see tg role list.`);
      continue;
    }
    const path = agentPath(name);
    const before = read(join(root, path));
    if (before !== null && !isGenerated(before)) notes.push(`${path} was not written by tg or was changed since, so it is kept.`);
    else {
      add(path, agentFile({ name, role }));
      if (!existsSync(join(root, path))) agents++;
    }
  }
  if (agents) notes.push(`The role agents need Claude Code ${CLAUDE_CODE_VERSION} or later and a trusted folder. A role focuses its reader and is not access control.`);
  return missing;
}
