// Render the long-form articles in articles/*.md into flat blog pages, and the practical guides
// (guide: true) into guide pages, in site/.
// The Markdown stays the source; run `npm run site:articles` after editing one.
import { readFileSync, writeFileSync } from 'node:fs';
import { marked } from 'marked';

const POSTS = [
  {
    src: 'articles/typed-graph-for-coders.md',
    out: 'site/src/pages/blog-typed-graph-for-coders.html',
    title: 'Two Graphs in Your Codebase',
    description: 'A deep dive into typed graphs for developers: what to model, what to leave to the machine, why specs are code now, and a small ontology for intent and code.',
    related: ['blog-code-ontology.html', 'One vocabulary for the whole team: using the code ontology'],
  },
  {
    src: 'articles/code-ontology-in-practice.md',
    out: 'site/src/pages/blog-code-ontology.html',
    title: 'Using the Code Ontology',
    description: 'One small ontology that tg init installs: how developers, architects, product people and coding agents use it, and how it exports to SHACL.',
    related: ['blog-typed-graph-for-coders.html', 'Your codebase has two graphs. You only maintain one.'],
  },
  {
    src: 'articles/composable-ontologies.md',
    out: 'site/src/pages/blog-composable-ontologies.html',
    title: 'Composable Ontology Graphs',
    description: 'A gallery of downloadable ontologies as plain Markdown (Zettelkasten, books, requirements, prompts and agents) and the rules for combining them: a shared core, multi-label notes and mixins.',
    related: ['ontologies.html', 'The ontology gallery: download and use'],
  },
];
POSTS.push(
  {
    src: 'articles/shared-space-for-agents-and-humans.md',
    out: 'site/src/pages/blog-shared-space.html',
    title: 'A Shared Space for Agents and Humans',
    description: 'Why coding agents need the same documented, checked knowledge as the people they work with, and how Typed Graph keeps it in plain Markdown with typed links, a check and agent hooks.',
    date: '7 October 2026',
    related: ['blog-claude-code-memory.html', 'Give Claude Code a memory in five minutes'],
  },
  {
    src: 'articles/claude-code-memory-in-five-minutes.md',
    out: 'site/src/pages/blog-claude-code-memory.html',
    title: 'Give Claude Code a Memory in Five Minutes',
    description: 'Install the tg CLI, let tg init wire up Claude Code, write a first typed link, and see what the agent gets: search first, a graph to query and a check it cannot skip.',
    date: '7 October 2026',
    related: ['agents.html', 'Typed Graph for agents'],
  },
  {
    src: 'articles/zettelkasten-thinking-machine.md',
    out: 'site/src/pages/blog-zettelkasten-thinking-machine.html',
    title: 'A Slip Box That Answers Back',
    description: 'Build a Zettelkasten as a typed graph, connect it to the books and articles you read, compose it with a library ontology, and ask it questions a folder of notes cannot answer.',
    date: '8 October 2026',
    related: ['blog-composable-ontologies.html', 'Ontologies you can download, and combine'],
  },
  {
    src: 'articles/specs-that-know-their-code.md',
    out: 'site/src/pages/blog-specs-that-know-their-code.html',
    title: 'Specs That Know Where Their Code Is',
    description: 'Tracing OpenSpec requirements to the code that implements them, the tests that prove them and the docs that explain them, and what an honest audit of 212 requirements found on the way.',
    date: '8 October 2026',
    related: ['blog-typed-graph-for-coders.html', 'Two graphs in your codebase'],
  },
  {
    src: 'articles/bring-your-own-spec-framework.md',
    out: 'site/src/pages/blog-spec-frameworks.html',
    title: 'Bring Your Own Spec Framework',
    description: 'tg now traces Spec Kit, Kiro-style specs, BMAD, Get Shit Done and architecture decision records to code, tests and docs, next to OpenSpec, and tg init picks and installs the framework for you.',
    date: '27 October 2026',
    related: ['spec-frameworks.html', 'Supported spec frameworks, and how to add yours'],
  },
  {
    src: 'articles/one-file-or-a-graph.md',
    out: 'site/src/pages/blog-one-file-or-a-graph.html',
    title: 'One Big File or a Graph?',
    description: 'What about sixty papers, benchmarks and vendor reports say about agent context: one monolithic Markdown or XML file, or small typed files fetched on demand, and the layered design the evidence points to.',
    date: '9 November 2026',
    related: ['blog-shared-space.html', 'A shared space for agents and humans'],
  },
  {
    src: 'articles/explainable-blocks.md',
    out: 'site/src/pages/blog-explainable-blocks.html',
    title: 'Explainable Blocks',
    description: 'Typed Graph 0.26 lets a type declare and explain the XML blocks inside its sections. Blocks with an id become graph nodes that code can point at, the rest stays prose, and tg checks both.',
    date: '11 November 2026',
    related: ['blog-declaring-elements.html', 'Declaring document elements: one shape, one reading'],
  },
  {
    src: 'articles/declaring-document-elements.md',
    out: 'site/src/pages/blog-declaring-elements.html',
    title: 'Declaring Document Elements',
    description: 'TGS 0.5 fixes how a type declares the XML blocks inside its documents: YAML declares, XML occurs, attributes have four keys and a reserved id, nested tags have a scope, and every shorthand has one normal form.',
    date: '11 November 2026',
    related: ['blog-explainable-blocks.html', 'Explainable blocks: an ontology for the inside of your documents'],
  },
  {
    src: 'articles/team-map-people-and-agents.md',
    out: 'site/src/pages/blog-team-map.html',
    title: 'A Team Map in tg',
    description: 'Write your team\'s transactive memory down as a typed graph next to the code: who owns, who knows, who decided, which agent acts for whom, and the skills that teach agents to route people to each other.',
    date: '18 November 2026',
    related: ['blog-shared-space.html', 'A shared space for agents and humans'],
  },
  {
    src: 'articles/the-change-loop.md',
    out: 'site/src/pages/blog-change-loop.html',
    title: 'The Change Loop',
    description: 'Before an edit, after it, over time and in the pull request: tg context, impact, drift, record, link and review, and a GitHub Action that keeps one comment per pull request. What each does, why a team with coding agents needs it, and how to use it.',
    date: '10 December 2026',
    related: ['blog-specs-that-know-their-code.html', 'Specs that know where their code is'],
  },
  {
    src: 'articles/sessions-are-evidence.md',
    out: 'site/src/pages/blog-session-harvest.html',
    title: 'Sessions Are Evidence',
    description: 'tg sessions reads the transcripts Claude Code and Codex already write into a local, redacted cache, and tg harvest turns the decisions made in them into quoted, checked proposals that your team reviews in a pull request.',
    date: '12 December 2026',
    related: ['blog-change-loop.html', 'The change loop: context, impact, drift and review'],
  },
  {
    src: 'articles/roles-for-agents.md',
    out: 'site/src/pages/blog-agent-roles.html',
    title: 'Roles for Agents',
    description: 'A role in .tg/config.json says which part of your docs one kind of agent works from. How to declare one, how to put a Claude Code agent behind it, and what 27 test reviews did and did not show.',
    date: '26 December 2026',
    related: ['blog-graph-view-roles.html', 'One graph, several readers: roles in the Graph view'],
  },
  {
    src: 'articles/roles-in-the-graph-view.md',
    out: 'site/src/pages/blog-graph-view-roles.html',
    title: 'Roles in the Graph View',
    description: 'Name the questions you ask your Obsidian vault as roles and switch between them in the Typed Graph view: three roles for the demo vault, how they work with filters and queries, and what happens when one breaks.',
    date: '26 December 2026',
    related: ['blog-agent-roles.html', 'Give your reviewer less to read: roles for agents'],
  },
);
POSTS.push(
  {
    src: 'articles/guide-shared-memory.md',
    out: 'site/src/pages/guide-shared-memory.html',
    guide: true,
    title: 'One Memory for Your Agents and Your Team',
    description: 'A practical guide to Typed Graph as the memory people and coding agents share: what goes in it, how each side reads it, the three kinds of memory and the weekly routine that keeps it true.',
    date: '26 December 2026',
    related: ['guide-co-create.html', 'Build the graph with your agent'],
  },
  {
    src: 'articles/guide-co-create.md',
    out: 'site/src/pages/guide-co-create.html',
    guide: true,
    title: 'Build the Graph with Your Agent',
    description: 'A practical guide to writing project memory together with a coding agent: the agent proposes with a diff first, three checks catch its mistakes, and a person decides in the pull request.',
    date: '26 December 2026',
    related: ['guide-coding.html', 'A coding loop with tg'],
  },
  {
    src: 'articles/guide-coding.md',
    out: 'site/src/pages/guide-coding.html',
    guide: true,
    title: 'A Coding Loop with tg',
    description: 'A practical guide for developers who code with an agent: context before the edit, impact and tests after it, drift, a recorded decision, a reviewer with a role and a pull request that knows who must agree.',
    date: '26 December 2026',
    related: ['guide-decisions.html', 'Decisions that stay decided'],
  },
  {
    src: 'articles/guide-decisions.md',
    out: 'site/src/pages/guide-decisions.html',
    guide: true,
    title: 'Decisions That Stay Decided',
    description: 'A practical guide to decisions in Typed Graph: write one in five minutes, keep the options that lost, supersede without losing history, name accepted conflicts with a deadline, and let only people decide.',
    date: '26 December 2026',
    related: ['guide-product.html', 'Product decisions next to the code'],
  },
  {
    src: 'articles/guide-product-decisions.md',
    out: 'site/src/pages/guide-product.html',
    guide: true,
    title: 'Product Decisions Next to the Code',
    description: 'A practical guide for product managers: where a product decision lives so code and agents follow it, how to see what is built and tested, a role for product, and how to stay the one who decides.',
    date: '26 December 2026',
    related: ['guide-shared-memory.html', 'One memory for your agents and your team'],
  },
);
const LINKS = { 'guide-shared-memory.md': 'guide-shared-memory.html', 'guide-co-create.md': 'guide-co-create.html', 'guide-coding.md': 'guide-coding.html', 'guide-decisions.md': 'guide-decisions.html', 'guide-product-decisions.md': 'guide-product.html', 'shared-space-for-agents-and-humans.md': 'blog-shared-space.html', 'claude-code-memory-in-five-minutes.md': 'blog-claude-code-memory.html', 'typed-graph-for-coders.md': 'blog-typed-graph-for-coders.html', 'code-ontology-in-practice.md': 'blog-code-ontology.html', 'composable-ontologies.md': 'blog-composable-ontologies.html', 'zettelkasten-thinking-machine.md': 'blog-zettelkasten-thinking-machine.html', 'specs-that-know-their-code.md': 'blog-specs-that-know-their-code.html', 'bring-your-own-spec-framework.md': 'blog-spec-frameworks.html', 'one-file-or-a-graph.md': 'blog-one-file-or-a-graph.html', 'explainable-blocks.md': 'blog-explainable-blocks.html', 'declaring-document-elements.md': 'blog-declaring-elements.html', 'team-map-people-and-agents.md': 'blog-team-map.html', 'the-change-loop.md': 'blog-change-loop.html', 'sessions-are-evidence.md': 'blog-session-harvest.html', 'roles-for-agents.md': 'blog-agent-roles.html', 'roles-in-the-graph-view.md': 'blog-graph-view-roles.html' };
const DATE = '6 October 2026';

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

marked.use({
  renderer: {
    code: ({ text }) => `<pre>${escape(text)}</pre>\n`,
    link({ href, tokens }) {
      return `<a href="${escape(LINKS[href] ?? href)}">${this.parser.parseInline(tokens)}</a>`;
    },
  },
});

for (const p of POSTS) {
  const lines = readFileSync(p.src, 'utf8').split('\n');
  const heading = lines.shift().replace(/^# /, '');
  const rest = lines.join('\n').trim();
  const sub = /^\*(.+?)\*\n/.exec(rest);
  const body = rest.slice(sub ? sub[0].length : 0).replace(/^\s*---\s*\n/, '').replace(/\n---\s*\n(?=\*[^\n]+\*\s*$)/, '\n');
  // Code samples hold @tg: examples; keep tg check from reading this page as annotations.
  const html = marked.parse(body).replace(/@(tg|lat):/g, '@<span></span>$1:').trimEnd().replace(/<p><em>([^]*)<\/em><\/p>$/, '<p class="note"><em>$1</em></p>');
  const [relHref, relTitle] = p.related;
  writeFileSync(
    p.out,
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(p.title)}</title>
  <meta name="description" content="${escape(p.description)}">
  <meta property="og:title" content="${escape(heading)}">
  <meta property="og:description" content="${escape(p.description)}">
  <meta property="og:image" content="https://typedgraph.org/assets/og.png">
  <meta property="og:type" content="article">
  <link rel="icon" href="assets/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="./"><img src="assets/logo.svg" alt="">Typed Graph</a>
      <nav class="nav">
        <a href="./">Home</a>
        <a href="agents.html">Agents</a>
        <a href="obsidian.html">Obsidian</a>
        <a href="teams.html">Teams</a>
        <a href="docs.html">Docs</a>
        <a href="demo.html">Demo</a>
        <a href="guides.html"${p.guide ? ' class="active"' : ''}>Guides</a>
        <a href="ontologies.html">Ontologies</a>
        <a href="blog.html"${p.guide ? '' : ' class="active"'}>Blog</a>
        <a href="https://github.com/Volland/typedgraph">GitHub</a>
        <button class="theme-toggle" aria-label="Toggle theme">☾</button>
      </nav>
    </div>
  </header>

  <main class="wrap post">
    <div class="meta"><a href="${p.guide ? 'guides.html">Guides' : 'blog.html">Blog'}</a> · ${p.date ?? DATE} · Volodymyr Pavlyshyn</div>
    <h1>${escape(heading)}</h1>
${sub ? `    <p class="standfirst">${marked.parseInline(sub[1])}</p>\n` : ''}
${html}

    <div class="next">Related: <a href="${relHref}">${escape(relTitle)} →</a></div>
  </main>

  <footer>
    <div class="wrap">
      <span>Typed Graph · MIT · by Volodymyr Pavlyshyn. Not affiliated with Obsidian, LadybugDB or lat.md.</span>
      <span><a href="docs.html">Docs</a> · <a href="guides.html">Guides</a> · <a href="blog.html">Blog</a> · <a href="https://github.com/Volland/typedgraph">GitHub</a> · <a href="https://bsky.app/profile/typedgraph.org" rel="me">Bluesky</a> · <a href="https://fosstodon.org/@vpavlyshyn" rel="me">Mastodon</a> · <a href="impressum.html">Impressum</a> · <a href="datenschutz.html">Datenschutz</a> · <a href="agb.html">AGB</a></span>
    </div>
  </footer>
  <script src="assets/site.js"></script>
</body>
</html>
`,
  );
}
