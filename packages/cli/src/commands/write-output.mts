import { EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, type Ctx, toJson } from '../cli.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { runWrite, WriteInputError, type RunOptions, type WriteResult } from '../write.mjs';

/** Run a write command: plan, validate, apply with `--write`, and print the diff, bases and findings or JSON. */
export function writeCommand(ctx: Ctx, plan: (project: Project) => Parameters<typeof runWrite>[1], o: RunOptions): number {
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
  let r: WriteResult;
  try {
    r = runWrite(project, plan(project), o);
  } catch (e) {
    if (e instanceof WriteInputError) {
      ctx.err(`${e.message}\n`);
      return EXIT_ERROR;
    }
    throw e;
  }
  if (ctx.json) ctx.out(`${toJson(r, ctx.jsonFormat)}\n`);
  else ctx.out(writeText(ctx, r));
  return r.findings.length ? EXIT_FINDINGS : EXIT_OK;
}

function writeText(ctx: Ctx, r: WriteResult): string {
  const { fmt } = ctx;
  if (r.noop) return `${r.noop}; nothing to write.\n`;
  const lines: string[] = [];
  // The diff is recomputed with colors; the JSON keeps it plain.
  for (const f of r.files) lines.push(fmt.muted(`base ${f.path} ${f.base}`));
  for (const f of r.files) lines.push(f.diff === '' ? '' : colored(ctx, f.diff));
  for (const f of r.findings) lines.push(`- ${fmt.location(`${f.file}${f.line ? `:${f.line}` : ''}`)}: ${fmt.error(f.kind)} ${f.message}`);
  if (r.findings.length) lines.push(fmt.error(`${r.findings.length} finding${r.findings.length === 1 ? '' : 's'}; nothing written.`));
  else if (r.applied) lines.push(fmt.success(`Wrote ${r.files.map((f) => f.path).join(' and ')}.`));
  else lines.push(fmt.instructions(`Dry run: nothing written. Apply with --write --base ${r.files[0]?.base ?? ''}.`));
  return `${lines.filter((l) => l !== '').join('\n')}\n`;
}

/** Color a plain unified diff the way `unifiedDiff` would with a formatter. */
function colored(ctx: Ctx, diff: string): string {
  const { fmt } = ctx;
  return diff
    .split('\n')
    .map((l) => (l.startsWith('+++') || l.startsWith('---') ? fmt.heading(l) : l.startsWith('+') ? fmt.success(l) : l.startsWith('-') ? fmt.error(l) : l.startsWith('@@') ? fmt.location(l) : l))
    .join('\n');
}

