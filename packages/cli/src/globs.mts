import { compileIgnore } from '@typedgraph/core';

/** A glob for each choice of its `{a,b}` groups; braces without a comma, or escaped ones, stay as written. */
export function expandBraces(glob: string): string[] {
  for (let open = glob.indexOf('{'); open !== -1; open = glob.indexOf('{', open + 1)) {
    if (glob[open - 1] === '\\') continue;
    const parts: string[] = [];
    let depth = 0;
    let start = open + 1;
    for (let i = open; i < glob.length; i++) {
      const c = glob[i];
      if (c === '\\') i++;
      else if (c === '{') depth++;
      else if (c === ',' && depth === 1) {
        parts.push(glob.slice(start, i));
        start = i + 1;
      } else if (c === '}' && --depth === 0) {
        if (!parts.length) break;
        parts.push(glob.slice(start, i));
        return parts.flatMap((p) => expandBraces(glob.slice(0, open) + p + glob.slice(i + 1)));
      }
    }
  }
  return [glob];
}

/**
 * Matches project-relative paths against the entries of a `.tg/config.json` list. An entry names a file, a folder with
 * everything below it, or a glob of either; `!` takes files back out, and the last match wins. Only the entries that
 * `select` accepts add files, while every `!` entry counts.
 */
// @lat: [[cli#File lists in the config]]
// @tg: implements:: [[openspec:tg-cli#File lists in the project config]]
export function globMatcher(entries: readonly string[], select: (glob: string) => boolean = () => true): (path: string) => boolean {
  const rules = entries.flatMap((entry) => {
    const negate = entry.startsWith('!') ? '!' : '';
    return expandBraces(entry.slice(negate.length).trim().replace(/^\.\//, '')).flatMap((glob) => {
      const folder = glob.replace(/^\/+|\/+$/g, '');
      return folder && (negate || select(glob)) ? [`${negate}${glob}`, `${negate}/${folder}/**`] : [];
    });
  });
  const compiled = compileIgnore(rules.join('\n'));
  return (path) => compiled.test(path, false) === true;
}
