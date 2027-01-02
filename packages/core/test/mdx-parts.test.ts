import { expect, it } from 'vitest';
import { lookupSymbol, scanAnnotations, scanFile } from '../src/code.js';
import { parseMarkdown } from '../src/index.js';

const AT = '@' + 'tg:';
const PAGE = `---
type: Guide
---
import { Form } from '../form'

# Login

Text with <b id="inline">no part</b>.

{/* <Form id="commented" /> */}

## Sign in

<Form
  id="form"
  data-id="other"
>
  Inside.
</Form>

\`\`\`md
## Not a heading
\`\`\`

export function Demo() {
  return <Form id="nested" />;
}

## Sign out

<Form id={'last'} />
`;

const parts = (text: string) => scanFile('docs/login.mdx', text)!.symbols.map((s) => [s.parent ? `${s.parent}#${s.name}` : s.name, s.kind, s.startLine, s.endLine]);

// @tg: verifies:: [[openspec:symbol-provider#MDX page parts#Parts of a page]]
// @lat: [[tests/mdx-notes#MDX parts]]
it('finds sections, elements with an id and exports', () => {
  expect(parts(PAGE)).toEqual([
    ['Login', 'section', 6, 31],
    ['Login#Sign in', 'section', 12, 28],
    ['^form', 'element', 14, 19],
    ['Demo', 'function', 25, 27],
    ['Login#Sign out', 'section', 29, 31],
    ['^last', 'element', 31, 31],
  ]);
  expect(lookupSymbol('docs/login.mdx', PAGE, 'Login#Sign in').status).toBe('found');
  expect(lookupSymbol('docs/login.mdx', PAGE, 'Sign in')).toEqual({ status: 'absent' });
  expect(parts('# A\n\n## B\n\n### C\n').map((p) => p[0])).toEqual(['A', 'A#B', 'A#B#C']);
});

// @tg: verifies:: [[openspec:tg-annotations#Edge source in MDX pages#Comment above a heading]]
// @tg: verifies:: [[openspec:tg-annotations#Edge source in MDX pages#Comment inside a part]]
// @tg: verifies:: [[openspec:tg-annotations#Edge source in MDX pages#Comment before the first heading]]
// @lat: [[tests/mdx-notes#Comments attach to parts]]
it('attaches a comment to the part below it, around it or the page', () => {
  const c = (n: number) => `{/* ${AT} implements:: [[r${n}]] {since: "${n}"} */}`;
  const text = [
    c(1), '', 'Intro.', '', c(2), c(3), '', '# Login', '', 'Text.', '', c(4), '', 'More.', '',
    '{/*', ` * ${AT} implements:: [[r5]]`, ' */}', '<Form id="form">', `  ${c(6)}`, '', '  Inside.', '</Form>', '',
    c(7), 'export const demo = 1;', '',
  ].join('\n');
  const { annotations, diagnostics } = scanAnnotations('docs/login.mdx', text);
  expect(diagnostics).toEqual([]);
  expect(annotations.map((a) => [a.edges[0]!.target, a.source.kind === 'symbol' ? a.source.symbolPath : null])).toEqual([
    ['r1', null], ['r2', 'Login'], ['r3', 'Login'], ['r4', 'Login'], ['r5', '^form'], ['r6', '^form'], ['r7', 'demo'],
  ]);
  expect(annotations[0]!.edges[0]!.props).toEqual({ since: '1' });
});

// @lat: [[tests/mdx-notes#Heading below a comment]]
it('keeps a heading right below an HTML comment', () => {
  expect(parseMarkdown('a.md', '# A\n\n<!-- one\ntwo -->\n## B\n\n<!-- x -->\n## C\n').flat.map((s) => s.heading)).toEqual(['A', 'B', 'C']);
});
