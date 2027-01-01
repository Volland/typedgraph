import * as links from '../links.js';
import { PAGES } from '../page.js';

const { root, version } = document.documentElement.dataset;

/** Where a static build lies on its host and which build it is; null when the explorer's server gives the pages. */
/** The context that tells whether files can be opened in an editor. */
export const EDITOR = 'editor';

export const built = root === undefined ? null : { root: new URL(root, location.href).pathname, version: version ?? '' };

/**
 * The address of a view as a link. A static build has a folder with an `index.html` for each view, which every host
 * serves without a rule for it, and may lie in a folder itself: `/docs?id=x` becomes `/repo/docs/?id=x`.
 */
// @tg: implements:: [[openspec:explorer-static-site#Works in any folder]] {confidence: partial}
export const own = (address: string): string => (built ? built.root + address.slice(1).replace(/^(\w+)(?=\?|$)/, '$1/') : address);

/** The view at a path of this site, such as `/docs`; null for any other path. */
export function viewAt(pathname: string): string | null {
  if (!built) return PAGES.includes(pathname) ? pathname : null;
  if (!pathname.startsWith(built.root)) return null;
  const view = `/${pathname.slice(built.root.length).replace(/(^|\/)index\.html$/, '').replace(/\/$/, '')}`;
  return PAGES.includes(view) ? view : null;
}

export const requirementHref = (id: string, change?: string | null): string => own(links.requirementHref(id, change));
export const capabilityHref = (name: string): string => requirementHref(links.capabilityId(name));
export const docHref = (id: string): string => own(links.docHref(id));

/** Rendered text with its links to the explorer's views turned into addresses of this site. */
export const ownLinks = (html: string): string => (built ? html.replace(/href="(\/(?:requirements|docs|source)\?[^"]*)"/g, (_, address: string) => `href="${own(address)}"`) : html);
