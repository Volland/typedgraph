import { schemaFolderProblem } from '../schema/schema.js';

/**
 * Roles: the kinds of agents and people that read a project's graph, declared in `roles` of `.tg/config.json`.
 * A role focuses its reader; it does not protect secrets.
 */

/** How a role shows what it hides. */
export type RoleOutside = 'title' | 'marker' | 'silent';

/** What a role never sees, whatever its queries select. */
export interface RoleExclude {
  /** Folders, relative to the project root, whose files the role never sees. */
  folders?: string[];
  /** Types, with their subtypes, the role never sees. */
  types?: string[];
}

/**
 * One role of `.tg/config.json`: what one kind of agent or person that reads the graph sees. It focuses the reader and
 * is not access control: an agent with file tools can still open what a role hides.
 */
export interface RoleConfig {
  /**
   * What the reader is for, such as `Review designs`.
   * @pattern \S
   */
  purpose: string;
  /**
   * Read-only Cypher queries that select what the role sees, combined; each must return nodes or paths. Without it the
   * role sees everything it does not exclude. A property that may be unset needs `coalesce(d.status, '')`.
   */
  select?: string[];
  /** What the role never sees, whatever `select` returns: `folders` and `types`. */
  exclude?: RoleExclude;
  /**
   * How hidden content appears: its type and title (`title`), its type and an opaque id (`marker`), or not at all
   * (`silent`). Excluded content never shows its title.
   * @default "marker"
   */
  outside?: RoleOutside;
  /**
   * The estimated tokens the visible text should fit in, four characters each. `tg role` warns when it is larger.
   * @default 1500
   * @minimum 50
   * @maximum 20000
   * @asType integer
   */
  budget?: number;
}

export const ROLE_OUTSIDE: readonly RoleOutside[] = ['title', 'marker', 'silent'];
export const DEFAULT_ROLE_OUTSIDE: RoleOutside = 'marker';
export const DEFAULT_ROLE_BUDGET = 1500;
export const ROLE_BUDGET = { min: 50, max: 20_000 } as const;

/** A role name: lowercase letters, digits and hyphens, starting with a letter. */
export const ROLE_NAME = /^[a-z][a-z0-9-]*$/;

const ROLE_KEYS = ['purpose', 'select', 'exclude', 'outside', 'budget'];
const EXCLUDE_KEYS = ['folders', 'types'];

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '');

/**
 * The checked role, or why it cannot be used. Unlike elsewhere in the config an unknown or broken key drops the whole
 * role: losing only a misspelt `exclude` would show more than its author meant.
 */
// @tg: implements:: [[openspec:tg-roles#Role declaration]]
// @tg: implements:: [[openspec:tg-roles#Broken role is unusable]]
export function checkRole(name: string, raw: unknown): { role: RoleConfig; error: null } | { role: null; error: string } {
  const errors: string[] = [];
  if (!ROLE_NAME.test(name)) errors.push('a role name must be lowercase letters, digits and hyphens, starting with a letter');
  if (!isObject(raw)) return { role: null, error: [...errors, 'must be an object'].join('; ') };
  for (const key of Object.keys(raw)) if (!ROLE_KEYS.includes(key)) errors.push(`unknown key "${key}" (known: ${ROLE_KEYS.join(', ')})`);
  if (typeof raw.purpose !== 'string' || !raw.purpose.trim()) errors.push('"purpose" must be a non-empty string');
  if (raw.select !== undefined && !isTexts(raw.select)) errors.push('"select" must be a list of Cypher queries');
  if (raw.exclude !== undefined) {
    if (!isObject(raw.exclude)) errors.push('"exclude" must be an object');
    else {
      for (const key of Object.keys(raw.exclude)) if (!EXCLUDE_KEYS.includes(key)) errors.push(`unknown key "exclude.${key}" (known: ${EXCLUDE_KEYS.join(', ')})`);
      const { folders, types } = raw.exclude;
      if (folders !== undefined) {
        if (!Array.isArray(folders)) errors.push('"exclude.folders" must be a list of folder paths');
        else for (const f of folders as unknown[]) {
          const problem = schemaFolderProblem(f);
          if (problem) errors.push(`"exclude.folders" entry ${JSON.stringify(f)} ${problem}`);
        }
      }
      if (types !== undefined && !isTexts(types)) errors.push('"exclude.types" must be a list of type names');
    }
  }
  if (raw.outside !== undefined && !(ROLE_OUTSIDE as readonly unknown[]).includes(raw.outside)) errors.push(`"outside" must be one of ${ROLE_OUTSIDE.join(', ')}`);
  if (raw.budget !== undefined && !(Number.isInteger(raw.budget) && (raw.budget as number) >= ROLE_BUDGET.min && (raw.budget as number) <= ROLE_BUDGET.max)) errors.push(`"budget" must be a whole number from ${ROLE_BUDGET.min} to ${ROLE_BUDGET.max}`);
  return errors.length ? { role: null, error: errors.join('; ') } : { role: raw as unknown as RoleConfig, error: null };
}
