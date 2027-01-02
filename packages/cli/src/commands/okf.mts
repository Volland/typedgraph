import { existsSync, statSync } from 'node:fs';
import { checkOkf } from '@typedgraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, toJson, VALIDATION_GROUP, type Ctx, jsonFlag } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { formatFinding } from '../colors.mjs';
import { readOkfNotes } from '../okf.mjs';
import { targetFolder } from '../root.mjs';

// @tg: implements:: [[openspec:okf-compat#OKF conformance check]] {reviewed: "fp:5117df8102b3"}
export const okf = command({
  name: 'okf',
  group: VALIDATION_GROUP,
  summary: 'Check a folder against the Open Knowledge Format (OKF) v0.2',
  noProject: true,
  subCommands: {
    check: command({
      name: 'check',
      summary: 'Check a folder against the Open Knowledge Format (OKF) v0.2',
      description: st`Every note needs frontmatter with one ${st.prop('type')}, and ${st.loc('index.md')} and ${st.loc('log.md')} a given structure. Broken links, wikilinks and missing descriptions are warnings, which do not fail the check. ${st.cmd('tg export --format okf')} writes a folder that follows these rules.`,
      seeAlso: [{ type: 'command', target: ['export'] }, { type: 'topic', target: ['diagnostics'] }],
      args: [{ name: 'dir', kind: 'string', complete: 'dir', description: st`folder to check, the root of the bundle, with its subfolders; git-ignored files, node_modules and dot files at its top are left out (default: ${st.flag('--dir')}, else the current directory)` }],
      flags: { json: jsonFlag('pretty') },
      exitCodes: {
        [EXIT_OK]: 'conformant with OKF v0.2; warnings may be listed',
        [EXIT_FINDINGS]: 'conformance errors found',
        [EXIT_ERROR]: 'usage error, the folder is not a directory, or it has no markdown files to check',
      },
      run: checkFolder,
    }),
  },
});

function checkFolder(ctx: Ctx, args: string[]): number {
  const [dirArg] = args;
  const dir = targetFolder(ctx, dirArg);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    ctx.err(`${dir} is not a directory\n`);
    return EXIT_ERROR;
  }
  const { notes } = readOkfNotes(dir);
  if (!notes.length) {
    ctx.err(`no markdown files to check in ${dir}; files that .gitignore excludes and top-level dot folders are not read\n`);
    return EXIT_ERROR;
  }
  const findings = checkOkf(notes);
  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warning');
  if (ctx.json) {
    ctx.out(`${toJson({ ok: errors.length === 0, files: notes.length, errors, warnings }, ctx.jsonFormat)}\n`);
    return errors.length ? EXIT_FINDINGS : EXIT_OK;
  }
  const { fmt } = ctx;
  const lines = [fmt.summary(`Checked ${notes.length} markdown file${notes.length === 1 ? '' : 's'} against OKF v0.2`)];
  for (const f of errors) lines.push(`- ${formatFinding(fmt, f.file, f.line, f.message, f.messageParts)}`);
  const shown = ctx.verbose ? warnings : warnings.slice(0, 20);
  if (warnings.length) lines.push('', `${fmt.warning(`${warnings.length} warning${warnings.length === 1 ? '' : 's'}`)} (consumers must tolerate these):`);
  for (const f of shown) lines.push(`  ${formatFinding(fmt, f.file, f.line, f.message, f.messageParts)}`);
  if (shown.length < warnings.length) lines.push(`  ${fmt.instructions(`... and ${warnings.length - shown.length} more (use --verbose)`)}`);
  lines.push('', errors.length ? fmt.error(`${errors.length} conformance error${errors.length === 1 ? '' : 's'}`) : fmt.success('Conformant with OKF v0.2'));
  ctx.out(`${lines.join('\n')}\n`);
  return errors.length ? EXIT_FINDINGS : EXIT_OK;
}

register(okf);
