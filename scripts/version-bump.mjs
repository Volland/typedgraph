// Usage: node scripts/version-bump.mjs 0.5.0
// Sets the plugin version everywhere Obsidian and npm look for it.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Usage: node scripts/version-bump.mjs <x.y.z>');
  process.exit(1);
}
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const save = (p, v) => writeFileSync(p, `${JSON.stringify(v, null, 2)}\n`);

const manifest = json('packages/plugin/manifest.json');
manifest.version = version;
save('packages/plugin/manifest.json', manifest);
save('manifest.json', manifest);

const versions = json('versions.json');
versions[version] = manifest.minAppVersion;
save('versions.json', versions);

for (const p of ['package.json', 'packages/core/package.json', 'packages/plugin/package.json', 'packages/sidecar/package.json', 'packages/cli/package.json', 'packages/explorer/package.json']) {
  const pkg = json(p);
  pkg.version = version;
  save(p, pkg);
}
// The GitHub Action runs the CLI released with it: its `version` input defaults to this version.
const action = 'action/check/action.yml';
const actionText = readFileSync(action, 'utf8');
const pinned = actionText.replace(/(\n  version:\n(?:    .*\n)*?    default: )'[^']*'/, `$1'${version}'`);
if (pinned === actionText && !actionText.includes(`default: '${version}'`)) throw new Error(`${action}: the version input's default was not found`);
writeFileSync(action, pinned);
// Keep package-lock.json in step, or `npm ci` looks for the old workspace versions on the registry.
execSync('npm install --package-lock-only --ignore-scripts', { stdio: 'inherit' });
console.log(`Version set to ${version}. Commit, then: git tag ${version} && git push origin ${version}`);
