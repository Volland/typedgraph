import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFolder } from './project.js';

/** An editor that only notes what it was asked to open: its script for `local:`, and the arguments of each start so far. */
export function makeEditor(): { command: string; starts(): string[][] } {
  const dir = makeFolder('an editor ');
  const [script, log] = [join(dir, 'edit.cjs'), join(dir, 'log')];
  writeFileSync(script, `require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')`);
  return {
    command: `"${process.execPath}" '${script}' --wait`,
    starts: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]) : []),
  };
}
