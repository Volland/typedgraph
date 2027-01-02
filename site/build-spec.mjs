// Publish the Typed Graph Schema specification from spec/tgs/ into site/public/:
// spec/tgs/v<version>/ (rendered page plus source files), spec/tgs/ (redirect
// to the latest version) and ns/tgs/ (the namespace page for tgs: terms).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { marked } from 'marked';

const VERSION = '0.8';
// A draft is rendered at v<VERSION>/ with a notice; spec/tgs/ keeps pointing at the latest published version.
const DRAFT = true;
const src = 'spec/tgs';
const out = `site/public/spec/tgs/v${VERSION}`;
// Earlier versions are immutable copies kept in spec/tgs/archive/v<version>/.
const archived = existsSync(`${src}/archive`) ? readdirSync(`${src}/archive`).sort() : [];
/** The version `spec/tgs/` redirects to: the current one, or while it is a draft the newest archived one. */
const LATEST = DRAFT ? archived.map((v) => v.replace(/^v/, '')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1) : VERSION;

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');

function page({ title, description, depth, body }) {
  const up = '../'.repeat(depth);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <link rel="icon" href="${up}assets/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${up}assets/style.css">
</head>
<body>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="${up}"><img src="${up}assets/logo.svg" alt="">Typed Graph</a>
      <nav class="nav">
        <a href="${up}">Home</a>
        <a href="${up}docs.html">Docs</a>
        <a href="${up}demo.html">Demo</a>
        <a href="${up}guides.html">Guides</a>
        <a href="${up}blog.html">Blog</a>
        <a href="https://github.com/Volland/typedgraph">GitHub</a>
        <button class="theme-toggle" aria-label="Toggle theme">☾</button>
      </nav>
    </div>
  </header>

  <main class="wrap post">
${body}
  </main>

  <footer>
    <div class="wrap">
      <span>Typed Graph Schema · text CC BY 4.0, JSON Schema and examples MIT · by Volodymyr Pavlyshyn.</span>
      <span><a href="${up}docs.html">Docs</a> · <a href="https://github.com/Volland/typedgraph">GitHub</a> · <a href="${up}impressum.html">Impressum</a> · <a href="${up}datenschutz.html">Datenschutz</a> · <a href="${up}agb.html">AGB</a></span>
    </div>
  </footer>
  <script src="${up}assets/site.js"></script>
</body>
</html>
`;
}

rmSync('site/public/spec', { recursive: true, force: true });
rmSync('site/public/ns', { recursive: true, force: true });
const renderer = new marked.Renderer();
renderer.heading = ({ tokens, depth }) => {
  const html = marked.parser([{ type: 'paragraph', tokens, raw: '', text: '' }]).replace(/^<p>|<\/p>\n?$/g, '');
  return `<h${depth} id="${slug(html)}">${html}</h${depth}>\n`;
};

/** Copy one version's files from `from` to `to` and render its page. */
// @tg: implements:: [[openspec:tgs-spec#Published specification]]
// @tg: implements:: [[openspec:tgs-spec#TGS 0.8 draft]]
function publish(from, to, version, treeUrl, draft = false) {
  mkdirSync(to, { recursive: true });
  for (const f of ['SPEC.md', 'tgs.schema.json', 'namespace.json']) cpSync(`${from}/${f}`, `${to}/${f}`);
  cpSync(`${from}/examples`, `${to}/examples`, { recursive: true });
  const spec = marked.parse(readFileSync(`${from}/SPEC.md`, 'utf8'), { renderer, gfm: true });
  // Versions 0.1 to 0.5 name addresses under volland.github.io/obsigraph, which no longer resolve; their text stays as published.
  const moved = /\*\*This version\*\* \| `https:\/\/volland\.github\.io\/obsigraph\//.test(readFileSync(`${from}/SPEC.md`, 'utf8'))
    ? `<div class="callout">This version was published with addresses under <code>https://volland.github.io/obsigraph/</code>, which no longer resolve. It is the same text, served here at <code>https://typedgraph.org/spec/tgs/v${version}/</code>. Its <code>tgs:</code> namespace is now <code>https://typedgraph.org/ns/tgs#</code>; importers read the former one as the same terms. The <a href="../">latest version</a> uses the new addresses.</div>\n`
    : '';
  const notice = draft
    ? `<div class="callout">This is a draft of TGS ${version}. It is not yet published and may still change. The <a href="../">latest published version</a> is ${LATEST}.</div>\n`
    : '';
  const files = `${moved}${notice}<div class="callout">Files: <a href="SPEC.md">SPEC.md</a> · <a href="tgs.schema.json">tgs.schema.json</a> · <a href="namespace.json">namespace.json</a> · <a href="${treeUrl}">conformance examples</a></div>`;
  writeFileSync(
    `${to}/index.html`,
    page({
      title: `Typed Graph Schema (TGS) ${version}${draft ? ' (draft)' : ''}`,
      description: 'An open specification for typing markdown knowledge graphs with YAML schema notes that map to and from W3C SHACL.',
      depth: 4,
      body: spec.replace('</h1>\n', `</h1>\n${files}\n`),
    }),
  );
}

publish(src, out, VERSION, 'https://github.com/Volland/typedgraph/tree/main/spec/tgs/examples', DRAFT);
for (const v of archived) publish(`${src}/archive/${v}`, `site/public/spec/tgs/${v}`, v.replace(/^v/, ''), `https://github.com/Volland/typedgraph/tree/main/spec/tgs/archive/${v}/examples`);

writeFileSync(
  'site/public/spec/tgs/index.html',
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Typed Graph Schema</title><meta http-equiv="refresh" content="0; url=v${LATEST}/"><link rel="canonical" href="v${LATEST}/"></head><body><a href="v${LATEST}/">Typed Graph Schema ${LATEST}</a></body></html>\n`,
);

const ns = JSON.parse(readFileSync(`${src}/namespace.json`, 'utf8'));
const rows = ns.terms
  .map((t) => `        <tr id="${t.term}"><td><code>tgs:${t.term}</code></td><td>${escape(t.on)}</td><td>${escape(t.range)}</td><td>${escape(t.comment)}</td></tr>`)
  .join('\n');
mkdirSync('site/public/ns/tgs', { recursive: true });
writeFileSync(
  'site/public/ns/tgs/index.html',
  page({
    title: 'TGS namespace',
    description: `Terms of the Typed Graph Schema namespace ${ns.namespace}, used as annotations in SHACL exports.`,
    depth: 2,
    body: `    <h1>TGS namespace</h1>
    <p class="standfirst"><code>${escape(ns.namespace)}</code> (prefix <code>${ns.prefix}:</code>) names the annotations a <a href="../../spec/tgs/v${VERSION}/">Typed Graph Schema</a> SHACL export adds for what SHACL cannot express. SHACL engines ignore them.${DRAFT ? ` Terms marked TGS ${VERSION} belong to the draft and may still change.` : ''}</p>
    <table>
      <thead><tr><th>Term</th><th>On</th><th>Value</th><th>Meaning</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    <p>Machine-readable: <a href="../../spec/tgs/v${VERSION}/namespace.json">namespace.json</a>. Defined in section 13.4 of the specification.</p>
    <p>Formerly ${(ns.formerly ?? []).map((f) => `<code>${escape(f)}</code>`).join(', ')}, used by TGS 0.1 to 0.5. Importers read terms in a former namespace as the same terms.</p>`,
  }),
);
console.log(`Published TGS ${VERSION}${DRAFT ? ' (draft)' : ''} to ${out}/ and site/public/ns/tgs/; spec/tgs/ points to ${LATEST}`);
