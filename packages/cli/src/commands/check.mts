import { checkLattice, type CheckScope } from '@obsigraph/core';
import { EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, subCommand, type Command } from '../cli.mjs';
import { checkNotes } from '../notes.mjs';
import { countByExt, NoLatDir, Project } from '../project.mjs';

const SCOPES: Record<string, CheckScope> = { md: 'md', 'code-refs': 'code-refs', index: 'index', sections: 'sections' };

// @tg: implements:: [[openspec:tg-annotations#Annotation validation]]
// @tg: implements:: [[openspec:tg-check#Check]]
export const check: Command = {
  name: 'check',
  summary: 'Validate links, code references, index files and section structure',
  usage: 'check [md|code-refs|index|sections]',
  subCommands: {
    md: subCommand(() => check, { name: 'md', summary: 'Check only the links in the docs folder and its AsciiDoc notes', usage: 'check md' }),
    'code-refs': subCommand(() => check, { name: 'code-refs', summary: 'Check only code references and require-code-mention coverage', usage: 'check code-refs' }),
    index: subCommand(() => check, { name: 'index', summary: 'Check only the directory index files', usage: 'check index' }),
    sections: subCommand(() => check, { name: 'sections', summary: 'Check only the leading-paragraph rule of sections', usage: 'check sections' }),
  },
  run(ctx, args) {
    const started = Date.now();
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
    const scope = args[0];
    if (scope && !SCOPES[scope]) {
      ctx.err(`unknown check "${scope}"; expected md, code-refs, index or sections\n`);
      return EXIT_ERROR;
    }
    const scopes = scope ? [SCOPES[scope]!] : undefined;
    const needsCode = !scope || scope === 'code-refs';
    const annotations = needsCode ? project.annotations() : { annotations: [], diagnostics: [] };
    const lattice = checkLattice(
      {
        index: project.index(),
        annotations: annotations.annotations,
        latEntries: project.latEntries(),
        latDirName: project.latDirName,
        readLatFile: (rel) => project.text(`${project.latDirName}/${rel}`),
        checkSourceLink: (f, s) => project.checkSourceLink(f, s),
        specs: project.specIndex(),
      },
      scopes,
    );
    // AsciiDoc notes and `.adoc` files in the docs folder are checked with the links.
    const notes = !scope || scope === 'md' ? checkNotes(project) : { findings: [], warnings: [] };
    const findings = [...lattice, ...notes.findings];
    const files = countByExt([...project.mdFiles(), ...project.noteFiles(), ...(needsCode ? project.sourceFiles() : [])]);
    const elapsed = Date.now() - started;
    const warnings = [...annotations.diagnostics, ...notes.warnings];
    if (ctx.json) {
      ctx.out(`${JSON.stringify({ ok: findings.length === 0, findings, warnings, files, elapsedMs: elapsed }, null, 2)}\n`);
      return findings.length ? EXIT_FINDINGS : EXIT_OK;
    }
    const stats = Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([e, n]) => `${n} ${e}`).join(', ');
    const lines = [`Scanned ${stats} in ${elapsed < 1000 ? `${elapsed}ms` : `${(elapsed / 1000).toFixed(1)}s`}`];
    for (const f of findings) {
      const [first, ...rest] = f.message.split('\n');
      lines.push('', `- ${f.file}${f.line ? `:${f.line}` : ''}: ${first}`, ...rest.map((l) => `  ${l}`));
    }
    // Note warnings tell the author what will not become an edge, so they always print; annotation warnings need --verbose.
    for (const w of notes.warnings) lines.push('', `warning ${w.path ?? ''}${w.line > 0 ? `:${w.line + 1}` : ''}: ${w.message}`);
    if (ctx.verbose) for (const w of annotations.diagnostics) lines.push('', `warning ${w.path ?? ''}:${w.line}: ${w.message}`);
    if (findings.length) {
      lines.push('', `${findings.length} error${findings.length === 1 ? '' : 's'} found`);
      ctx.out(`${lines.join('\n')}\n`);
      return EXIT_FINDINGS;
    }
    lines.push('All checks passed');
    ctx.out(`${lines.join('\n')}\n`);
    return EXIT_OK;
  },
};

register(check);
