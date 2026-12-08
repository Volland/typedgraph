/**
 * Parses an HTML string into a `DocumentFragment`, e.g. for a setting description
 * with markup. Leading and trailing whitespace is dropped, so it adds no blank text nodes.
 * The string is parsed into an inert document by `DOMParser`, which runs no scripts,
 * and its nodes are moved into the fragment; only pass trusted HTML: it is not sanitized.
 */
export function htmlToFragment(htmlString: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(htmlString.trim(), 'text/html');
  const fragment = new DocumentFragment();
  fragment.append(...Array.from(parsed.body.childNodes));
  return fragment;
}
