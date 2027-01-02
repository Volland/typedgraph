/** The file that says a folder holds a static build. */
export const MARKER = 'explorer-build.json';

/**
 * Where a static build keeps the data for `name`, such as a file's path. Works on every host and file system: only
 * letters, digits, `.`, `_`, `-` and the slashes of the name are kept, and no part starts with a dot, which some hosts
 * leave out.
 */
export function dataPath(kind: 'requirements' | 'capabilities' | 'docs' | 'source', name: string): string {
  const safe = name.split('/').map((part) => part.replace(/^\.|[^\p{L}\p{N}._-]/gu, (c) => `~${c.codePointAt(0)!.toString(16)}~`));
  return `${kind}/${safe.join('/')}.json`;
}
