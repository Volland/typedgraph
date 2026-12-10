import { ROW_INDENT } from './help.mjs';

/** Scores at or above this are too far off to suggest, as in git. */
export const SIMILARITY_FLOOR = 7;

/**
 * Edit distance from `typed` to `candidate` with git's weights for command suggestions: swapping two adjacent
 * characters costs nothing, substituting one costs 2, inserting one (a character the typed word lacks) costs 1, and
 * deleting one (a character typed in excess) costs 3, so a word that is a mistyped or shortened command scores low.
 */
export function suggestionDistance(typed: string, candidate: string): number {
  const SWAP = 0, SUBSTITUTE = 2, INSERT = 1, DELETE = 3;
  const rows = typed.length + 1;
  const cols = candidate.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j * INSERT : j === 0 ? i * DELETE : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j - 1]! + (typed[i - 1] === candidate[j - 1] ? 0 : SUBSTITUTE),
        d[i - 1]![j]! + DELETE,
        d[i]![j - 1]! + INSERT,
      );
      if (i > 1 && j > 1 && typed[i - 1] === candidate[j - 2] && typed[i - 2] === candidate[j - 1]) {
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + SWAP);
      }
    }
  }
  return d[typed.length]![candidate.length]!;
}

/**
 * The candidates most similar to a word typed as a command, sorted by name: a candidate the word is a prefix of scores
 * 1, any other one its `suggestionDistance` plus 1, and those with the best score are kept unless it reaches
 * `SIMILARITY_FLOOR`. Matching ignores case.
 */
export function similarCommands(typed: string, candidates: readonly string[]): string[] {
  const word = typed.toLowerCase();
  if (!word) return [];
  const scored = [...new Set(candidates)].map((c) => {
    const name = c.toLowerCase();
    return [c, name.startsWith(word) ? 1 : suggestionDistance(word, name) + 1] as const;
  });
  const best = Math.min(...scored.map(([, score]) => score));
  if (!(best < SIMILARITY_FLOOR)) return [];
  return scored.filter(([, score]) => score === best).map(([c]) => c).sort();
}

/**
 * The message for an unknown command: `tg: unknown command "<words>"; run tg --help`, followed, when some are
 * similar to the last word, by the most similar commands, each on its own indented line after `prefix` (the words
 * before it, so a sub-command shows by its path).
 */
export function unknownCommandMessage(words: readonly string[], candidates: readonly string[]): string {
  const head = `tg: unknown command "${words.join(' ')}"; run tg --help\n`;
  const similar = similarCommands(words[words.length - 1] ?? '', candidates);
  if (!similar.length) return head;
  const prefix = words.slice(0, -1).map((w) => `${w} `).join('');
  const title = similar.length === 1 ? 'The most similar command is' : 'The most similar commands are';
  return `${head}\n${title}\n${similar.map((c) => `${' '.repeat(ROW_INDENT)}${prefix}${c}\n`).join('')}`;
}
