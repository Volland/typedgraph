import { flag } from './cli/args.mjs';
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

export function codeFilter(only: readonly string[] | undefined, ignore: readonly string[] | undefined): CodeFilter {
  const onlySet = only === undefined ? null : new Set(only.filter(Boolean));
  const ignoreSet = new Set((ignore ?? []).filter(Boolean));
  return { only: onlySet, ignore: ignoreSet, keeps: (code) => (!onlySet || onlySet.has(code)) && !ignoreSet.has(code) };
}
