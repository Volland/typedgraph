// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToFragment } from '../src/utils/html-utils';

describe('htmlToFragment', () => {
  it('returns a DocumentFragment holding the parsed nodes in order', () => {
    const fragment = htmlToFragment('Read <code>knows:: [[Bob]]</code> as an <em>edge</em>.');
    expect(fragment).toBeInstanceOf(DocumentFragment);
    expect([...fragment.childNodes].map((n) => n.nodeName)).toEqual(['#text', 'CODE', '#text', 'EM', '#text']);
    expect(fragment.textContent).toBe('Read knows:: [[Bob]] as an edge.');
  });

  it('keeps nested elements and their attributes', () => {
    const fragment = htmlToFragment('<p>See <a href="https://example.com" class="external">the <strong>docs</strong></a></p>');
    const link = fragment.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.com');
    expect(link?.className).toBe('external');
    expect(link?.querySelector('strong')?.textContent).toBe('docs');
  });

  it('trims surrounding whitespace, so no blank text nodes are added', () => {
    const fragment = htmlToFragment('\n  <b>bold</b>  \n');
    expect(fragment.childNodes).toHaveLength(1);
    expect(fragment.firstChild?.nodeName).toBe('B');
  });

  it('keeps whitespace between elements', () => {
    const fragment = htmlToFragment('<b>a</b> <i>b</i>');
    expect(fragment.textContent).toBe('a b');
  });

  it('returns plain text as a single text node', () => {
    const fragment = htmlToFragment('Just text');
    expect(fragment.childNodes).toHaveLength(1);
    expect(fragment.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(fragment.textContent).toBe('Just text');
  });

  it('returns an empty fragment for an empty or blank string', () => {
    expect(htmlToFragment('').childNodes).toHaveLength(0);
    expect(htmlToFragment('   \n\t').childNodes).toHaveLength(0);
  });

  it('decodes entities and does not treat escaped markup as elements', () => {
    const fragment = htmlToFragment('a &lt;b&gt; &amp; c');
    expect(fragment.childNodes).toHaveLength(1);
    expect(fragment.textContent).toBe('a <b> & c');
  });

  it('returns a new fragment on every call', () => {
    expect(htmlToFragment('<b>x</b>')).not.toBe(htmlToFragment('<b>x</b>'));
  });
});
