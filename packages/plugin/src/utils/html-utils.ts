/**
 * Parses an HTML string into a `DocumentFragment`, e.g. for a setting description
 * with markup. Leading and trailing whitespace is dropped, so it adds no blank text nodes.
 * Only pass trusted HTML: the markup is not sanitized.
 */
export function htmlToFragment(htmlString: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = htmlString.trim();
  return template.content;
}
