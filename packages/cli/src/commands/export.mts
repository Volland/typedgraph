import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { checkLattice, checkOkf, exportLattice, exportOkf, LOSS_DESCRIPTIONS, noteFormat, OKF_CHANGE_DESCRIPTIONS, type ExportFile, type Finding } from '@typedgraph/core';
import { existingDocsDir, isDocsFolder, targetFolder } from '../root.mjs';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, type Ctx, type ParsedFlags, toJson, SETUP_GROUP, jsonFlag } from '../cli.mjs';
import { formatFinding } from '../colors.mjs';
import { usageText } from '../cli/help.mjs';
import { readOkfNotes } from '../okf.mjs';
import { Project } from '../project.mjs';
import { walkProject } from '../walk.mjs';
import { VAULT_FLAG } from '../config.mjs';
import { st } from '../cli/styling.mjs';

const isEmptyDir = (p: string): boolean => {
  try {
    return readdirSync(p).length === 0;
  } catch {
    return true;
  }
};

/** True for a path that exists and is not a folder, so nothing can be written below it. */
const isFile = (p: string): boolean => existsSync(p) && !statSync(p).isDirectory();

const inside = (child: string, parent: string): boolean => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

function verify(out: string): Finding[] {
  const project = new Project(out);
  return checkLattice({
    index: project.index(),
    annotations: project.annotations().annotations,
    latEntries: project.latEntries(),
    latDirName: project.latDirName,
    readLatFile: (rel) => project.text(`${project.latDirName}/${rel}`),
    checkSourceLink: (f, s) => project.checkSourceLink(f, s),
  });
}


/** Write an OKF v0.2 bundle into `out`, copy embedded attachments, then verify it with the OKF check. */
// @tg: implements:: [[okf#Export]] {since: "2026-10-06", reviewed: "fp:d209de3cba1d"}
// @lat: [[okf#Export]]
// @tg: implements:: [[openspec:okf-compat#OKF change report]] {reviewed: "fp:d209de3cba1d"}
function exportOkfBundle(ctx: Ctx, base: string, out: string, flags: ParsedFlags<typeof EXPORT_FLAGS>): number {
  const { notes, others } = readOkfNotes(base, { asciidoc: true });
  const exported = notes.filter((n) => noteFormat(n.path) !== 'adoc').length;
  if (!exported) {
    ctx.err(`no markdown notes found under ${base}\n`);
    return EXIT_ERROR;
  }
  const { files, attachments, report } = exportOkf(notes, { defaultType: flags.get('default-type'), title: flags.get('title'), attachments: others });
  for (const f of files) {
    const full = join(out, f.path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, f.text);
  }
  for (const a of attachments) {
    mkdirSync(dirname(join(out, a)), { recursive: true });
    cpSync(join(base, a), join(out, a));
  }
  const errors = checkOkf(readOkfNotes(out).notes).filter((f) => f.severity === 'error');
  if (ctx.json) {
    ctx.out(`${toJson({ out, format: 'okf', files: files.length, attachments: attachments.length, report, errors }, ctx.jsonFormat)}\n`);
    return errors.length ? EXIT_FINDINGS : EXIT_OK;
  }
  const lines = [`Exported ${exported} notes to ${relative(ctx.cwd, out) || '.'} as an OKF v0.2 bundle (${files.length} files${attachments.length ? `, ${attachments.length} attachments` : ''}).`, ''];
  lines.push(report.length ? 'Change report:' : 'Change report: nothing was added or changed.');
  for (const e of report) lines.push(`  ${String(e.count).padStart(4)}  ${OKF_CHANGE_DESCRIPTIONS[e.kind]}${e.examples.length ? ` (e.g. ${e.examples.join(', ')})` : ''}`);
  if (errors.length) {
    // The same findings as `tg okf check`, colored the same way.
    const { fmt } = ctx;
    lines.push('', `${fmt.error(`${errors.length} conformance error${errors.length === 1 ? '' : 's'}`)} remain:`);
    for (const f of errors.slice(0, 20)) lines.push(`  - ${formatFinding(fmt, f.file, f.line, f.message, f.messageParts)}`);
    if (errors.length > 20) lines.push(`  ... and ${errors.length - 20} more`);
  } else lines.push('', 'Verified: tg okf check passes on the output.');
  ctx.out(`${lines.join('\n')}\n`);
  return errors.length ? EXIT_FINDINGS : EXIT_OK;
}

const EXPORT_FLAGS = flags({
  json: jsonFlag('pretty'),
  format: { kind: 'choice', choices: ['lat', 'okf'], default: 'lat', description: st`a lat.md folder or an OKF bundle (default: ${st.default('lat')})`, errorMessage: (v) => `unknown format "${v}"; expected lat or okf` },
  vault: VAULT_FLAG,
  folder: { kind: 'string', placeholder: 'sub', description: 'export only this subfolder of the vault' },
  force: { kind: 'bool', description: st`write into an ${st.placeholder('<outDir>')} that is not empty: files of the same name are overwritten, others stay` },
  'default-type': { kind: 'string', placeholder: 'type', description: st`${st.value('okf')}: type for notes that declare none (default: ${st.default('Note')})` },
  title: { kind: 'string', placeholder: 'title', description: st`${st.value('okf')}: heading of the bundle's ${st.loc('index.md')} (default: ${st.default('Knowledge bundle')})` },
});

// @tg: implements:: [[openspec:lat-vault-integration#Export projection]] {reviewed: "fp:2963d844e5a3"}
// @tg: implements:: [[openspec:lat-vault-integration#Safe export target]] {reviewed: "fp:2963d844e5a3"}
export const exportCmd = command({
  name: 'export',
  group: SETUP_GROUP,
  summary: 'Export vault notes as a lat.md folder or an Open Knowledge Format (OKF) bundle, and report what changed',
  description: st`The ${st.value('lat')} format turns typed edges into plain links; the ${st.value('okf')} format keeps them. The output is checked after it is written.`,
  seeAlso: [{ type: 'command', target: ['import'] }, { type: 'command', target: ['okf', 'check'] }, { type: 'topic', target: ['diagnostics'] }],
  args: [{ name: 'outDir', kind: 'string', required: true, complete: 'dir', description: st`folder to write into, outside the exported notes, such as ${st.loc('../export')}; ${st.value('lat')} writes into its ${st.loc('lat.md/')} subfolder` }],
  flags: EXPORT_FLAGS,
  noProject: true,
  exitCodes: {
    [EXIT_OK]: 'exported, and the output passes its check',
    [EXIT_FINDINGS]: 'exported, but the output has findings',
    [EXIT_ERROR]: 'usage error, no notes to export, or an output folder that is not empty or lies inside the notes',
  },
  run(ctx: Ctx, args, flags): number {
    const outArg = args[0];
    if (!outArg) {
      ctx.err(`usage: ${usageText(exportCmd)}\n`);
      return EXIT_ERROR;
    }
    const format = flags.get('format');
    const out = resolve(ctx.cwd, outArg);
    const vault = targetFolder(ctx, flags.get('vault'));
    const relativeFolder = flags.get('folder');
    const base = relativeFolder ? join(vault, relativeFolder) : vault;
    if (!existsSync(base) || !statSync(base).isDirectory()) {
      ctx.err(`${base} is not a directory\n`);
      return EXIT_ERROR;
    }
    if (inside(out, base)) {
      ctx.err(`refusing to export into ${out}: it is inside the notes being exported (${base})\n`);
      return EXIT_ERROR;
    }
    if (isFile(out)) {
      ctx.err(`${out} is a file, not a folder; give a folder to write the export into\n`);
      return EXIT_ERROR;
    }
    if (!isEmptyDir(out) && !flags.get('force')) {
      ctx.err(`refusing to overwrite ${out}: it is not empty (use --force to write into it)\n`);
      return EXIT_ERROR;
    }
    if (format === 'okf') return exportOkfBundle(ctx, base, out, flags);
    const notes = walkProject(base)
      .filter((p) => p.endsWith('.md') || noteFormat(p) === 'adoc')
      .map((p) => ({ path: p, text: readFileSync(join(base, p), 'utf8') }));
    const exported = notes.filter((n) => noteFormat(n.path) !== 'adoc').length;
    if (!exported) {
      ctx.err(`no markdown notes found under ${base}\n`);
      return EXIT_ERROR;
    }
    const { files, report } = exportLattice(notes);
    for (const f of files as ExportFile[]) {
      const full = join(out, f.path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, f.text);
    }
    const findings = verify(out);
    if (ctx.json) {
      ctx.out(`${toJson({ out, files: files.length, report, findings }, ctx.jsonFormat)}\n`);
      return findings.length ? EXIT_FINDINGS : EXIT_OK;
    }
    const lines = [`Exported ${exported} notes to ${relative(ctx.cwd, join(out, 'lat.md')) || 'lat.md'} (${files.length} files).`, ''];
    lines.push(report.length ? 'Loss report (export is a lossy projection; a round trip is not guaranteed):' : 'Loss report: nothing was dropped or changed.');
    for (const e of report) lines.push(`  ${String(e.count).padStart(4)}  ${LOSS_DESCRIPTIONS[e.kind]}${e.examples.length ? ` (e.g. ${e.examples.join(', ')})` : ''}`);
    if (findings.length) {
      lines.push('', `${findings.length} finding${findings.length === 1 ? '' : 's'} remain that tg check and lat check will also report:`);
      for (const f of findings.slice(0, 20)) lines.push(`  - ${f.file}${f.line ? `:${f.line}` : ''}: ${f.message.split('\n')[0]}`);
      if (findings.length > 20) lines.push(`  ... and ${findings.length - 20} more`);
    } else lines.push('', 'Verified: tg check passes on the output.');
    ctx.out(`${lines.join('\n')}\n`);
    return findings.length ? EXIT_FINDINGS : EXIT_OK;
  },
});

// @tg: implements:: [[openspec:lat-vault-integration#Import]] {reviewed: "fp:3b1b1bfc8394"}
export const importCmd = command({
  name: 'import',
  group: SETUP_GROUP,
  summary: st`Adopt an existing ${st.loc('lat.md/')} folder into the current vault or project, by copy or mount`,
  args: [{ name: 'path', kind: 'string', required: true, placeholder: 'path-to-lat.md-or-project', complete: 'dir', description: st`a ${st.loc('lat.md/')} or ${st.loc('tg.md/')} folder, or a project that has one` }],
  flags: {
    mount: { kind: 'bool', description: 'symlink the folder instead of copying it; edits here then change the source' },
    into: { kind: 'string', placeholder: 'dir', complete: 'dir', description: st`destination folder, from the project root, or from the current directory when there is no project (default: ${st.default('lat.md')})` },
  },
  noProject: true,
  seeAlso: [{ type: 'command', target: ['export'] }],
  exitCodes: {
    [EXIT_OK]: 'imported',
    [EXIT_ERROR]: st`usage error, no ${st.loc('lat.md/')} folder at the path, or a destination that overlaps the source or is not empty`,
  },
  run(ctx: Ctx, args, flags) {
    const srcArg = args[0];
    if (!srcArg) {
      ctx.err(`usage: ${usageText(importCmd)}\n`);
      return EXIT_ERROR;
    }
    let src = resolve(ctx.cwd, srcArg);
    // A project directory stands for its docs folder: `lat.md/`, else `tg.md/`.
    const docs = existingDocsDir(src);
    if (docs) src = join(src, docs);
    else if (!isDocsFolder(src)) {
      ctx.err(`${src} is not a docs folder and holds none; give a folder named lat.md/ or tg.md/ that is not a git repository of its own, or a project that has one\n`);
      return EXIT_ERROR;
    }
    // A project that keeps its docs in `tg.md/` must not get a `lat.md/` beside it, which would win over its own docs.
    const dest = join(ctx.root, flags.get('into') ?? existingDocsDir(ctx.root) ?? 'lat.md');
    if (inside(dest, src) || inside(src, dest)) {
      ctx.err('source and destination overlap\n');
      return EXIT_ERROR;
    }
    if (isFile(dest)) {
      ctx.err(`${dest} is a file, not a folder; give another folder with --into\n`);
      return EXIT_ERROR;
    }
    if (existsSync(dest) && !isEmptyDir(dest)) {
      ctx.err(`refusing to import into ${dest}: it already exists and is not empty\n`);
      return EXIT_ERROR;
    }
    mkdirSync(dirname(dest), { recursive: true });
    // The link or copy takes the place of an empty folder, onto which newer Node versions refuse to copy; rmdir refuses one that is not.
    if (existsSync(dest)) rmdirSync(dest);
    if (flags.get('mount')) symlinkSync(src, dest, 'dir');
    else cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
    const docsDir = existingDocsDir(ctx.root);
    const checked = docsDir !== null && inside(dest, join(ctx.root, docsDir));
    const next = checked ? 'Run tg check to validate it here.' : 'It is outside the docs folder, so tg check reads it only when a notes entry in .tg/config.json names it.';
    ctx.out(`${flags.get('mount') ? 'Mounted' : 'Copied'} ${src} -> ${dest}. The source is unchanged. ${next}\n`);
    return EXIT_OK;
  },
});

register(exportCmd, importCmd);
