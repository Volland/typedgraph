import { command, EXIT_ERROR, EXIT_OK, register, TRACEABILITY_GROUP, toJson, jsonFlag } from '../cli.mjs';
import { computeImpact, ImpactInputError, type Impact } from '../impact.mjs';
import { NoLatDir, Project } from '../project.mjs';
import type { Formatter, StyleOptions } from '../colors.mjs';
import { st } from '../cli/styling.mjs';

type Code = { file: string; symbol: string | null; line: number; test: string | null };
const at = (fmt: Formatter<StyleOptions>, c: Code) => `${fmt.location(`${c.file}${c.symbol ? `#${c.symbol}` : ''}:${c.line}`)}${c.test ? ` "${c.test}"` : ''}`;
const where = (fmt: Formatter<StyleOptions>, r: { file: string | null; line: number | null }) => (r.file ? `  ${fmt.muted(`(${r.file}${r.line ? `:${r.line}` : ''})`)}` : '');
const propText = (p: Record<string, unknown>) => (Object.keys(p).length ? ` ${JSON.stringify(p)}` : '');

/** Text rendering of an impact; colors only wrap pieces, so the plain text is the same without them. */
export function impactText(fmt: Formatter<StyleOptions>, r: Impact): string {
  const lines: string[] = [];
  const bare = (u: Impact['units'][number]) => !u.intents.length && !u.constraints.length && !u.contradictions.length;
  // A diff touches many declarations no intent names; they are counted, not listed. Named targets are always shown.
  const shown = r.mode === 'targets' ? r.units : r.units.filter((u) => !bare(u));
  for (const u of shown) {
    lines.push(`${fmt.heading(u.id)}  ${u.status}${u.wholeFile ? ' (whole file)' : ''}`);
    if (bare(u)) lines.push(`  ${fmt.muted('no typed intent')}`);
    for (const i of u.intents) {
      lines.push(`  ${i.edge}  ${i.id}${where(fmt, i)}`);
      for (const s of i.scenarios) {
        if (!s.tests.length) lines.push(`    ${fmt.error('✗')} scenario  ${fmt.error(s.title)}  unverified`);
        for (const t of s.tests) lines.push(`    ${fmt.success('✓')} scenario  ${s.title}  ${at(fmt, t)}`);
      }
      for (const t of i.tests) lines.push(`    verified by  ${at(fmt, t)}`);
      for (const d of i.docs) lines.push(`    doc  ${d.id}`);
    }
    for (const c of u.constraints) lines.push(`  constraint  ${c.id}${propText(c.props)}  via ${c.via}`);
    for (const c of u.contradictions) lines.push(`  ${fmt.warning(`${c.sign < 0 ? '-' : ''}contradicts`)} ${c.direction === 'in' ? 'from' : 'to'} ${c.id}${propText(c.props)}`);
  }
  for (const c of r.changedIntent) {
    lines.push(`${fmt.heading(c.id)}  ${c.removed ? 'removed' : 'changed'} ${c.kind}${where(fmt, c)}`);
    if (!c.implementedBy.length && !c.verifiedBy.length) lines.push(`  ${fmt.muted('no code points at it')}`);
    for (const x of c.implementedBy) lines.push(`  implemented by  ${at(fmt, x)}`);
    for (const x of c.verifiedBy) lines.push(`  verified by  ${at(fmt, x)}`);
  }
  if (r.lost.length) {
    lines.push(fmt.heading('Lost coverage'));
    for (const l of r.lost) {
      const now = l.nowUncovered ? `  ${fmt.error(l.type === 'implements' ? 'now unimplemented' : 'now unverified')}` : '';
      lines.push(`  ${l.type}  ${fmt.location(`${l.file}${l.symbol ? `#${l.symbol}` : ''}:${l.line}`)} → ${l.target}${now}`);
    }
  }
  if (r.tests.length) lines.push(fmt.heading('Tests to run'), ...r.tests.map((t) => `  ${t}`));
  const hidden = r.units.length - shown.length;
  if (hidden) lines.push(fmt.muted(`${hidden} changed declaration${hidden === 1 ? '' : 's'} and file${hidden === 1 ? '' : 's'} with no typed intent (--json lists them)`));
  if (!lines.length) lines.push(r.mode === 'targets' ? 'No typed intent in the targets.' : 'No changes with typed intent.');
  return `${lines.join('\n')}\n`;
}

// @tg: implements:: [[openspec:tg-impact#Impact command]] {reviewed: "fp:209dea5d07da"}
// @tg: implements:: [[openspec:tg-impact#Stable JSON output]] {reviewed: "fp:209dea5d07da"}
export const impact = command({
  name: 'impact',
  group: TRACEABILITY_GROUP,
  summary: 'Show the requirements, decisions, constraints, tests and docs that code or a diff touches, and the coverage a diff removes',
  description: st`Needs a target, ${st.flag('--since')} or ${st.flag('--staged')}. Only typed edges count: ${st.code('@tg')} comments such as ${st.edge('implements')} and ${st.edge('verifies')}, and the edges in docs. Plain links and callers of the code do not, so an empty answer does not mean that nothing depends on it.`,
  seeAlso: [{ type: 'command', target: ['context'] }, { type: 'command', target: ['review'] }],
  args: [{ name: 'target', kind: 'string', variadic: true, complete: ['file', 'section'], description: st`a file, a folder, ${st.value('path#symbol')}, a docs section or a spec requirement; paths from the project root or the current folder (a docs or spec file means its sections or requirements); added to the diff with ${st.flag('--since')} or ${st.flag('--staged')}` }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'ref', description: st`diff the merge base of ${st.placeholder('<ref>')} and HEAD against the working tree, untracked files included (${st.value('HEAD')}: only uncommitted changes)` },
    staged: { kind: 'bool', description: st`diff the index against HEAD; ignored with ${st.flag('--since')}` },
    tests: { kind: 'bool', description: st`print only the test files linked by ${st.edge('verifies')} edges, one per line, also with ${st.flag('--json')}; nothing when there are none` },
  },
  exitCodes: {
    [EXIT_OK]: 'impact printed, also when coverage is lost',
    [EXIT_ERROR]: st`usage error, a file or symbol that does not exist, or no git work tree for ${st.flag('--since')} or ${st.flag('--staged')}`,
  },
  run(ctx, args, flags) {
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
    const since = flags.get('since');
    if (!args.length && since === undefined && !flags.get('staged')) {
      ctx.err('tg impact needs a target, --since <ref> or --staged\n');
      return EXIT_ERROR;
    }
    let r: Impact;
    try {
      r = computeImpact(project, { targets: args, cwd: ctx.cwd, since: typeof since === 'string' ? since : undefined, staged: flags.get('staged') === true });
    } catch (e) {
      if (e instanceof ImpactInputError) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    if (flags.get('tests')) ctx.out(r.tests.map((t) => `${t}\n`).join(''));
    else if (ctx.json) ctx.out(`${toJson(r, ctx.jsonFormat)}\n`);
    else ctx.out(impactText(ctx.fmt, r));
    return EXIT_OK;
  },
});

register(impact);
