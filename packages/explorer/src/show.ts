import type { Area, Level, Show } from './types.js';

export const AREAS: readonly Area[] = ['code', 'test', 'docs'];
export const LEVELS: readonly Level[] = ['off', 'stats', 'full'];
export const SHOW_ALL: Show = { code: 'full', test: 'full', docs: 'full' };

/** Whether something is left out. */
export const limited = (show: Show): boolean => AREAS.some((a) => show[a] !== 'full');

const PROSE = /\.(md|mdx|markdown|adoc|asciidoc|rst)$/i;
const TEST_FOLDER = /(^|\/)(tests?|__tests__|__mocks__|__snapshots__|testdata|e2e)\//i;
const TEST_FILE = /(^|\/)(test_[^/]*\.py|conftest\.py|[^/]*([._-]test|\.spec|_spec)\.\w+|[^/]*(Test|Tests|Spec)\.(java|kt|kts|cs|scala|groovy|swift|php))$/;
const SPEC_FOLDER = /(^|\/)spec\/.*\.rb$/;
/** Tests written into a code file: Rust, JavaScript, Python, Go, Java and C#. */
const TEST_INSIDE = /^\s*(#\[(cfg\(.*\b)?(\w+::)?test\b|(it|test|describe)(\.\w+)*\s*\(\s*['"`]|(async )?def test_|func Test[A-Z]|@Test\b|\[(Fact|Theory|Test|TestMethod)\b)|\bverifies::\s*\[\[/m;

/**
 * The areas a file's text belongs to; it is shown only when each of them is `full`. OpenSpec files belong to none:
 * they are what the explorer is for. `docs` holds the files of the docs folder and the decision records of other
 * spec frameworks, and `text` is asked for only when the path does not decide it.
 */
// @tg: implements:: [[openspec:explorer-static-site#Areas left out]] {confidence: partial}
export function areasOf(file: string, files: { openspec: ReadonlySet<string>; docs: ReadonlySet<string> }, text: () => string | null): Area[] {
  if (files.openspec.has(file)) return [];
  if (files.docs.has(file) || file.startsWith('openspec/')) return ['docs'];
  const test = TEST_FOLDER.test(file) || TEST_FILE.test(file) || SPEC_FOLDER.test(file);
  if (PROSE.test(file)) return test ? ['docs', 'test'] : ['docs'];
  if (test) return ['test'];
  return TEST_INSIDE.test(text() ?? '') ? ['code', 'test'] : ['code'];
}
