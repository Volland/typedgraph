// Usage: node scripts/move-action-tag.mjs [version]   (npm run action:release)
// Moves the action's major tag (v1) to the release tag, once @typedgraph/cli at that version is on npm: the action runs
// that version through npx, so moving the tag earlier would break every workflow that uses @v1.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const version = process.argv[2] ?? JSON.parse(readFileSync('package.json', 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: node scripts/move-action-tag.mjs <x.y.z>');
  process.exit(1);
}
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

const pinned = /\n {2}version:\n(?: {4}.*\n)*? {4}default: '([^']*)'/.exec(run('git', ['show', `${version}:action/check/action.yml`]))?.[1];
if (pinned !== version) {
  console.error(`The action at tag ${version} pins the CLI at ${pinned ?? 'nothing'}, not ${version}.`);
  process.exit(1);
}
let published = '';
try {
  published = run('npm', ['view', `@typedgraph/cli@${version}`, 'version']);
} catch {
  // not found
}
if (published !== version) {
  console.error(`@typedgraph/cli@${version} is not on npm yet: publish it first, then run this again.`);
  process.exit(1);
}
// The tag follows the action's inputs and outputs, not the CLI: it becomes v2 only when a workflow must change.
const major = 'v1';
run('git', ['tag', '-f', major, `${version}^{commit}`]);
run('git', ['push', '-f', 'origin', `refs/tags/${major}`]);
console.log(`${major} now points at ${version}.`);
