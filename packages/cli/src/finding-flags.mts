import { flag } from './cli/args.mjs';
import { similarCommands } from './cli/suggest.mjs';
import { UsageError } from './cli/usage-error.mjs';
import type { Formatter, StyleOptions } from './colors.mjs';
import { MISSING_ONTOLOGY } from './schema-folder.mjs';

/** `--only`, shared by the commands that report findings with codes (`validate`, `ontology check`). */
export const ONLY_FLAG = flag({ kind: 'string', separator: ',', placeholder: 'code', description: 'report and count only these comma-separated finding codes, which tg help diagnostics lists' });

/** `--ignore`, shared by the commands that report findings with codes (`validate`, `ontology check`). */
export const IGNORE_FLAG = flag({ kind: 'string', separator: ',', placeholder: 'code', description: 'leave out these comma-separated finding codes, also for the exit code' });

/** `--ignore missing-ontology`, for the commands that otherwise stop without schema notes (`cypher`, `ontology`). */
export const IGNORE_MISSING_ONTOLOGY_FLAG = flag({ kind: 'choice', separator: ',', choices: [MISSING_ONTOLOGY], placeholder: 'code', description: 'missing-ontology: carry on without schema notes' });

/** The selection `--only` and `--ignore` make, from their codes as the parser split them. */
export interface CodeFilter {
  /** The codes of `--only`, or null when it is not given. */
  only: ReadonlySet<string> | null;
  ignore: ReadonlySet<string>;
  /** Whether a finding with this code is reported. */
  keeps(code: string): boolean;
}

/**
 * The filter for a command whose findings carry one of `known` (its table in `diagnostics.mts`). Any other code is a
 * usage error: a misspelled `--only` would hide every finding and pass.
 */
export function codeFilter(only: readonly string[] | undefined, ignore: readonly string[] | undefined, known: Readonly<Record<string, unknown>>): CodeFilter {
  const unknown = ([['--only', only], ['--ignore', ignore]] as const).flatMap(([name, codes]) => (codes ?? []).filter((c) => c && !Object.hasOwn(known, c)).map((c) => {
    const similar = similarCommands(c, Object.keys(known));
    return `unknown finding code "${c}" for ${name}${similar.length ? `; did you mean ${similar.join(' or ')}?` : ''}`;
  }));
  if (unknown.length) throw new UsageError(`${unknown.join('\n')}\ntg help diagnostics lists the codes`);
  const onlySet = only === undefined ? null : new Set(only.filter(Boolean));
  const ignoreSet = new Set((ignore ?? []).filter(Boolean));
  return { only: onlySet, ignore: ignoreSet, keeps: (code) => (!onlySet || onlySet.has(code)) && !ignoreSet.has(code) };
}

/** The warning that `--only` hides the finding `message` of a missing ontology, or null when it does not; `--ignore missing-ontology` silences it. */
export function hiddenOntologyWarning(filter: CodeFilter, message: string, fmt: Formatter<StyleOptions>): string | null {
  if (!filter.only || filter.only.has(MISSING_ONTOLOGY) || filter.ignore.has(MISSING_ONTOLOGY)) return null;
  const only = [...filter.only, MISSING_ONTOLOGY].join(',');
  return `${fmt.warning('warning')} ${message} --only hides the ${MISSING_ONTOLOGY} finding: report it with --only ${only}, or pass --ignore ${MISSING_ONTOLOGY} to skip it without this warning.\n`;
}
