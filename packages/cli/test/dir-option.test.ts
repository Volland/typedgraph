import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/cli.mjs';
import '../src/commands/index.mjs';

/** A folder `work/` to run in, next to the folders of `files`. */
function beside(files: Record<string, string>): { top: string; work: string } {
  const top = mkdtempSync(join(tmpdir(), 'tg-dir-'));
  mkdirSync(join(top, 'work'));
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(join(top, p, '..'), { recursive: true });
    writeFileSync(join(top, p), t);
  }
  return { top, work: join(top, 'work') };
}

async function tg(cwd: string, args: string[], stdin = '') {
  let out = '';
  let err = '';
  const code = await run(args, { cwd, out: (t) => (out += t), err: (t) => (err += t), env: {}, interactive: false, stdin: () => stdin });
  return { code, out, err };
}

const SCHEMA = '---\nedgeTypes:\n  worksAt: {inverseEdge: hasEmployee}\n---\n';

describe('--dir in commands that need no project', () => {
  const vaults = () =>
    beside({
      'a/Types/Edges.md': SCHEMA,
      'a/Ada.md': '---\ntype: Person\n---\n# Ada\n\n- worksAt:: [[Acme]]\n',
      'a/Acme.md': '---\ntype: Company\n---\n# Acme\n',
      'b/Types/Edges.md': SCHEMA,
      'b/Bob.md': '# Bob\n',
    });

  // @tg: verifies:: [[tests/cli-core#Project root discovery#Folder of a command without a project]] {level: integration}
  // @lat: [[tests/cli-core#Project root discovery#Folder of a command without a project]]
  // @tg: verifies:: [[openspec:tg-cli#Project root discovery#Explicit directory without a project]]
  it('reads the folder --dir names in validate, sync, export, ontology export and import, and okf check', async () => {
    const { top, work } = vaults();
    const notes = async (...a: string[]) => (JSON.parse((await tg(work, ['validate', '--json', ...a])).out) as { notes: number }).notes;
    expect(await notes('--dir', '../a')).toBe(3);
    expect((await tg(work, ['sync', '--dir', '../a'])).out).toContain('add    Acme.md: - hasEmployee:: [[Ada]]');
    expect((JSON.parse((await tg(work, ['okf', 'check', '--json', '--dir', '../a'])).out) as { files: number }).files).toBe(3);

    // Paths given as arguments stay relative to the current directory.
    await tg(work, ['export', 'out', '--dir', '../a']);
    expect(existsSync(join(work, 'out/lat.md/Ada.md'))).toBe(true);
    expect((await tg(work, ['ontology', 'export', 'types.ttl', '--dir', '../a'])).code).toBe(0);
    expect(readFileSync(join(work, 'types.ttl'), 'utf8')).toContain('worksAt');
    expect((await tg(work, ['ontology', 'import', 'types.ttl', '--dir', '../c'])).code).toBe(2);
    mkdirSync(join(top, 'c'));
    expect((await tg(work, ['ontology', 'import', 'types.ttl', '--dir', '../c'])).code).toBe(0);
    expect(existsSync(join(top, 'c/Types'))).toBe(true);
    expect(existsSync(join(work, 'Types'))).toBe(false);
  });

  // @tg: verifies:: [[tests/cli-core#Project root discovery#Folder of a command without a project]] {level: integration}
  // @lat: [[tests/cli-core#Project root discovery#Folder of a command without a project]]
  it('lets --vault or the folder argument win over --dir, relative to the current directory', async () => {
    const { top, work } = vaults();
    expect((JSON.parse((await tg(work, ['validate', '--json', '--dir', '../a', '--vault', '../b'])).out) as { notes: number }).notes).toBe(2);
    expect((JSON.parse((await tg(work, ['okf', 'check', '../b', '--json', '--dir', '../a'])).out) as { files: number }).files).toBe(2);
    // Without either the command works on the current directory, never on a project above it.
    mkdirSync(join(top, 'b/.tg'));
    mkdirSync(join(top, 'b/sub'));
    writeFileSync(join(top, 'b/sub/Cy.md'), '# Cy\n');
    expect((JSON.parse((await tg(join(top, 'b/sub'), ['validate', '--json'])).out) as { notes: number }).notes).toBe(1);
  });
});
