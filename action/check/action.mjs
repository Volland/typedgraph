// The Typed Graph pull request action's main flow, with its tg runner and fetch passed in, so it runs under test.
// run.mjs is the entry point that passes the real ones.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { capBytes, ensureMergeBase, fetchApprovers, github, gitIn, isBranchName, MARKER, pullRequestOf, REVIEW_MAX_BYTES, upsertComment, verdict } from './lib.mjs';

const fence = (text) => `\`\`\`text\n${text.trimEnd()}\n\`\`\``;

/**
 * Run the checks for one pull request and publish the result. `env` holds the inputs (`TG_*`) and the GitHub
 * variables; `tg(cwd, args)` runs the CLI and resolves to `{ code, out, err }`. Returns the outputs it wrote.
 */
// @tg: implements:: [[openspec:tg-action#Checks run]] {reviewed: "fp:72107bc29030"}
// @tg: implements:: [[openspec:tg-action#Forks and missing permissions]] {reviewed: "fp:72107bc29030"}
// @tg: implements:: [[openspec:tg-action#Code scanning upload]] {reviewed: "fp:72107bc29030"}
export async function runAction(env, { tg, fetchImpl = fetch, log = console.log }) {
  const flag = (name, fallback) => {
    const v = (env[name] ?? '').trim().toLowerCase();
    return v === '' ? fallback : v === 'true';
  };
  const notice = (text) => log(`::notice title=Typed Graph::${text.replace(/\r?\n/g, ' ')}`);
  const warn = (text) => log(`::warning title=Typed Graph::${text.replace(/\r?\n/g, ' ')}`);
  const outputs = {};
  const output = (key, value) => {
    outputs[key] = value;
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`);
  };
  const summary = (text) => env.GITHUB_STEP_SUMMARY && appendFileSync(env.GITHUB_STEP_SUMMARY, text);

  const cwd = resolve(env.TG_WORKING_DIRECTORY || '.');
  const out = resolve(env.TG_OUT_DIR || join(env.RUNNER_TEMP || cwd, 'typed-graph'));
  mkdirSync(out, { recursive: true });
  const event = env.GITHUB_EVENT_PATH && existsSync(env.GITHUB_EVENT_PATH) ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
  const pr = pullRequestOf(event);
  const base = (env.TG_BASE || '').trim() || pr?.base || '';
  if (!isBranchName(base)) throw new Error(`no base branch: set the base input or run on pull_request (got ${JSON.stringify(base)})`);
  const strict = flag('TG_STRICT', false);
  const wantComment = flag('TG_COMMENT', true);
  const wantSarif = flag('TG_SARIF', true);
  const repo = env.GITHUB_REPOSITORY ?? '';
  const api = env.TG_TOKEN ? github({ token: env.TG_TOKEN, apiUrl: env.GITHUB_API_URL || undefined, fetchImpl }) : null;

  // 1. History.
  const { ref, fetched } = ensureMergeBase(gitIn(cwd), base, env.TG_FETCH === 'merge-base' ? 'merge-base' : 'full');
  log(`Merge base with ${ref} is reachable (fetched: ${fetched}).`);

  // 2. tg check alone, so that npx installs the CLI once, and the approvers for the review meanwhile.
  const readApprovers = async () => {
    if (!api || !pr || !repo) return null;
    try {
      return await fetchApprovers(api, repo, pr.number);
    } catch (e) {
      warn(`Could not read the pull request reviews, so decided_by is checked without approvers: ${e.message}`);
      return null;
    }
  };
  const [check, approvers] = await Promise.all([tg(cwd, ['check']), readApprovers()]);

  // 3. The other commands only read the checkout, so they run at the same time: tg validate when there is a schema
  // folder, drift as SARIF for code scanning, and the review in JSON and Markdown.
  const config = join(cwd, '.tg/config.json');
  let folder = 'Types';
  try {
    folder = JSON.parse(readFileSync(config, 'utf8')).schemaFolder ?? folder;
  } catch {
    // no config: the default folder
  }
  const reviewArgs = ['review', '--since', ref, ...(approvers ? ['--approvers', approvers.join(',')] : [])];
  const head = env.TG_HEAD_SHA || event.pull_request?.head?.sha || env.GITHUB_SHA || '';
  const repoUrl = repo ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}` : '';
  const [validate, drift, json, md] = await Promise.all([
    existsSync(join(cwd, folder)) ? tg(cwd, ['validate', '--format', 'sarif']) : null,
    tg(cwd, ['drift', '--since', ref, '--format', 'sarif']),
    tg(cwd, [...reviewArgs, '--format', 'json']),
    tg(cwd, [...reviewArgs, '--format', 'markdown', '--max-bytes', String(REVIEW_MAX_BYTES), ...(repoUrl && /^[0-9a-f]{7,64}$/i.test(head) ? ['--repo-url', repoUrl, '--head', head] : [])]),
  ]);

  // 4. The report files.
  if (validate) writeFileSync(join(out, 'validate.sarif'), validate.out);
  else notice(`No schema folder (${folder}/): tg validate skipped.`);
  writeFileSync(join(out, 'drift.sarif'), drift.out);
  writeFileSync(join(out, 'report.json'), json.out);
  let report = null;
  try {
    report = JSON.parse(json.out);
  } catch {
    // the error is in json.err and shows in the comment
  }

  // 5. The comment: the review, then what the other checks found.
  const extra = [];
  if (check.code !== 0) extra.push(`**\`tg check\` found problems**\n\n${fence(capBytes(check.out + check.err, 1500))}`);
  if (validate && validate.code !== 0) {
    let n = '';
    try {
      n = ` (${JSON.parse(validate.out).runs?.[0]?.results?.length ?? 0} findings)`;
    } catch {
      // not SARIF: an error message
    }
    extra.push(`**\`tg validate\` reported errors${n}**; see code scanning or run \`tg validate\` locally.`);
  }
  if (md.code === 2 || !md.out.startsWith(MARKER)) extra.push(`**\`tg review\` failed**\n\n${fence(capBytes(md.err || md.out, 1500))}`);
  const body = `${md.out.startsWith(MARKER) ? md.out.trimEnd() : `${MARKER}\n### Typed Graph review`}${extra.length ? `\n\n${extra.join('\n\n')}` : ''}\n`;
  writeFileSync(join(out, 'review.md'), body);
  summary(body);

  if (!wantComment) notice('Comment disabled (comment: false): the report is in the job summary.');
  else if (!pr || !api) notice('Not a pull request event, or no token: the report is in the job summary.');
  else if (pr.fork) notice('Pull request from a fork: the token cannot comment, so the report is in the job summary.');
  else {
    try {
      const done = await upsertComment(api, repo, pr.number, body);
      log(`Comment: ${done.action}${done.id ? ` (${done.id})` : ''}.`);
    } catch (e) {
      notice(`Could not write the comment (${e.status ?? 'error'}); the report is in the job summary. Grant pull-requests: write to comment.`);
    }
  }

  // 6. Outputs and the verdict; the last step of action.yml fails the job from these.
  const warnings = (report?.counts?.warning ?? 0) + (check.code === 1 ? 1 : 0);
  const v = verdict({ reviewExit: md.code, checkExit: check.code, validateExit: validate?.code ?? 0, warnings, strict });
  output('blocking', String(v.blocking));
  output('fail', String(v.fail));
  output('report', join(out, 'report.json'));
  output('out-dir', out);
  output('sarif', String(wantSarif && !pr?.fork));
  output('validate-sarif', validate ? join(out, 'validate.sarif') : '');
  if (pr?.fork && wantSarif) notice('Pull request from a fork: code scanning upload skipped.');
  log(`blocking=${v.blocking} fail=${v.fail}`);

  return outputs;
}
