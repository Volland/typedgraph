import { describe, expect, it } from 'vitest';
import { mdxToMarkdown, pathResolver } from '../src/index.js';

const AT = '@' + 'tg:';
const convert = (...lines: string[]) => {
  const out = mdxToMarkdown(lines.join('\n')).split('\n');
  expect(out).toHaveLength(lines.length);
  return out;
};

describe('mdxToMarkdown', () => {
  // @tg: verifies:: [[openspec:tg-cli#MDX syntax in notes#JavaScript makes no findings]]
  // @lat: [[tests/mdx-notes#JavaScript is left out]]
  it('leaves ESM, JSX attributes, expressions and comments out and keeps line numbers', () => {
    const out = convert(
      '---',
      'type: Guide',
      '---',
      "import { Tabs } from '../tabs'",
      'export const sample = `',
      '# Not a heading',
      '',
      '- explains:: [[hidden]]',
      '`',
      '',
      '# Setup',
      '',
      '<Card',
      '  text="[[hidden]]"',
      '  render={() => {',
      '    return "- explains:: [[hidden]]"',
      '  }}',
      '/>',
      '{/*',
      '## Not a heading either',
      '*/}',
      'Costs {price["[[hidden]]"]} now, see [[limits]].',
    );
    expect(out.slice(0, 3)).toEqual(['---', 'type: Guide', '---']);
    expect(out[10]).toBe('# Setup');
    expect(out[21]).toMatch(/^Costs\s+now, see \[\[limits\]\]\.$/);
    expect(out.filter((l, n) => n > 2 && n !== 10 && n !== 21 && l.trim())).toEqual([]);
  });

  // @lat: [[tests/mdx-notes#Markdown inside components]]
  it('reads Markdown between tags at any indentation', () => {
    const out = convert(
      '<Tabs>',
      '    <TabItem value="npm">',
      '        ## With npm',
      '',
      '        - explains:: [[limits]]',
      '',
      '        ```jsx',
      '        <App code={1} />',
      '        ```',
      '    </TabItem>',
      '</Tabs>',
      '',
      '<b>x</b> ## Inline',
      '<li>explains:: [[limits]]</li>',
      '## After',
    );
    expect(out[2]).toBe('## With npm');
    expect(out[4]).toBe('- explains:: [[limits]]');
    expect(out[7]).toContain('<App code={1} />');
    expect(out[12]).not.toMatch(/^\s*##/);
    expect(out[13]).not.toContain('explains::');
    expect(out[14]).toBe('## After');
  });

  // @lat: [[tests/mdx-notes#Escaped braces and comments]]
  // @tg: verifies:: [[openspec:tg-cli#Edge properties and comments in MDX notes#MDX comment form]]
  it('unescapes braces and gives tg comments the HTML form', () => {
    const out = convert(
      '- explains:: [[limits]] \\{since: "2.3"\\}',
      `{/* ${AT} {audience: admins} */}`,
      '{/* a note to editors */}',
      `<!-- ${AT} {audience: admins} -->`,
      'Code `\\{a\\} {b} <C>` stays.',
    );
    expect(out).toEqual(['- explains:: [[limits]] {since: "2.3"}', `<!-- ${AT} {audience: admins} -->`, '', `<!-- ${AT} {audience: admins} -->`, 'Code `\\{a\\} {b} <C>` stays.']);
  });

  // @lat: [[tests/mdx-notes#Broken syntax]]
  it('keeps what nothing closes and goes on reading', () => {
    expect(convert('Open { brace', '', '## Next')).toEqual(['Open { brace', '', '## Next']);
    expect(convert('Less <than', '', '## Next')[2]).toBe('## Next');
    expect(convert('export const a = {', '', '## Next')[2]).toBe('## Next');
  });
});

// @lat: [[tests/mdx-notes#Links and extensions]]
it('resolves links to MDX pages', () => {
  const paths = ['docs/setup.mdx', 'docs/both.md', 'docs/both.mdx', 'a/far.md', 'docs/far.mdx'];
  const resolve = pathResolver(() => paths);
  for (const target of ['setup', 'setup.mdx', 'setup.md', './setup', './setup.md', 'docs/setup']) expect(resolve(target, 'docs/index.md'), target).toBe('docs/setup.mdx');
  expect(resolve('both.md', 'docs/index.md')).toBe('docs/both.md');
  expect(resolve('both.mdx', 'docs/index.md')).toBe('docs/both.mdx');
  expect(resolve('both', 'docs/index.md')).toBeNull();
  expect(resolve.ambiguous?.('both', 'docs/index.md')).toEqual(['docs/both.md', 'docs/both.mdx']);
  expect(resolve('far', 'docs/index.md')).toBe('docs/far.mdx');
});
