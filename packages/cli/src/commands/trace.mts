import { resolve } from 'node:path';
import { qualifiedGroup, specEntries, traceRequirements, type RequirementTrace, type TraceLink } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, TRACEABILITY_GROUP, toJson, jsonFlag } from '../cli.mjs';
import { type Formatter, type StyleOptions } from '../colors.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { st } from '../cli/styling.mjs';
import { checkRef, checkRepoUrl, TraceHtmlError, traceJson, traceSite, writeTraceSite } from '../trace-html.mjs';

/** A code or test location in the location style, the test name after it plain. */
const loc = (fmt: Formatter<StyleOptions>, l: TraceLink): string => `${fmt.location(`${l.file}${l.symbol ? `#${l.symbol}` : ''}:${l.line}`)}${l.test ? ` "${l.test}"` : ''}`;

function gaps(r: RequirementTrace): string[] {
  const out: string[] = [];
  if (!r.implemented) out.push('unimplemented');
  if (!r.verified) out.push('unverified');
  if (r.requirement.status === 'retired') return [];
  if (!r.documented) out.push('undocumented');
  return out;
}

// @tg: implements:: [[cli#Requirement trace]] {since: "2026-10-08", reviewed: "fp:17a67930ffab"}
// @lat: [[cli#Requirement trace]]
// @tg: implements:: [[openspec:tg-trace#Trace command]] {reviewed: "fp:17a67930ffab"}
// @tg: implements:: [[openspec:spec-frameworks#Trace across frameworks]] {reviewed: "fp:17a67930ffab"}
// @tg: implements:: [[openspec:tg-trace#Colored trace output]] {reviewed: "fp:17a67930ffab"}
export const trace = command({
  name: 'trace',
  group: TRACEABILITY_GROUP,
  summary: 'Show which code implements, which tests verify and which lat.md files explain each requirement of the project\'s spec frameworks (OpenSpec, Spec Kit, Kiro, BMAD, GSD, OpenFlow, ADRs)',
  description: st`The links come from ${st.code('@tg')} comments in code and tests, and from ${st.prop('openspec')} and ${st.prop('specs')} in the frontmatter of docs; no test is run. A requirement is implemented when an ${st.edge('implements')} link reaches it or one of its scenarios, and verified when each scenario has a ${st.edge('verifies')} link, or the requirement itself if it has no scenarios. Decision records need no test.`,
  seeAlso: [{ type: 'command', target: ['check'] }, { type: 'command', target: ['edges'] }, { type: 'command', target: ['impact'] }],
  args: [{ name: 'capability', kind: 'string', variadic: true, description: st`capabilities, features or specs to trace, such as ${st.value('auth')} (OpenSpec), ${st.value('speckit:001-auth')}, or ${st.value('adr')} for all decision records (default: ${st.default('all')})` }],
  flags: {
    json: jsonFlag('pretty'),
    gaps: { kind: 'bool', description: 'list only requirements that are unimplemented or unverified' },
    strict: { kind: 'bool', description: st`exit ${st.value('1')} on any unimplemented or unverified requirement among those traced; those of open changes count, retired ones do not` },
    html: { kind: 'string', placeholder: 'dir', complete: 'dir', description: st`write the trace as a static site, with ${st.loc('trace.json')}, into this empty folder or one an earlier run wrote; not with ${st.flag('--json')} or ${st.flag('--gaps')}` },
    'repo-url': { kind: 'string', placeholder: 'url', description: st`${st.flag('--html')}: link code and docs to this repository, such as ${st.value('https://github.com/owner/repo')}` },
    ref: { kind: 'string', placeholder: 'ref', description: st`${st.flag('--html')}: commit, tag or branch in those links (default: ${st.default('HEAD')}, the tip of the repository's default branch); a commit keeps line numbers right` },
    title: { kind: 'string', placeholder: 'text', description: st`${st.flag('--html')}: title of the site (default: ${st.default('Requirement trace')})` },
  },
  exitCodes: {
    [EXIT_OK]: st`traced (without ${st.flag('--strict')}, also when there are gaps)`,
    [EXIT_FINDINGS]: st`unimplemented or unverified requirements, with ${st.flag('--strict')}`,
    [EXIT_ERROR]: st`usage error, no docs folder or spec framework, an unknown capability, or a folder for ${st.flag('--html')} that holds other files`,
  },
  run(ctx, args, flags) {
    const html = flags.get('html');
    const forHtml = (['repo-url', 'ref', 'title'] as const).filter((f) => flags.get(f) !== undefined);
    if (html === undefined && forHtml.length) {
      ctx.err(`--${forHtml[0]} needs --html <dir>\n`);
      return EXIT_ERROR;
    }
    if (flags.get('ref') !== undefined && flags.get('repo-url') === undefined) {
      ctx.err('--ref needs --repo-url <url>: it names the commit in the links to that repository\n');
      return EXIT_ERROR;
    }
    if (html !== undefined && (ctx.json || flags.get('gaps'))) {
      ctx.err(`--html writes the gaps page and trace.json itself; leave out ${ctx.json ? '--json' : '--gaps'}\n`);
      return EXIT_ERROR;
    }
    let project: Project;
    try {
      project = new Project(ctx.root);
    } catch (e) {
      if (e instanceof NoLatDir) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    const specs = project.specIndex();
    if (!specs) {
      ctx.err(`no spec framework in ${ctx.root}: tg reads openspec/, Spec Kit specs/ (with .specify/), .kiro/specs/, BMAD, .planning/REQUIREMENTS.md, OpenFlow docs/current/ and docs/adr/; run tg init to set one up\n`);
      return EXIT_ERROR;
    }
    const unknown = args.filter((c) => !specs.hasCapability(c));
    if (unknown.length) {
      ctx.err(`unknown capabilit${unknown.length === 1 ? 'y' : 'ies'}: ${unknown.join(', ')}\nknown: ${specs.capabilities().join(', ')}\n`);
      return EXIT_ERROR;
    }
    const docs = [...project.index().files].flatMap(([file, p]) => {
      const entries = specEntries(p.frontmatter).map((e) => e.entry);
      return entries.length ? [{ file, openspec: entries }] : [];
    });
    const wanted = new Set(args.flatMap((c) => specs.ofCapability(c).map((r) => r.id)));
    // Retired records (superseded or rejected decisions, out-of-scope requirements) are shown but never a gap.
    const gap = (r: RequirementTrace) => r.requirement.status !== 'retired' && (!r.implemented || !r.verified);
    const all = traceRequirements(specs, project.annotations().annotations, docs).filter((r) => !wanted.size || wanted.has(r.requirement.id));
    const rows = flags.get('gaps') ? all.filter(gap) : all;
    const failing = all.some(gap);
    const exit = flags.get('strict') && failing ? EXIT_FINDINGS : EXIT_OK;

    if (html !== undefined) {
      try {
        const url = flags.get('repo-url');
        const site = traceSite(all, { title: flags.get('title') ?? 'Requirement trace', repoUrl: url === undefined ? null : checkRepoUrl(url), ref: checkRef(flags.get('ref') ?? 'HEAD') });
        const dir = resolve(ctx.cwd, html);
        writeTraceSite(dir, site);
        ctx.out(`Wrote ${site.size} files to ${ctx.fmt.location(dir)}\n`);
      } catch (e) {
        if (!(e instanceof TraceHtmlError)) throw e;
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      return exit;
    }
    if (ctx.json) {
      ctx.out(`${toJson(traceJson(rows), ctx.jsonFormat)}\n`);
      return exit;
    }
    // Colors only wrap pieces of each line, so without them the text is unchanged.
    const { fmt } = ctx;
    // A title takes the color of the mark before it: green when done, red with gaps, gray when retired.
    const pass = (title: string) => `${fmt.success('✓')} ${fmt.success(title)}`;
    const fail = (title: string) => `${fmt.error('✗')} ${fmt.error(title)}`;
    const retired = (title: string) => `${fmt.muted('·')} ${fmt.muted(title)}`;
    const lines: string[] = [];
    let cap = '';
    for (const r of rows) {
      const q = r.requirement;
      if (qualifiedGroup(q) !== cap) {
        cap = qualifiedGroup(q);
        const of = all.filter((x) => qualifiedGroup(x.requirement) === cap);
        lines.push('', `${fmt.heading(cap)}  ${of.length} req · ${of.filter((x) => x.implemented).length} implemented · ${of.filter((x) => x.verified).length} verified · ${of.filter((x) => x.documented).length} documented`);
      }
      const g = gaps(r);
      // Pending and removed requirements are work in flight (yellow); retired ones are settled (gray).
      const status = [
        q.status === 'pending' ? fmt.warning(q.change ? `pending in ${q.change}` : 'pending') : '',
        q.status === 'retired' ? fmt.muted(`retired${q.props?.adrStatus ? `: ${q.props.adrStatus}` : ''}`) : '',
        q.removedBy.length ? fmt.warning(`removed by ${q.removedBy.join(', ')}`) : '',
      ].filter(Boolean).join(', ');
      const mark = r.implemented && r.verified ? pass : q.status === 'retired' ? retired : fail;
      lines.push(`  ${mark(`${q.name}${q.props?.title && q.props.title !== q.name ? ` ${q.props.title}` : ''}`)}${status ? ` (${status})` : ''}${g.length ? `  — ${fmt.error(g.join(', '))}` : ''}`);
      for (const l of r.implementedBy) lines.push(`      implements  ${loc(fmt, l)}`);
      for (const l of r.verifiedBy) lines.push(`      verifies    ${loc(fmt, l)}`);
      for (const s of r.scenarios) {
        if (!s.verifiedBy.length) lines.push(`      ${fmt.error('✗')} scenario  ${fmt.error(s.scenario.name)}`);
        else for (const l of s.verifiedBy) lines.push(`      ${fmt.success('✓')} scenario  ${fmt.success(s.scenario.name)}  ${loc(fmt, l)}`);
      }
      for (const f of r.documentedIn) lines.push(`      doc         ${fmt.location(f)}`);
    }
    const n = all.length;
    lines.push('', fmt.heading(`${n} requirement${n === 1 ? '' : 's'}: ${all.filter((x) => x.implemented).length} implemented, ${all.filter((x) => x.verified).length} verified, ${all.filter((x) => x.documented).length} documented`));
    ctx.out(`${lines.join('\n').replace(/^\n/, '')}\n`);
    return exit;
  },
});

register(trace);
