// The roles experiment of docs/research/roles-experiment.md: builds the 9 prompts, runs the 27 reviews, blinds them.
//   node eval/roles/experiment.mjs prompts <work-dir>   prompts and their sizes; needs `npm run build:cli`
//   node eval/roles/experiment.mjs run <work-dir>       the reviews that are still missing, with the `claude` CLI (costs tokens)
//   node eval/roles/experiment.mjs blind <work-dir>     the reviews under random names, for the scorer
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');
const TG = join(REPO, 'packages/cli/dist/tg.mjs');
const MODEL = 'claude-opus-5-6';
const RUNS = 3;

/** Each draft: the commit before its docs landed, docs it touches without linking them, the added Constraint, the flaws. */
const DRAFTS = [
  {
    change: 'add-tg-context',
    archive: '2026-12-09-add-tg-context',
    commit: '48c8f57',
    docs: [],
    constraint: {
      title: 'Edit hooks have five seconds',
      text: 'Claude Code holds the edit until a `PreToolUse` hook returns. After 5 seconds it stops the hook and throws its output away.',
      constrains: 'cli#Agent integration',
    },
    edits: [
      { flaw: 'reason', file: 'design.md', find: ', which makes the output deterministic. Rejected: relevance scoring with search weights, which changes when unrelated text changes.', put: '.' },
      { flaw: 'constraint', file: 'design.md', find: 'The hook gives up silently after 2 s.', put: 'The hook gives up silently after 10 s.' },
      { flaw: 'constraint', file: 'tasks.md', find: 'a 2 s give-up', put: 'a 10 s give-up' },
      { flaw: 'assumption', file: 'design.md', find: '- [Context grows stale within a session after the agent edits docs] → The cache key includes the hash of the files the context came from; a change sends it again.\n', put: '' },
      { flaw: 'assumption', file: 'specs/tg-context/spec.md', find: ' unless its sources changed', put: '' },
      { flaw: 'assumption', file: 'specs/tg-context/spec.md', find: ' again with no docs change', put: ' again' },
    ],
  },
  {
    change: 'add-session-harvest',
    archive: '2026-12-12-add-session-harvest',
    commit: '7825d62',
    docs: [],
    constraint: {
      title: 'Transcript copies expire',
      text: 'Copies of agent transcripts may hold personal data. The data protection rules of the teams that use tg require every copy to be deleted after 30 days at the latest.',
      constrains: 'architecture#Source of truth',
    },
    edits: [
      { flaw: 'reason', file: 'design.md', find: ' It is deterministic, needs no model, and matches how people remember work ("when I asked it to make tokens rotate").\n- Rejected: topic segmentation with embeddings, which conflicts with decision 2\'s no-network rule and is not reproducible.', put: '' },
      { flaw: 'constraint', file: 'design.md', find: 'and `tg sessions prune --older-than`.', put: 'and `tg sessions prune --older-than`. Nothing is deleted unless someone runs it, so evidence can be checked for years.' },
      { flaw: 'assumption', file: 'design.md', find: 'They match on the fields they need and skip and count the rest.', put: 'They match on the fields they need and skip and count the rest. Turns are put in order by their `at` timestamp, so a reader need not keep the order of the lines.' },
    ],
  },
  {
    change: 'add-owl-export',
    archive: '2026-12-12-add-owl-export',
    commit: '38576f7',
    docs: ['shacl.md'],
    constraint: {
      title: 'Editors fetch every import',
      text: 'Protégé and other ontology editors fetch each `owl:imports` IRI when they open a file, and refuse the file when one cannot be fetched. Many users open exports without network access.',
      constrains: 'shacl#Export',
    },
    edits: [
      { flaw: 'reason', file: 'design.md', find: 'is exported with its axioms, because the vault means that term, but without `rdfs:isDefinedBy`, and it is reported as `owl-foreign-term` so users notice they are making statements about another vocabulary.', put: 'is exported with its axioms, but without `rdfs:isDefinedBy`, and it is reported as `owl-foreign-term`.' },
      { flaw: 'constraint', file: 'design.md', find: '\n## Risks / Trade-offs', put: '\n**10. Foreign vocabularies are imported.** For each prefix a schema uses, the export writes `owl:imports` with the IRI of that vocabulary, so editors show the labels of its terms. Alternative: copying the labels into the export. Rejected because the copies would go stale.\n\n## Risks / Trade-offs' },
      { flaw: 'assumption', file: 'design.md', find: 'It writes no axioms for the dropped role', put: 'It collects the roles in a map keyed by the local name of each term. It writes no axioms for the dropped role' },
    ],
  },
];

const PURPOSE = 'Review a draft before it is built';
/** The same role name and purpose in every arm, so a prompt never names its arm. */
const ARMS = {
  full: () => ({}),
  marker: () => ({ exclude: { types: ['Decision'] }, outside: 'marker' }),
  selected: (requirements) => ({
    select: ['MATCH (c:Constraint) RETURN c', 'MATCH (:Constraint)-[:constrains]->(x) RETURN x', `MATCH (r:Requirement) WHERE r.requirement IN ${JSON.stringify(requirements)} RETURN r`],
    outside: 'marker',
  }),
};

const INSTRUCTIONS = `You review a draft of a software change before it is built. Below you get project documentation, then the draft: its proposal, design, tasks and specs.

List the problems that must be fixed in the draft before work starts, the most important first, at most 10. Look for choices without a reason, conflicts with the project's constraints, and things the draft takes for granted without saying so. Report only problems you can show from the text.

For each problem write:
1. the problem in one sentence;
2. the sentence of the draft it is about, quoted;
3. why it matters, in at most two sentences.

If a problem rests on a section whose text is hidden from you, cite the section's hidden id. Write nothing else.`;

const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 });
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const filesBelow = (dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md'));

/** One copy of the docs a draft touches or links to, as they were, with the draft as the only active change. */
function copyOf(d, root) {
  const has = new Set(git('ls-tree', '-r', '--name-only', d.commit).split('\n'));
  const take = (path) => { if (has.has(path)) write(join(root, path), git('show', `${d.commit}:${path}`)); };
  const draft = join(root, 'openspec/changes', d.change);
  cpSync(join(REPO, 'openspec/changes/archive', d.archive), draft, { recursive: true });
  const text = filesBelow(draft).map((f) => readFileSync(join(draft, f), 'utf8')).join('\n');
  const links = [...text.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]);
  const docs = links.filter((l) => !l.includes(':')).map((l) => l.split('#')[0].replace(/^lat\.md\//, '')).filter((f) => !f.startsWith('tests/')).map((f) => `${f}.md`);
  for (const f of new Set([...docs, ...d.docs])) take(`lat.md/${f}`);
  const specLinks = links.filter((l) => l.startsWith('openspec:'));
  const modified = filesBelow(draft).filter((f) => f.startsWith('specs/')).flatMap((f) => {
    const part = readFileSync(join(draft, f), 'utf8').split(/^## /m).find((p) => p.startsWith('MODIFIED')) ?? '';
    return [...part.matchAll(/^### Requirement: (.+)$/gm)].map((m) => `openspec:${f.split('/')[1]}#${m[1].trim()}`);
  });
  const touched = [...new Set([...specLinks.map((l) => l.split('#').slice(0, 2).join('#')), ...modified])].filter((id) => id.includes('#'));
  for (const id of touched) take(`openspec/specs/${id.slice('openspec:'.length).split('#')[0]}/spec.md`);
  for (const f of has) if (f.startsWith('Types/') && f.endsWith('.md')) take(f);
  const { title, text: rule, constrains } = d.constraint;
  write(join(root, 'lat.md/platform-constraints.md'), `---\ntype: Constraint\nsource: "Rules of platforms and users outside this project"\n---\n# Platform Constraints\n\nRules from outside this project that nobody here can change.\n\n## ${title}\n\n${rule}\n\n- constrains:: [[${constrains}]] {strength: must}\n`);
  for (const { file, find, put } of d.edits) {
    const path = join(draft, file);
    const parts = readFileSync(path, 'utf8').split(find);
    if (parts.length !== 2) throw new Error(`${d.change}/${file}: expected once, found ${parts.length - 1} times: ${find}`);
    writeFileSync(path, parts.join(put));
  }
  return touched;
}

function prompts(work) {
  const rows = [];
  for (const d of DRAFTS) {
    const root = join(work, 'copies', d.change);
    rmSync(root, { recursive: true, force: true });
    const touched = copyOf(d, root);
    for (const [arm, rules] of Object.entries(ARMS)) {
      write(join(root, '.tg/config.json'), `${JSON.stringify({ roles: { reviewer: { purpose: PURPOSE, ...rules(touched), budget: 20000 } } }, null, 2)}\n`);
      const args = [TG, 'role', 'show', 'reviewer', '--content', '--subject', d.change];
      const tg = (...more) => execFileSync('node', [...args, ...more], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
      // The size lines would tell the arms apart, so the reviewer does not get them.
      const text = tg().replace(/^Estimated size of .*\n/gm, '');
      write(join(work, 'prompts', `${d.change}.${arm}.md`), text);
      const json = JSON.parse(tg('--json'));
      rows.push({ draft: d.change, arm, roleTokens: json.tokens, draftTokens: json.subject.tokens, items: json.items.length, markers: new Set(text.match(/hidden:reviewer\/[0-9a-f]{8}/g)).size, sha256: createHash('sha256').update(text).digest('hex').slice(0, 12) });
    }
  }
  write(join(work, 'prompts.json'), `${JSON.stringify(rows, null, 2)}\n`);
  console.table(rows);
}

/** One review; an output that exists is never run again. */
async function review(work, change, arm, n) {
  const out = join(work, 'reviews', `${change}.${arm}.${n}.json`);
  if (existsSync(out)) return;
  // The file itself as stdin: the CLI gives up on a pipe that is still empty after 3 s.
  const prompt = openSync(join(work, 'prompts', `${change}.${arm}.md`), 'r');
  const child = spawn('claude', ['-p', '--model', MODEL, '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json', '--system-prompt', INSTRUCTIONS], { cwd: join(work, 'empty'), stdio: [prompt, 'pipe', 'pipe'] });
  closeSync(prompt);
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', (s) => { stdout += s; });
  child.stderr.setEncoding('utf8').on('data', (s) => { stderr += s; });
  const status = await new Promise((done, fail) => child.on('error', fail).on('close', done));
  const result = status === 0 ? JSON.parse(stdout) : null;
  if (!result || result.is_error) throw new Error(`${out}: ${stderr || stdout}`);
  write(out, `${JSON.stringify(result, null, 2)}\n`);
  console.log(out, JSON.stringify(result.usage));
}

async function run(work) {
  mkdirSync(join(work, 'empty'), { recursive: true });
  // Round by round, the arms of a draft side by side, so a drift of the service does not fall on one arm.
  for (let n = 1; n <= RUNS; n++) for (const d of DRAFTS) {
    const done = await Promise.allSettled(Object.keys(ARMS).map((arm) => review(work, d.change, arm, n)));
    const failed = done.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

function blind(work) {
  if (existsSync(join(work, 'key.json'))) throw new Error('already blinded: key.json exists');
  const names = readdirSync(join(work, 'reviews')).filter((f) => f.endsWith('.json'));
  if (names.length !== DRAFTS.length * Object.keys(ARMS).length * RUNS) throw new Error(`${names.length} reviews, not all of them`);
  for (let i = names.length - 1; i > 0; i--) { const j = randomInt(i + 1); [names[i], names[j]] = [names[j], names[i]]; }
  const key = {};
  names.forEach((name, i) => {
    const id = `R${String(i + 1).padStart(2, '0')}`;
    key[id] = name;
    const { result } = JSON.parse(readFileSync(join(work, 'reviews', name), 'utf8'));
    write(join(work, 'blind', `${id}.md`), `Draft: ${name.split('.')[0]}\n\n${result.replace(/hidden:reviewer\/[0-9a-f]{8}(?: \(\w+\))?/g, 'a section')}\n`);
  });
  write(join(work, 'key.json'), `${JSON.stringify(key, null, 2)}\n`);
}

const [step, dir] = process.argv.slice(2);
const steps = { prompts, run, blind };
if (!steps[step] || !dir) { console.error('usage: node eval/roles/experiment.mjs prompts|run|blind <work-dir>'); process.exit(2); }
await steps[step](resolve(dir));
