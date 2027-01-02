import { relative, join, sep } from 'node:path';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, TRACEABILITY_GROUP, formatFlag, outputFormat, toJson, jsonFlag } from '../cli.mjs';
import type { Formatter, StyleOptions } from '../colors.mjs';
import { computeDrift, DRIFT_RULES, DriftInputError, findingFingerprint, type Drift } from '../drift.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { sarifLog } from '../sarif.mjs';
import { st } from '../cli/styling.mjs';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Text rendering of a drift run; colors only wrap pieces, so the plain text is the same without them. */
export function driftText(fmt: Formatter<StyleOptions>, r: Drift): string {
  const lines: string[] = [];
  for (const f of r.findings) {
    const level = f.severity === 'error' ? fmt.error('error') : fmt.warning('warning');
    const where = f.file ? `${fmt.location(`${f.file}${f.line ? `:${f.line}` : ''}`)}  ` : '';
    lines.push(`${where}${level} ${f.code}  ${f.message}`);
    if (f.suggestion && (f.code === 'stale-intent' || f.code === 'reviewed-invalid')) lines.push(`  ${fmt.muted('once re-read:')} ${f.suggestion}`);
  }
  if (r.history === 'none') lines.push(fmt.muted('Not a git work tree: stale-intent and stale-doc need history and were skipped.'));
  if (r.skipped) lines.push(fmt.muted(`${plural(r.skipped, 'edge')} skipped: this clone is shallow; fetch full history (fetch-depth: 0) to check them.`));
  const c = r.checked;
  const edges = c.implements + c.docLinks;
  // A skipped edge was not checked, so the count of a shallow clone leaves it out.
  const counted = r.skipped ? `${edges - r.skipped} of ${plural(edges, 'edge')}` : `${plural(c.implements, 'implements edge')}, ${plural(c.docLinks, 'doc link')}`;
  const scope = `${counted} and ${plural(c.contradictions, 'deadline')} checked${r.base ? ` since ${r.base.slice(0, 7)}` : ''}`;
  if (!r.findings.length && r.skipped) lines.push(`No drift found: ${scope}.`);
  else if (!r.findings.length) lines.push(fmt.success(`No drift: ${scope}.`));
  else lines.push(`${plural(r.counts.error, 'error')}, ${plural(r.counts.warning, 'warning')}: ${scope}.`);
  return `${lines.join('\n')}\n`;
}

// @tg: implements:: [[openspec:tg-drift#Drift command]] {reviewed: "fp:ba46dd8d6894"}
export const drift = command({
  name: 'drift',
  group: TRACEABILITY_GROUP,
  summary: 'Find typed relations that may no longer hold: code newer than its intent, symbols newer than their docs, expired contradictions, code on superseded decisions',
  description: st`Only an expired contradiction is an error; everything else is a warning. The comparisons of code with its intent and docs need git history: without it, or with one cut off as in a shallow clone, they are skipped. A ${st.code('stale-intent')} warning prints the annotation that records, once you have re-read both, that they still agree.`,
  seeAlso: [{ type: 'command', target: ['review'] }, { type: 'command', target: ['impact'] }, { type: 'topic', target: ['diagnostics'] }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'ref', description: st`limit warnings to edges whose code or target changed since the merge base of ${st.placeholder('<ref>')} and HEAD; errors are always reported` },
    'as-of': { kind: 'string', placeholder: 'date', description: 'the date deadlines are checked against, YYYY-MM-DD (default: today, UTC)' },
    strict: { kind: 'bool', description: st`exit ${st.value('1')} on warnings too` },
    format: formatFlag(['text', 'json', 'sarif'], st`output format (default: ${st.default('text')}, ${st.value('json')} with ${st.flag('--json')})`),
  },
  exitCodes: {
    [EXIT_OK]: st`no expired contradictions (and, with ${st.flag('--strict')}, no warnings)`,
    [EXIT_FINDINGS]: st`expired contradictions, or warnings with ${st.flag('--strict')}`,
    [EXIT_ERROR]: st`usage error, a bad ${st.flag('--as-of')} date, no project, or no git work tree or an unknown ref for ${st.flag('--since')}`,
  },
  async run(ctx, _args, flags) {
    const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'text');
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
    const str = (k: 'since' | 'as-of') => (typeof flags.get(k) === 'string' ? (flags.get(k) as string) : undefined);
    let r: Drift;
    try {
      r = await computeDrift(project, { since: str('since'), asOf: str('as-of') });
    } catch (e) {
      if (e instanceof DriftInputError) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    if (format === 'json') ctx.out(`${toJson(r, jsonFormat)}\n`);
    else if (format === 'sarif') {
      const uri = (p: string) => relative(ctx.cwd, join(project.root, p)).split(sep).join('/');
      ctx.out(sarifLog(r.findings.map((f) => ({ code: f.code, severity: f.severity, message: f.message, uri: f.file === null ? null : uri(f.file), line: f.line, fingerprint: findingFingerprint(f) })), DRIFT_RULES));
    } else ctx.out(driftText(ctx.fmt, r));
    return r.counts.error || (flags.get('strict') && r.counts.warning) ? EXIT_FINDINGS : EXIT_OK;
  },
});

register(drift);
