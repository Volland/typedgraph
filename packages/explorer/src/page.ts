/** Script and style only from the explorer itself: text that slips through the renderer still runs nothing. */
export const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'";

/** Addresses of the views; the app reads which one to show from the address. */
export const PAGES = ['/', '/requirements', '/docs', '/source'];

/**
 * The HTML of every view. For a static build, `root` leads from the page to the site's own top folder, so that the
 * site works in any folder of a host, and `version` changes with the content, so that a browser does not mix two builds.
 */
export function pageHtml(built?: { root: string; version: string }): string {
  const asset = (name: string): string => (built ? `${built.root}${name}?v=${built.version}` : `/${name}`);
  return `<!doctype html>
<html lang="en"${built ? ` data-root="${built.root}" data-version="${built.version}"` : ''}>
<head>
<meta charset="utf-8">${built ? `\n<meta http-equiv="Content-Security-Policy" content="${POLICY}">\n<meta name="referrer" content="no-referrer">` : ''}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Typed Graph Explorer</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 4l8 8M4 4v8' stroke='%236d4fd9' stroke-width='1.5'/%3E%3Cg fill='%236d4fd9'%3E%3Ccircle cx='4' cy='4' r='2.5'/%3E%3Ccircle cx='4' cy='12' r='2.5'/%3E%3Ccircle cx='12' cy='12' r='2.5'/%3E%3C/g%3E%3C/svg%3E">
<link rel="stylesheet" href="${asset('app.css')}">
</head>
<body><div id="app"></div><noscript>The explorer needs JavaScript.</noscript><script type="module" src="${asset('app.js')}"></script></body>
</html>
`;
}
