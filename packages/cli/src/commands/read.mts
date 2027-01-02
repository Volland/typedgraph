import { readFileSync } from 'node:fs';
import { isSessionTarget, isSpecTarget, lookupSymbol, type Annotation, type FindMatch, type LatIndex, type Section } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, type Ctx, toJson, jsonFlag } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { resolveAnnotationTarget } from '../intent.mjs';
import { describeSpec, elementById, findSpecs, pickElement, pickSection, seesElement, specById, specEntries, unknownSpec, type SpecEntry } from '../lookup.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { hiddenLines, type HiddenMatch, type RoleLens } from '../roles.mjs';
import { st } from '../cli/styling.mjs';

/** The project, and how the reader sees it when the output is for a role. */
interface Reader {
  project: Project;
  lens: RoleLens | null;
}

function open(ctx: Ctx): Reader | null {
  try {
    return ctx.role ? ctx.role.current() : { project: new Project(ctx.root), lens: null };
  } catch (e) {
    if (e instanceof NoLatDir) {
      ctx.err(`${e.message}\n`);
      return null;
    }
    throw e;
  }
}

const strip = (q: string): string => q.trim().replace(/^\[\[|\]\]$/g, '');
const loc = (s: Section): string => `${s.filePath}:${s.startLine}-${s.endLine}`;
const quote = (s: string): string => s.split('\n').map((l) => (l ? `  > ${l}` : '  >')).join('\n');
const trunc = (s: string, n = 80): string => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

/** No section matched: one JSON document under --json, else the text message; exit 1 either way. */
function noMatch(ctx: Ctx, query: string, message: string, hidden: HiddenMatch[] = []): number {
  ctx.out(ctx.json ? `${toJson({ query, found: false, message, ...(hidden.length ? { hidden } : {}) }, ctx.jsonFormat)}\n` : `${[message, ...hiddenLines(hidden)].join('\n')}\n`);
  return EXIT_FINDINGS;
}

/** The query names content the role hides: its label and nothing else, exit 1. */
// @tg: implements:: [[openspec:tg-agent-integration#Role results]]
function hiddenMatch(ctx: Ctx, lens: RoleLens, query: string, ids: string[]): number {
  ctx.out(ctx.json ? `${toJson({ query, found: false, hidden: ids.map((id) => lens.hidden(id)) }, ctx.jsonFormat)}\n` : `${ids.map((id) => `${lens.label(id)}\n`).join('')}Hidden from the role "${lens.name}".\n`);
  return EXIT_FINDINGS;
}

const lead = (lens: RoleLens | null, s: Section): string => (lens ? lens.lead(s.id, s.firstParagraph) : s.firstParagraph);

function preview(lens: RoleLens | null, m: FindMatch, label?: string): string {
  const s = m.section;
  const summary = lead(lens, s);
  return [`* Section: [[${s.id}]] (${label ?? m.reason})`, `  Defined in ${loc(s)}`, '', summary ? quote(summary) : '  > (no leading paragraph)', ''].join('\n');
}

const quoteBody = (lines: string[]): string => lines.map((l) => (l ? `> ${l}` : '>')).join('\n');

/** A section's text as the reader may see it; null for the text of an AsciiDoc note, which roles are not shown. */
function sectionText({ project, lens }: Reader, s: Section): string | null {
  return lens ? lens.text(s.id) : (project.text(s.filePath) ?? '').split('\n').slice(s.startLine - 1, s.endLine).join('\n');
}

const sectionBody = (reader: Reader, s: Section): string => quoteBody((sectionText(reader, s) ?? '(the text of AsciiDoc notes is not shown to roles)').split('\n'));

/** Source lines as the reader may see them: a comment can link to hidden content. */
const redacted = (lens: RoleLens | null, lines: string[], file: string): string[] => (lens && lines.length ? lens.redact(lines.join('\n'), file).split('\n') : lines);

function snippetOf(project: Project, file: string, symbol: string | null): { range: string; lines: string[] } | null {
  const text = project.text(file);
  if (text === null) return null;
  if (!symbol) return { range: file, lines: [] };
  const hit = lookupSymbol(file, text, symbol);
  if (hit.status !== 'found') return { range: file, lines: [] };
  const lines = text.split('\n').slice(hit.symbol.startLine - 1, hit.symbol.endLine);
  return { range: `${file}:${hit.symbol.startLine}-${hit.symbol.endLine}`, lines: lines.slice(0, 5) };
}

/** Code lines around an annotation, as lat.md shows them: two before, three after. */
function around({ project, lens }: Reader, file: string, line: number): string[] {
  const lines = (project.text(file) ?? '').split('\n');
  return redacted(lens, lines.slice(Math.max(0, line - 3), line + 3), file).map((l) => `  | ${l}`);
}

/** `[[id]] — first sentence` for a visible section, the label for a hidden one, nothing for a silently hidden one. */
function mention(lens: RoleLens | null, s: Section): string[] {
  if (!lens || lens.sees(s.id)) return [`* [[${s.id}]] — ${trunc(lead(lens, s))}`];
  const label = lens.label(s.id);
  return label === null ? [] : [`* ${label}`];
}

/** The id of the requirement, scenario or element of a spec file a link names, or null. */
const specNodeId = (project: Project, target: string): string | null => specById(project, target)?.id ?? project.specIndex()?.element(target)?.id ?? null;

/** As {@link mention}, for a requirement or scenario, or an element, which is given by its tag. */
function mentionNode({ project, lens }: Reader, id: string): string[] {
  if (lens && !lens.sees(id)) return lens.label(id) === null ? [] : [`* ${lens.label(id)}`];
  const spec = specById(project, id);
  const r = spec ? null : project.index().resolve(id);
  const element = r?.kind === 'element' ? r.element : project.specIndex()?.element(id)?.element;
  return [`* [[${id}]] — ${spec ? trunc(describeSpec(project, lens, spec).summary.replace(/\s+/g, ' ')) : `<${element?.tag}>`}`];
}

/** Whether `tg check` wants this link to lead somewhere: it reads the docs folder only, other notes may link attachments. */
const mustResolve = (project: Project, file: string, target: string): boolean => file.startsWith(`${project.latDirName}/`) && !isSessionTarget(target);

/** Sections other than `except` with a wiki link that `hit` accepts, in reading order; links in an element a role hides do not count. */
function linkingSections({ project, lens }: Reader, hit: (target: string) => boolean, except?: string): Section[] {
  const index = project.index();
  const out = new Set<Section>();
  for (const r of index.refs()) {
    if (r.fromSection === except || !hit(r.target)) continue;
    const from = index.section(r.fromSection);
    if (from && !lens?.isCut(from.filePath, r.line)) out.add(from);
  }
  return [...out];
}

/** Whether a link names a section or an element it directly holds; one to an element a role hides does not count. */
function reaches({ project, lens }: Reader, s: Section): (target: string) => boolean {
  const index = project.index();
  return (target) => {
    if (index.resolveRef(target).resolved.toLowerCase() === s.id.toLowerCase()) return true;
    const e = elementById(project, target);
    return e?.section === s && seesElement(lens, e);
  };
}

/** Annotations with an edge to a node, by its id. */
const annotationsTo = (project: Project, id: string): Annotation[] => project.annotations().annotations.filter((a) => a.edges.some((e) => resolveAnnotationTarget(project, e.target) === id));

/** Sections with a link to a requirement or scenario, by its id. */
const linkingToSpec = (reader: Reader, id: string): Section[] => linkingSections(reader, (target) => isSpecTarget(target) && resolveAnnotationTarget(reader.project, target) === id);

/** The requirement or scenario a spec id names; else the ids a role hides it under, or why there is none. */
// @tg: implements:: [[openspec:tg-agent-integration#Role requirement lookup]]
function pickSpec({ project, lens }: Reader, query: string): { entry: SpecEntry } | { hidden: string[] } | { unknown: string } {
  const entry = specById(project, query);
  if (entry && (!lens || lens.sees(entry.id))) return { entry };
  return entry && lens!.hidden(entry.id) ? { hidden: [entry.id] } : { unknown: unknownSpec(project, lens, query) };
}

/** A requirement with its scenarios, or one scenario, as `tg section` prints it. */
// @tg: implements:: [[openspec:tg-check#Spec ids in locate and section]]
// @tg: implements:: [[openspec:tg-agent-integration#Role requirement lookup]]
function specSection(ctx: Ctx, reader: Reader, e: SpecEntry): number {
  const { project, lens } = reader;
  const textOf = (x: SpecEntry): string => lens?.text(x.id) ?? (project.specIndex()?.source(x.id)?.lines ?? []).map((l) => l.text).join('\n').trim();
  const at = (x: SpecEntry): string => `${x.file}:${x.startLine}-${describeSpec(project, lens, x).endLine}`;
  const scenarios = e.scenario ? [] : specEntries(project).filter((x) => x.scenario && x.requirement === e.requirement);
  const from = linkingToSpec(reader, e.id).flatMap((s) => mention(lens, s));
  const code = annotationsTo(project, e.id);
  if (ctx.json) {
    const json = (x: SpecEntry) => ({ id: x.id, file: x.file, startLine: x.startLine, endLine: describeSpec(project, lens, x).endLine, text: textOf(x) });
    ctx.out(`${toJson({ ...json(e), scenarios: scenarios.flatMap((x): object[] => (!lens || lens.sees(x.id) ? [json(x)] : [lens.hidden(x.id)].filter((h) => h !== null))), referencedBy: from, referencedByCode: code.map((a) => ({ file: a.file, line: a.line, kind: a.kind })) }, ctx.jsonFormat)}\n`);
    return EXIT_OK;
  }
  const block = (x: SpecEntry): string[] => [`[[${x.id}]] (${at(x)})`, '', quoteBody(textOf(x).split('\n')), ''];
  const parts = block(e);
  for (const x of scenarios) {
    if (!lens || lens.sees(x.id)) parts.push(...block(x));
    else if (lens.label(x.id) !== null) parts.push(lens.label(x.id)!, '');
  }
  if (from.length) parts.push('## Referenced by:', '', ...from, '');
  if (code.length) parts.push('## Referenced by code:', '', ...code.flatMap((a) => [`* ${a.file}:${a.line}`, ...around(reader, a.file, a.line)]), '');
  ctx.out(`${parts.join('\n')}\n`);
  return EXIT_OK;
}

/** What the query of `locate`, `section` and `refs` may be. */
const QUERY_DESCRIPTION = st`section id (${st.link('lat.md/auth#Auth#Login')}), short id (${st.link('auth#Login')}), name, or spec id (${st.link('openspec:auth#Login')}, ${st.link('adr:0003')}) or element id (${st.link('decisions#^redis')}); words are joined`;

// @tg: implements:: [[openspec:tg-check#Locate and section]] {reviewed: "fp:978ef85a30d4"}
export const locate = command({
  name: 'locate',
  summary: 'Find sections, requirements and scenarios by id or approximate name',
  description: st`Compares the query with ids and whole names, allowing for typos, and says why each one matched. To find sections by a word in their title or text, use ${st.cmd('tg search')}.`,
  seeAlso: [{ type: 'command', target: ['section'] }, { type: 'command', target: ['search'] }],
  group: 'Search and read',
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, complete: 'section', description: QUERY_DESCRIPTION }],
  flags: { json: jsonFlag('minify') },
  supportsRole: true,
  exitCodes: {
    [EXIT_OK]: 'matches found',
    [EXIT_FINDINGS]: 'nothing matches',
    [EXIT_ERROR]: 'usage error, or no project found',
  },
  run(ctx, args) {
    const reader = open(ctx);
    if (!reader) return EXIT_ERROR;
    const { project, lens } = reader;
    const query = strip(args.join(' '));
    if (!query) {
      ctx.err(`usage: ${usageText(locate)}\n`);
      return EXIT_ERROR;
    }
    const sees = (id: string): boolean => !lens || lens.sees(id);
    const element = pickElement(project, lens, query);
    const found = element ? ('match' in element ? [element.match] : []) : isSpecTarget(query) ? [] : project.index().find(query);
    const matches = lens && !element && found.length ? project.index().find(query, (s) => lens.sees(s.id)) : found;
    const specs = findSpecs(project, query, !matches.some((m) => !m.reason.startsWith('fuzzy')));
    const visibleSpecs = specs.filter((m) => sees(m.entry.id));
    // An id gives the one hidden node it names; a name gives only what the role shows of the matches.
    const named = [...(element && 'hidden' in element ? element.hidden : []), ...found.filter((m) => m.reason === 'exact match').map((m) => m.section.id), ...specs.filter((m) => m.reason === 'exact match').map((m) => m.entry.id)].flatMap((id) => lens?.hidden(id) ?? []);
    const others = [...found.filter((m) => m.reason !== 'exact match').map((m) => m.section.id), ...specs.filter((m) => m.reason !== 'exact match').map((m) => m.entry.id)];
    const hidden = lens ? lens.matches(others.filter((id) => !lens.sees(id))) : [];
    const any = matches.length + visibleSpecs.length > 0;
    if (ctx.json) {
      ctx.out(`${toJson([
        ...matches.map((m) => ({ id: m.section.id, file: m.section.filePath, startLine: m.section.startLine, endLine: m.section.endLine, reason: m.reason, summary: lead(lens, m.section) })),
        ...visibleSpecs.map(({ entry: e, reason }) => ({ id: e.id, file: e.file, startLine: e.startLine, endLine: describeSpec(project, lens, e).endLine, reason, summary: describeSpec(project, lens, e).summary })),
        ...named,
        ...hidden,
      ], ctx.jsonFormat)}\n`);
      return any ? EXIT_OK : EXIT_FINDINGS;
    }
    const about = [...named.map((h) => (h.title === undefined ? `${h.id} (${h.type})` : `${h.type}: ${h.title}`)), ...hiddenLines(hidden)];
    if (!any) {
      const none = isSpecTarget(query) ? unknownSpec(project, lens, query) : `No sections matching "${query}" (no exact or fuzzy matches; to find a word inside names and text, use tg search)`;
      ctx.out(named.length ? `${about.join('\n')}\nHidden from the role "${lens!.name}".\n` : `${[none, ...about].join('\n')}\n`);
      return EXIT_FINDINGS;
    }
    const specLines = visibleSpecs.map(({ entry: e, reason }) => {
      const { endLine, summary } = describeSpec(project, lens, e);
      return [`* ${e.scenario ? 'Scenario' : 'Requirement'}: [[${e.id}]] (${reason})`, `  Defined in ${e.file}:${e.startLine}-${endLine}`, '', summary ? quote(summary) : '  > (no text)', ''].join('\n');
    });
    ctx.out(`## Sections matching "${query}":\n\n${[...matches.map((m) => preview(lens, m)), ...specLines, ...(about.length ? [`${about.join('\n')}\n`] : [])].join('\n')}\n`);
    return EXIT_OK;
  },
});

function refsOfSection(index: LatIndex, s: Section) {
  return index.refs().filter((r) => r.fromSection === s.id);
}

// @tg: implements:: [[openspec:tg-check#Locate and section]] {reviewed: "fp:6615c10f5575"}
export const section = command({
  name: 'section',
  summary: 'Show the text of a section and the references from and to it',
  description: st`The text ends at the next heading, so sub-sections are left out. A name that several sections share, or that only resembles one, gives the best match without a note; ${st.cmd('tg locate')} lists them all.`,
  seeAlso: [{ type: 'command', target: ['locate'] }, { type: 'command', target: ['refs'] }],
  group: 'Search and read',
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, complete: 'section', description: QUERY_DESCRIPTION }],
  flags: { json: jsonFlag('minify') },
  supportsRole: true,
  exitCodes: {
    [EXIT_OK]: 'best match printed',
    [EXIT_FINDINGS]: 'nothing matches',
    [EXIT_ERROR]: 'usage error, or no project found',
  },
  run(ctx, args) {
    const reader = open(ctx);
    if (!reader) return EXIT_ERROR;
    const { project, lens } = reader;
    const query = strip(args.join(' '));
    const index = project.index();
    if (isSpecTarget(query)) {
      const spec = pickSpec(reader, query);
      if ('entry' in spec) return specSection(ctx, reader, spec.entry);
      return 'hidden' in spec ? hiddenMatch(ctx, lens!, query, spec.hidden) : noMatch(ctx, query, spec.unknown);
    }
    const pick = pickSection(project, lens, query);
    if ('hidden' in pick) return hiddenMatch(ctx, lens!, query, pick.hidden);
    if ('none' in pick) return noMatch(ctx, query, `No sections matching "${query}"`, pick.none);
    const s = pick.match.section;
    const out = new Set<string>();
    const outgoing: string[] = [];
    for (const r of refsOfSection(index, s)) {
      if (lens?.isCut(s.filePath, r.line)) continue;
      const res = index.resolve(r.target);
      const id = res.kind === 'section' || res.kind === 'element' ? res.id : isSpecTarget(r.target) ? specNodeId(project, r.target) : null;
      if (out.has(id ?? r.target)) continue;
      out.add(id ?? r.target);
      if (id !== null) {
        outgoing.push(...(res.kind === 'section' ? mention(lens, res.section) : mentionNode(reader, id)));
      } else if (res.kind === 'code' && !project.checkSourceLink(res.file, res.symbol)) {
        const snip = snippetOf(project, res.file, res.symbol);
        outgoing.push(`* [[${r.target}]] (${snip?.range ?? res.file})`, ...redacted(lens, snip?.lines ?? [], res.file).map((l) => `  | ${l}`));
      } else if (mustResolve(project, s.filePath, r.target)) {
        outgoing.push(...redacted(lens, [`* [[${r.target}]] (${res.kind === 'ambiguous' ? 'ambiguous' : 'not found'})`], s.filePath));
      }
    }
    const hit = reaches(reader, s);
    const mdLines = linkingSections(reader, hit, s.id).flatMap((from) => mention(lens, from));
    const codeRefs = project.annotations().annotations.flatMap((a) => a.edges.filter((e) => hit(e.target)).map(() => a));
    const codeLines = codeRefs.flatMap((a) => [`* ${a.file}:${a.line}`, ...around(reader, a.file, a.line)]);
    if (ctx.json) {
      ctx.out(`${toJson({ id: s.id, file: s.filePath, startLine: s.startLine, endLine: s.endLine, ...(pick.element ? { element: { id: pick.element.id, startLine: pick.element.element.line, endLine: pick.element.element.endLine } } : {}), text: sectionText(reader, s)?.trim() ?? null, outgoing, referencedBy: mdLines, referencedByCode: codeRefs.map((a) => ({ file: a.file, line: a.line, kind: a.kind })) }, ctx.jsonFormat)}\n`);
      return EXIT_OK;
    }
    const parts = [`[[${s.id}]] (${loc(s)})`, ...(pick.element ? [pick.match.reason] : []), '', sectionBody(reader, s), ''];
    if (outgoing.length) parts.push('## This section references:', '', ...outgoing, '');
    if (mdLines.length) parts.push('## Referenced by:', '', ...mdLines, '');
    if (codeLines.length) parts.push('## Referenced by code:', '', ...codeLines, '');
    ctx.out(`${parts.join('\n')}\n`);
    return EXIT_OK;
  },
});

// @tg: implements:: [[openspec:tg-check#Refs and expand]] {reviewed: "fp:939f7126b1fa"}
export const refs = command({
  name: 'refs',
  summary: 'Find sections and code that reference a section or requirement',
  description: st`Lists the sections with a wiki link or typed edge to it, and the code with an ${st.code('@lat')} or ${st.code('@tg')} comment for it. References to its sub-sections or scenarios are not included, and links in spec files and other Markdown are not searched. A name takes the best match, also an approximate one.`,
  seeAlso: [{ type: 'command', target: ['section'] }, { type: 'command', target: ['edges'] }],
  group: 'Search and read',
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, complete: 'section', description: QUERY_DESCRIPTION }],
  flags: {
    json: jsonFlag('minify'),
    scope: { kind: 'choice', choices: ['md', 'code', 'md+code'], description: st`where to look: sections (${st.value('md')}), code comments (${st.value('code')}) or both (default: ${st.default('md+code')})` },
  },
  supportsRole: true,
  exitCodes: {
    [EXIT_OK]: 'references listed, or none found',
    [EXIT_FINDINGS]: 'no section or requirement matches',
    [EXIT_ERROR]: 'usage error, unknown scope or no project found',
  },
  run(ctx, args, flags) {
    const reader = open(ctx);
    if (!reader) return EXIT_ERROR;
    const { project, lens } = reader;
    const scope = flags.get('scope') ?? 'md+code';
    if (!['md', 'code', 'md+code'].includes(scope)) {
      ctx.err(`unknown scope "${scope}"; expected md, code or md+code\n`);
      return EXIT_ERROR;
    }
    const query = strip(args.join(' '));
    let id: string;
    let all: Section[] = [];
    let codeFrom: Annotation[] = [];
    if (isSpecTarget(query)) {
      const spec = pickSpec(reader, query);
      if ('hidden' in spec) return hiddenMatch(ctx, lens!, query, spec.hidden);
      if ('unknown' in spec) return noMatch(ctx, query, spec.unknown);
      id = spec.entry.id;
      if (scope !== 'code') all = linkingToSpec(reader, id);
      if (scope !== 'md') codeFrom = annotationsTo(project, id);
    } else {
      const pick = pickSection(project, lens, query);
      if ('hidden' in pick) return hiddenMatch(ctx, lens!, query, pick.hidden);
      if ('none' in pick) return noMatch(ctx, query, `No section matching "${query}"`, pick.none);
      const { element } = pick;
      id = element?.id ?? pick.match.section.id;
      const hit = element ? (target: string): boolean => elementById(project, target)?.id === element.id : reaches(reader, pick.match.section);
      if (scope !== 'code') all = linkingSections(reader, hit);
      if (scope !== 'md') codeFrom = project.annotations().annotations.filter((a) => a.edges.some((e) => hit(e.target)));
    }
    const mdFrom = lens ? all.filter((f) => lens.sees(f.id)) : all;
    const hidden = lens ? all.flatMap((f) => lens.hidden(f.id) ?? []) : [];
    if (ctx.json) {
      ctx.out(`${toJson({ id, sections: mdFrom.map((f) => f.id), ...(hidden.length ? { hidden } : {}), code: codeFrom.map((a) => ({ file: a.file, line: a.line, kind: a.kind, edges: a.edges.map((e) => e.type) })) }, ctx.jsonFormat)}\n`);
      return EXIT_OK;
    }
    const out: string[] = [`\n## References to "${id}":\n`];
    for (const f of mdFrom) out.push(preview(lens, { section: f, reason: 'wiki link' }, 'wiki link'));
    if (hidden.length) out.push(...all.filter((f) => !lens!.sees(f.id)).flatMap((f) => mention(lens, f)), '');
    if (codeFrom.length) out.push('## Code references:\n', ...codeFrom.map((a) => `* ${a.file}:${a.line}`), '');
    if (!mdFrom.length && !hidden.length && !codeFrom.length) out.push('No references found.\n');
    ctx.out(`${out.join('\n')}\n`);
    return EXIT_OK;
  },
});

// @tg: implements:: [[openspec:tg-check#Refs and expand]] {reviewed: "fp:995f7b25a483"}
export const expand = command({
  name: 'expand',
  summary: st`Expand ${st.link('[[refs]]')} in text to section locations`,
  description: st`Prints the text with each ${st.link('[[ref]]')} replaced by its full id, then the file, lines and first line of each target. A ref is a section id, short id or name, or a spec id such as ${st.link('openspec:auth#Login')}; links to source code and to element ids are not resolved. A name takes the best match, also an approximate one. Text without refs is printed unchanged.`,
  seeAlso: [{ type: 'command', target: ['locate'] }, { type: 'command', target: ['section'] }],
  group: 'Search and read',
  args: [{ name: 'text', kind: 'string', variadic: true, description: st`text with ${st.link('[[refs]]')} to expand (words are joined); put ${st.flag('--')} before text that starts with a dash` }],
  flags: {
    json: jsonFlag('minify'),
    stdin: { kind: 'bool', description: 'read the text from standard input instead of the arguments' },
  },
  supportsRole: true,
  exitCodes: {
    [EXIT_OK]: st`every ${st.link('[[ref]]')} resolved`,
    [EXIT_FINDINGS]: st`some ${st.link('[[refs]]')} do not resolve: the first is named and no text is printed (${st.flag('--json')} lists them all, with the text)`,
    [EXIT_ERROR]: 'usage error, or no project found',
  },
  run(ctx, args, flags) {
    const reader = open(ctx);
    if (!reader) return EXIT_ERROR;
    const { project, lens } = reader;
    const text = flags.get('stdin') ? readFileSync(0, 'utf8') : args.join(' ');
    const found: { raw: string; id: string; location: string; summary: string }[] = [];
    const hidden: { raw: string; ids: string[] }[] = [];
    const failed: { raw: string; why: string }[] = [];
    const replaced = text.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (whole, raw: string) => {
      const target = raw.trim();
      const pick = isSpecTarget(target) ? pickSpec(reader, target) : pickSection(project, lens, target);
      if ('none' in pick || 'unknown' in pick) {
        failed.push({ raw, why: 'unknown' in pick ? pick.unknown : `No section found for [[${raw}]] (no exact or fuzzy matches).` });
        return whole;
      }
      if ('hidden' in pick) {
        hidden.push({ raw, ids: pick.hidden });
        return pick.hidden.map((id) => lens!.label(id)).join(', ');
      }
      if ('entry' in pick) {
        const { endLine, summary } = describeSpec(project, lens, pick.entry);
        found.push({ raw, id: pick.entry.id, location: `${pick.entry.file}:${pick.entry.startLine}-${endLine}`, summary });
        return `[[${pick.entry.id}]]`;
      }
      const s = pick.match.section;
      if (pick.element) {
        const { id, element: e } = pick.element;
        found.push({ raw, id, location: `${s.filePath}:${e.line}-${e.endLine}`, summary: `<${e.tag}> in [[${s.id}]]` });
        return `[[${id}]]`;
      }
      found.push({ raw, id: s.id, location: loc(s), summary: lead(lens, s) });
      return `[[${s.id}]]`;
    });
    if (ctx.json) {
      // One document in every case: unresolved refs are listed and still exit 1.
      ctx.out(`${toJson({ text: replaced, refs: found.map(({ raw, ...f }) => ({ ref: raw, ...f })), ...(hidden.length ? { hidden: hidden.flatMap((h) => h.ids.map((id) => ({ ref: h.raw, ...lens!.hidden(id) }))) } : {}), unresolved: failed.map((f) => f.raw) }, ctx.jsonFormat)}\n`);
      return failed.length ? EXIT_FINDINGS : EXIT_OK;
    }
    if (failed.length) {
      ctx.out(`${failed[0]!.why}\nAsk the user to correct the reference.\n`);
      return EXIT_FINDINGS;
    }
    if (!found.length && !hidden.length) {
      ctx.out(text);
      return EXIT_OK;
    }
    const ctxLines = ['<lat-context>'];
    for (const f of found) {
      ctxLines.push(`* \`[[${f.raw}]]\` is referring to:`, `  * [[${f.id}]]`, `    * ${f.location}`, ...(f.summary ? [`    * ${f.summary.split('\n')[0]}`] : []));
    }
    for (const h of hidden) ctxLines.push(`* \`[[${h.raw}]]\` is hidden from the role "${lens!.name}":`, ...h.ids.map((id) => `  * ${lens!.label(id)}`));
    ctxLines.push('</lat-context>');
    ctx.out(`${replaced}\n\n${ctxLines.join('\n')}\n`);
    return EXIT_OK;
  },
});

register(locate, section, refs, expand);
