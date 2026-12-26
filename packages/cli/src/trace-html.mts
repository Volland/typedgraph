import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { qualifiedGroup, type RequirementTrace, type TraceLink } from '@typedgraph/core';
import { VERSION } from './cli.mjs';
import { toJson } from './cli/json.mjs';

/** The file that marks a folder as written by `tg trace --html`, holding the names of the files it wrote. */
export const TRACE_MARKER = '.tg-trace-html';

export interface TraceSiteOptions {
  title: string;
  /** Repository page the code locations link to, without a trailing slash; null for plain text. */
  repoUrl: string | null;
  /** Commit, tag or branch in those links. */
  ref: string;
}

/** A folder or option the report refuses: exit 2 with the message. */
export class TraceHtmlError extends Error {}

/**
 * Text as HTML. `@` is escaped too: a spec may quote an `@tg:` comment, and a report inside the project would then be
 * scanned as code that carries it.
 */
// @tg: implements:: [[openspec:tg-trace#Safe HTML]]
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"'@]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Path segments for a link, or null for a path that leaves the repository or names a URL. */
function urlPath(path: string): string | null {
  const parts = path.split('/');
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.includes('\\') || parts.some((p) => p === '' || p === '.' || p === '..')) return null;
  return parts.map(encodeURIComponent).join('/');
}

/** `--repo-url` checked: an http(s) address without credentials, query or fragment. */
export function checkRepoUrl(url: string): string {
  let u: URL | null = null;
  try {
    u = new URL(url);
  } catch {
    // reported below
  }
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw new TraceHtmlError(`--repo-url must be an http or https address such as https://github.com/owner/repo, not "${url}"`);
  return u.href.replace(/\/+$/, '');
}

/** `--ref` checked: a commit, tag or branch name that stays one path in a URL. */
export function checkRef(ref: string): string {
  if (!urlPath(ref)) throw new TraceHtmlError(`--ref must be a commit, tag or branch, not "${ref}"`);
  return ref;
}

type Gap = 'unimplemented' | 'unverified' | 'undocumented';

/** What a requirement lacks; a retired one lacks nothing. */
function gapsOf(r: RequirementTrace): Gap[] {
  if (r.requirement.status === 'retired') return [];
  return [...(r.implemented ? [] : ['unimplemented' as const]), ...(r.verified ? [] : ['unverified' as const]), ...(r.documented ? [] : ['undocumented' as const])];
}

/** True for the gaps `tg trace --gaps` lists: a missing doc alone is none. */
const isGap = (r: RequirementTrace): boolean => gapsOf(r).some((g) => g !== 'undocumented');

const STYLE = `:root{color-scheme:light dark;--fg:#1c2024;--dim:#60646c;--bg:#fff;--line:#e0e1e6;--ok:#18794e;--bad:#c62a2f;--wait:#8f5b00;--link:#0b62c4}
@media(prefers-color-scheme:dark){:root{--fg:#edeef0;--dim:#b0b4ba;--bg:#111113;--line:#2e3135;--ok:#3dd68c;--bad:#ff9592;--wait:#ffca16;--link:#70b8ff}}
*{box-sizing:border-box}body{margin:0 auto;max-width:60rem;padding:1.5rem 1rem 4rem;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
a{color:var(--link)}nav{display:flex;gap:1rem;margin-bottom:1.5rem}nav [aria-current]{color:var(--fg);font-weight:600;text-decoration:none}h1{font-size:1.6rem;line-height:1.25;margin:0 0 .5rem}h2{font-size:1.2rem;margin:2rem 0 .5rem}h3{font-size:1rem;margin:0}
.dim{color:var(--dim)}.ok{color:var(--ok)}.bad{color:var(--bad)}.wait{color:var(--wait)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{padding:.4rem .75rem .4rem 0;border-bottom:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums}th:first-child,td:first-child{text-align:left;overflow-wrap:anywhere}thead th{color:var(--dim);font-weight:500;font-size:.875rem}
article{border-top:1px solid var(--line);padding:1rem 0}article p{margin:.35rem 0;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:8rem minmax(0,1fr);gap:.15rem .75rem;margin:.5rem 0 0;font-size:.9rem}dt{color:var(--dim)}dd{margin:0;overflow-wrap:anywhere}code{font:.875em ui-monospace,monospace}
details{margin-top:.5rem;font-size:.9rem}summary{cursor:pointer}details ul{margin:.35rem 0 0;padding-left:1.25rem}
@media(max-width:36rem){dl{grid-template-columns:1fr}dd{margin-bottom:.35rem}}`;

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Names made safe for a file or an anchor, distinct also where a file system ignores case. */
function slugger(): (name: string) => string {
  const used = new Set<string>();
  return (name) => {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'x';
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
    used.add(slug);
    return slug;
  };
}

/**
 * The report as files by name: an index, the gaps, a page per capability and the `--json` data. It is rendered from the
 * objects `tg trace --json` prints, so the pages and the command cannot disagree, and it holds no time or machine name,
 * so the same project and options give the same bytes.
 */
// @tg: implements:: [[cli#Requirement trace#HTML report]] {since: "0.43"}
// @tg: implements:: [[openspec:tg-trace#HTML report]]
// @tg: implements:: [[openspec:tg-trace#Safe HTML]]
export function traceSite(rows: readonly RequirementTrace[], opts: TraceSiteOptions): Map<string, string> {
  const h = escapeHtml;
  const link = (path: string, line: number | null, text: string): string => {
    const at = opts.repoUrl === null ? null : urlPath(path);
    const label = `<code>${h(text)}</code>`;
    return at === null ? label : `<a rel="noreferrer" href="${h(`${opts.repoUrl}/blob/${urlPath(opts.ref)}/${at}${line === null ? '' : `#L${line}`}`)}">${label}</a>`;
  };
  const place = (l: TraceLink): string => `${link(l.file, l.line, `${l.file}${l.symbol ? `#${l.symbol}` : ''}:${l.line}`)}${l.test ? ` ${h(l.test)}` : ''}`;

  const groups = new Map<string, RequirementTrace[]>();
  for (const r of rows) {
    const g = qualifiedGroup(r.requirement);
    groups.set(g, [...(groups.get(g) ?? []), r]);
  }
  const fileSlug = slugger();
  const pages = [...groups].map(([name, reqs]) => ({ name, reqs, file: `capability-${fileSlug(name)}.html` }));
  const anchors = new Map<RequirementTrace, string>();
  for (const p of pages) {
    const slug = slugger();
    for (const r of p.reqs) anchors.set(r, slug(r.requirement.name));
  }

  const page = (title: string, current: string, body: string): string => {
    const nav = [['index.html', 'All'], ['gaps.html', 'Gaps']].map(([file, text]) => `<a href="${file}"${file === current ? ' aria-current="page"' : ''}>${text}</a>`).join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<nav>${nav}</nav>
${body}
</body>
</html>
`;
  };

  const status = (r: RequirementTrace): string => {
    const q = r.requirement;
    const states = [
      q.status === 'pending' ? `<span class="wait">${h(q.change ? `pending in ${q.change}` : 'pending')}</span>` : '',
      q.status === 'retired' ? `<span class="dim">${h(`retired${q.props?.adrStatus ? `: ${q.props.adrStatus}` : ''}`)}</span>` : '',
      q.removedBy.length ? `<span class="wait">${h(`removed by ${q.removedBy.join(', ')}`)}</span>` : '',
      ...gapsOf(r).map((g) => `<span class="bad">${g}</span>`),
    ].filter(Boolean);
    return states.length ? states.join(' · ') : '<span class="ok">implemented, verified, documented</span>';
  };
  const name = (r: RequirementTrace): string => {
    const { name: n, props } = r.requirement;
    return h(`${n}${props?.title && props.title !== n ? ` ${props.title}` : ''}`);
  };
  const requirement = (r: RequirementTrace): string => {
    const row = (term: string, items: string[]) => (items.length ? `<dt>${term}</dt><dd>${items.join('<br>')}</dd>` : '');
    const tested = r.scenarios.filter((s) => s.verifiedBy.length).length;
    const scenarios = r.scenarios.map((s) => `<li>${h(s.scenario.name)}: ${s.verifiedBy.length ? s.verifiedBy.map(place).join(', ') : '<span class="bad">no test</span>'}</li>`);
    return `<article id="${anchors.get(r)!}">
<h3>${name(r)}</h3>
<p>${status(r)}</p>
${r.requirement.text ? `<p>${h(r.requirement.text)}</p>\n` : ''}<dl>${row('Specified in', [link(r.requirement.file, r.requirement.line, `${r.requirement.file}:${r.requirement.line}`)])}${row('Implemented by', r.implementedBy.map(place))}${row('Verified by', r.verifiedBy.map(place))}${row('Explained in', r.documentedIn.map((f) => link(f, null, f)))}</dl>
${scenarios.length ? `<details${tested < scenarios.length ? ' open' : ''}><summary>${tested} of ${plural(scenarios.length, 'scenario')} tested</summary><ul>${scenarios.join('')}</ul></details>\n` : ''}</article>`;
  };
  const count = (list: readonly RequirementTrace[]) => ({ all: list.length, implemented: list.filter((r) => r.implemented).length, verified: list.filter((r) => r.verified).length, documented: list.filter((r) => r.documented).length, gaps: list.filter(isGap).length });
  const summary = (list: readonly RequirementTrace[]): string => {
    const c = count(list);
    return `<p class="dim">${plural(c.all, 'requirement')}: ${c.implemented} implemented, ${c.verified} verified, ${c.documented} documented</p>`;
  };

  const total = count(rows);
  const files = new Map<string, string>();
  const line = (p: (typeof pages)[number]) => {
    const c = count(p.reqs);
    return `<tr><td><a href="${p.file}">${h(p.name)}</a></td><td>${c.all}</td><td>${c.implemented}</td><td>${c.verified}</td><td>${c.documented}</td><td${c.gaps ? ' class="bad"' : ''}>${c.gaps}</td></tr>`;
  };
  const verdict = total.gaps ? `<p class="bad"><a href="gaps.html">${plural(total.gaps, 'requirement')}</a> without code or without a test for every scenario</p>` : total.all ? '<p class="ok">Every requirement has code, and a test for every scenario</p>' : '';
  files.set(
    'index.html',
    page(opts.title, 'index.html', `<h1>${h(opts.title)}</h1>
${verdict}
${summary(rows)}
<div class="scroll"><table>
<thead><tr><th scope="col">Capability</th><th scope="col">Requirements</th><th scope="col">Implemented</th><th scope="col">Verified</th><th scope="col">Documented</th><th scope="col">Gaps</th></tr></thead>
<tbody>
${pages.map(line).join('\n')}
</tbody>
</table></div>`),
  );
  const withGaps = pages.map((p) => ({ ...p, reqs: p.reqs.filter(isGap) })).filter((p) => p.reqs.length);
  files.set(
    'gaps.html',
    page(`Gaps · ${opts.title}`, 'gaps.html', `<h1>Gaps</h1>
<p class="dim">Requirements without code, or with a scenario no test verifies</p>
${withGaps.length ? withGaps.map((p) => `<h2>${h(p.name)}</h2>\n<ul>\n${p.reqs.map((r) => `<li><a href="${p.file}#${anchors.get(r)!}">${name(r)}</a> ${status(r)}</li>`).join('\n')}\n</ul>`).join('\n') : '<p class="ok">None</p>'}`),
  );
  for (const p of pages) files.set(p.file, page(`${p.name} · ${opts.title}`, p.file, `<h1>${h(p.name)}</h1>\n${summary(p.reqs)}\n${p.reqs.map(requirement).join('\n')}`));
  // An escape a JSON reader undoes, for the reason `escapeHtml` gives.
  files.set('trace.json', `${toJson(traceJson(rows), 'pretty').replace(/@/g, '\\u0040')}\n`);
  return files;
}

/** The rows as `tg trace --json` prints them. */
export function traceJson(rows: readonly RequirementTrace[]): unknown[] {
  return rows.map((r) => ({ ...r, requirement: { ...r.requirement, scenarios: undefined } }));
}

/** The files an earlier run wrote, from its marker; null for a folder without one. A name with a path in it is not ours. */
function writtenBefore(dir: string): string[] | null {
  const marker = join(dir, TRACE_MARKER);
  if (!existsSync(marker)) return null;
  try {
    const { files } = JSON.parse(readFileSync(marker, 'utf8')) as { files?: unknown };
    if (Array.isArray(files)) return files.filter((f): f is string => typeof f === 'string' && /^[a-z0-9-]+\.(?:html|json)$/.test(f));
  } catch {
    // reported below
  }
  throw new TraceHtmlError(`${marker} is broken; delete the folder and run again`);
}

/**
 * Write the report into a missing or empty folder, or one an earlier run wrote. Nothing is written when the folder is
 * refused, and only files an earlier run wrote are replaced or removed.
 */
// @tg: implements:: [[openspec:tg-trace#HTML output folder]]
export function writeTraceSite(dir: string, files: ReadonlyMap<string, string>): void {
  let before: string[] = [];
  // `lstat`, so a link that leads nowhere counts as something in the way.
  if (lstatSync(dir, { throwIfNoEntry: false })) {
    let present: string[];
    try {
      present = readdirSync(dir);
    } catch {
      throw new TraceHtmlError(`${dir} is not a folder that can be read`);
    }
    const own = writtenBefore(dir);
    if (own === null && present.length) throw new TraceHtmlError(`${dir} is not empty and was not written by tg trace; choose an empty folder`);
    before = (own ?? []).filter((f) => present.includes(f));
    const foreign = present.filter((f) => files.has(f) && !before.includes(f));
    if (foreign.length) throw new TraceHtmlError(`${dir} holds ${foreign.join(', ')}, which tg trace did not write; move it away first`);
  }
  mkdirSync(dir, { recursive: true });
  // The marker first, naming old and new files, so a run that is cut off can be repeated.
  const mark = (names: Iterable<string>) => writeFileSync(join(dir, TRACE_MARKER), `${JSON.stringify({ version: VERSION, files: [...new Set(names)].sort() }, null, 2)}\n`);
  mark([...before, ...files.keys()]);
  for (const f of before) unlinkSync(join(dir, f));
  for (const [f, text] of files) writeFileSync(join(dir, f), text, { flag: 'wx' });
  mark(files.keys());
}
