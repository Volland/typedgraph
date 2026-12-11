import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, TRACEABILITY_GROUP, toJson } from '../cli.mjs';
import { DriftInputError } from '../drift.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { computeReview, ReviewInputError, type Review } from '../review.mjs';
import { DEFAULT_MAX_BYTES, MIN_MAX_BYTES, reviewMarkdown, reviewText } from '../review-format.mjs';
import { st } from '../cli/styling.mjs';

// @tg: implements:: [[openspec:tg-review#Review command]] {reviewed: "fp:94b194239223"}
// @tg: implements:: [[openspec:tg-review#Review exit codes]] {reviewed: "fp:94b194239223"}
export const review = command({
  name: 'review',
  group: TRACEABILITY_GROUP,
  summary: 'Summarize a diff for its pull request: intent touched, binding constraints, lost coverage, tests to run, doc edges, drift, trace gaps and unapproved decisions',
  seeAlso: [{ type: 'topic', target: ['diagnostics'] }],
  flags: {
    since: { kind: 'string', placeholder: 'ref', description: st`review the diff from the merge base of ${st.placeholder('<ref>')} and HEAD to the working tree (required)` },
    approvers: { kind: 'string', placeholder: 'logins', description: st`comma-separated logins that approved the change; a ${st.edge('decided_by')} naming anyone else is an error` },
    'as-of': { kind: 'string', placeholder: 'date', description: 'the date deadlines are checked against, YYYY-MM-DD (default: today, UTC)' },
    format: { kind: 'choice', choices: ['text', 'markdown', 'json'], description: st`output format (default: ${st.default('text')}, ${st.value('json')} with ${st.flag('--json')})`, errorMessage: (v) => `unknown format "${v}"; expected text, markdown or json` },
    'max-bytes': { kind: 'string', placeholder: 'n', description: st`largest Markdown output in bytes (default: ${st.default(String(DEFAULT_MAX_BYTES))})` },
    'repo-url': { kind: 'string', placeholder: 'url', description: st`link Markdown locations to files at ${st.flag('--head')} in this repository, e.g. ${st.loc('https://github.com/o/r')}` },
    head: { kind: 'string', placeholder: 'sha', description: st`the commit Markdown links point at (default: ${st.default('HEAD')})` },
    strict: { kind: 'bool', description: st`exit ${st.value('1')} on warnings too` },
  },
  exitCodes: {
    [EXIT_OK]: st`nothing blocks (and, with ${st.flag('--strict')}, no warnings)`,
    [EXIT_FINDINGS]: st`blocking findings, or warnings with ${st.flag('--strict')}`,
    [EXIT_ERROR]: 'usage error, a bad option value, or no git work tree',
  },
  async run(ctx, _args, flags) {
    const since = flags.get('since');
    if (typeof since !== 'string' || !since) {
      ctx.err('tg review needs a base ref: pass --since <ref>, such as --since main\n');
      return EXIT_ERROR;
    }
    const maxText = flags.get('max-bytes');
    const maxBytes = maxText === undefined ? DEFAULT_MAX_BYTES : Number(maxText);
    if (!Number.isInteger(maxBytes) || maxBytes < MIN_MAX_BYTES) {
      ctx.err(`--max-bytes needs a whole number of at least ${MIN_MAX_BYTES}, not "${maxText}"\n`);
      return EXIT_ERROR;
    }
    const repoUrl = flags.get('repo-url');
    if (repoUrl !== undefined && !/^https?:\/\/[^\s"'<>]+$/.test(repoUrl)) {
      ctx.err(`--repo-url needs an http(s) URL, not "${repoUrl}"\n`);
      return EXIT_ERROR;
    }
    const head = flags.get('head');
    if (head !== undefined && !/^[0-9a-f]{4,64}$/i.test(head)) {
      ctx.err(`--head needs a commit sha, not "${head}"\n`);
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
    const approvers = flags.get('approvers');
    let r: Review;
    try {
      r = await computeReview(project, { since, approvers: approvers === undefined ? undefined : approvers.split(','), asOf: flags.get('as-of'), head });
    } catch (e) {
      if (e instanceof ReviewInputError || e instanceof DriftInputError) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    const format = flags.get('format') ?? (ctx.json ? 'json' : 'text');
    if (format === 'json') ctx.out(`${toJson(r, ctx.jsonFormat)}\n`);
    else if (format === 'markdown') ctx.out(reviewMarkdown(r, { since, repoUrl, maxBytes }));
    else ctx.out(reviewText(ctx.fmt, r));
    return r.blocking || (flags.get('strict') && r.counts.warning) ? EXIT_FINDINGS : EXIT_OK;
  },
});

register(review);
