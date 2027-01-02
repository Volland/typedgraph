// The website, https://typedgraph.org. `npm run build:site` writes it to site/dist/.
import { defineConfig } from 'astro/config';
import { markdown } from './markdown.mjs';

// @tg: implements:: [[openspec:website#Addresses stay]] {reviewed: "fp:36f19c57089a"}
// @tg: implements:: [[openspec:website#One build for the website]] {confidence: partial, note: "the pages; site/build.mjs makes the bundles, .github/workflows/pages.yml publishes", reviewed: "fp:36f19c57089a"}
export default defineConfig({
  site: 'https://typedgraph.org',
  // Pages keep the addresses they had as plain files: install.astro -> install.html, docs/index.astro -> docs/index.html.
  build: { format: 'preserve' },
  compressHTML: false,
  markdown,
  devToolbar: { enabled: false },
  // No scan for packages to pre-bundle: the pages' scripts are finished files in site/public/, which the scan does not find.
  // Bundled, because node_modules/ has another `cookie` (an old one for express) at its top level.
  vite: { optimizeDeps: { noDiscovery: true }, environments: { prerender: { resolve: { noExternal: ['cookie'] } } } },
});
