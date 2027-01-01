import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, TRACEABILITY_GROUP, formatFlag, outputFormat, toJson, jsonFlag } from '../cli.mjs';
import { DriftInputError } from '../drift.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { computeReview, ReviewInputError, type Review } from '../review.mjs';
import { DEFAULT_MAX_BYTES, MIN_MAX_BYTES, reviewMarkdown, reviewText } from '../review-format.mjs';
import { st } from '../cli/styling.mjs';

// @tg: implements:: [[openspec:tg-review#Review command]] {reviewed: "fp:1e8461425e0f"}
// @tg: implements:: [[openspec:tg-review#Review exit codes]] {reviewed: "fp:1e8461425e0f"}
export const review = command({
  name: 'review',
  group: TRACEABILITY_GROUP,
  summary: 'Check a branch before it is merged and report on it: the requirements, decisions and constraints it touches, tests to run, lost coverage, changed doc edges, drift and unapproved decisions',
  description: st`Combines ${st.cmd('tg impact')}, ${st.cmd('tg drift')} and ${st.cmd('tg trace')} for a diff. Three findings block: a contradiction past its deadline anywhere in the project, a requirement the diff leaves without code, and, with ${st.flag('--approvers')}, an unapproved ${st.edge('decided_by')}.`,
  seeAlso: [{ type: 'command', target: ['impact'] }, { type: 'command', target: ['drift'] }, { type: 'command', target: ['trace'] }, { type: 'topic', target: ['diagnostics'] }],
  flags: {
    json: jsonFlag('pretty'),
    since: { kind: 'string', placeholder: 'ref', description: st`review the diff from the merge base of ${st.placeholder('<ref>')} and HEAD to the working tree, uncommitted and untracked files included (required)` },
    approvers: { kind: 'string', placeholder: 'logins', description: st`comma-separated logins that approved the change; a ${st.edge('decided_by')} the diff adds is an error when the person's login, the first ${st.value('@login')} in the leading paragraph of their section, is not listed, and a warning when there is no login` },
    'as-of': { kind: 'string', placeholder: 'date', description: 'the date deadlines are checked against, YYYY-MM-DD (default: today, UTC)' },
    format: formatFlag(['text', 'markdown', 'json'], st`output format (default: ${st.default('text')}, ${st.value('json')} with ${st.flag('--json')})`),
    'max-bytes': { kind: 'string', placeholder: 'n', description: st`${st.flag('--format markdown')}: cut the least important parts to fit this many bytes, at least 1000 (default: ${st.default(String(DEFAULT_MAX_BYTES))})` },
    'repo-url': { kind: 'string', placeholder: 'url', description: st`${st.flag('--format markdown')}: link locations to files at ${st.flag('--head')} in this repository, e.g. ${st.loc('https://github.com/o/r')}` },
    head: { kind: 'string', placeholder: 'sha', description: st`${st.flag('--repo-url')}: the commit the links point at, as a sha (default: the current commit); it does not change what is reviewed` },
    strict: { kind: 'bool', description: st`exit ${st.value('1')} on warnings too` },
  },
  exitCodes: {
    [EXIT_OK]: st`nothing blocks (and, with ${st.flag('--strict')}, no warnings)`,
    [EXIT_FINDINGS]: st`blocking findings, or warnings with ${st.flag('--strict')}`,
    [EXIT_ERROR]: st`usage error, a bad option value, an unknown ${st.placeholder('<ref>')}, no project or no git work tree`,
  },
  async run(ctx, _args, flags) {
    const [format, jsonFormat] = outputFormat(ctx, flags.get('format'), 'text');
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
    if (format === 'json') ctx.out(`${toJson(r, jsonFormat)}\n`);
    else if (format === 'markdown') ctx.out(reviewMarkdown(r, { since, repoUrl, maxBytes }));
    else ctx.out(reviewText(ctx.fmt, r));
    return r.blocking || (flags.get('strict') && r.counts.warning) ? EXIT_FINDINGS : EXIT_OK;
  },
});

register(review);
