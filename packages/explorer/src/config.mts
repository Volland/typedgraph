import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { LEVELS } from './show.js';
import { FULL_TEXT, FULL_TEXT_LATER, type FullText } from './text.js';
import type { Level } from './types.js';

/** The explorer's options for one project, committed with it. */
export const CONFIG_PATH = '.tg/explorer.json';

/** Each key is named like the command line option that overrides it. */
export interface ExplorerConfig {
  /** Where `build` writes and `preview` looks, relative to the project's folder. */
  out?: string;
  /** What `dev` and `build` show of the code, the tests and the docs. */
  includeCode?: Level;
  includeTests?: Level;
  includeDesign?: Level;
  /** Which text the search of `dev` reads. */
  fullTextSearch?: FullText;
}

/** A file that cannot be used, told with its path. */
export class ConfigError extends Error {
  constructor(problem: string) {
    super(`${CONFIG_PATH}: ${problem}`);
  }
}

const oneOf = (values: readonly string[]): string => values.map((v) => `"${v}"`).join(' or ');
const level = (value: unknown): string | null => (LEVELS.includes(value as Level) ? null : `must be ${LEVELS.map((l) => `"${l}"`).join(', ')}`);

/** What is wrong with a key's value, or null. */
const KEYS: Record<keyof ExplorerConfig, (value: unknown, root: string) => string | null> = {
  out: (value, root) => {
    if (typeof value !== 'string' || !value.trim()) return 'must be the path of a folder';
    // The file comes with the repository: it must not choose a folder elsewhere on the reader's machine.
    const r = relative(root, resolve(root, value));
    return isAbsolute(value) || !r || isAbsolute(r) || r.split(/[\\/]/)[0] === '..' ? 'must be a folder inside the project, relative to it; use --out for another one' : null;
  },
  includeCode: level,
  includeTests: level,
  includeDesign: level,
  fullTextSearch: (value) => (FULL_TEXT.includes(value as FullText) ? null : FULL_TEXT_LATER.includes(value as string) ? `cannot be "${String(value)}" yet; use ${oneOf(FULL_TEXT)}` : `must be ${oneOf(FULL_TEXT)}`),
};

/** Read and check the file; without one every option has its default. */
// @tg: implements:: [[openspec:explorer-static-site#Config file]]
// @tg: implements:: [[explorer#A config file of its own]]
// @lat: [[explorer#A config file of its own]]
export function readConfig(root: string): ExplorerConfig {
  let text: string;
  try {
    text = readFileSync(join(root, CONFIG_PATH), 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return {};
    throw new ConfigError(`cannot be read (${code ?? String(e)})`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new ConfigError(`is not valid JSON: ${(e as Error).message}`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new ConfigError('must hold a JSON object');
  for (const [key, value] of Object.entries(raw)) {
    if (key === '$schema') continue;
    if (!Object.hasOwn(KEYS, key)) throw new ConfigError(`unknown key "${key}"; known: ${Object.keys(KEYS).map((k) => `"${k}"`).join(', ')}`);
    const problem = KEYS[key as keyof ExplorerConfig](value, root);
    if (problem) throw new ConfigError(`"${key}" ${problem}`);
  }
  return raw as ExplorerConfig;
}
