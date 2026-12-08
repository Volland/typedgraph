import { checkLattice, type CheckScope } from '@obsigraph/core';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register } from '../cli.mjs';
import { createFormatter, DEFAULT_STYLE_OPTIONS, type Formatter, type StyleOptions } from '../colors.mjs';
import { checkNotes } from '../notes.mjs';
import { countByExt, NoLatDir, Project } from '../project.mjs';

/** Highlights every `[[wiki link]]` in a message line, so the broken target stands out. */
const links = (fmt: Formatter<StyleOptions>, text: string) => text.replace(/\[\[[^\]\n]*\]\]/g, (l) => fmt.wikiLink(l));

const SCOPES: Record<string, CheckScope> = { md: 'md', 'code-refs': 'code-refs', index: 'index', sections: 'sections' };

// @tg: implements:: [[openspec:tg-annotations#Annotation validation]]
// @tg: implements:: [[openspec:tg-check#Check]]
// @tg: implements:: [[openspec:tg-check#Colored check output]]
export const check = command({
  name: 'check',
  summary: 'Validate links, code references, index files and section structure',
  args: [
    {
      name: 'scope',
      kind: 'choice',
      choices: Object.keys(SCOPES),
      description: 'run one check only: links (md), code references and coverage (code-refs), index files (index) or leading paragraphs (sections); default: all',
    },
  ],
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
      const names = Object.keys(SCOPES);
      ctx.err(`unknown check "${scope}"; expected ${names.slice(0, -1).join(', ')} or ${names.at(-1)}\n`);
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
    // Colors only wrap pieces of the lat-style lines, so the text without them is unchanged (see the parity suite).
    const fmt = createFormatter(DEFAULT_STYLE_OPTIONS, ctx.color);
    const stats = Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([e, n]) => `${n} ${e}`).join(', ');
    const lines = [fmt.summary(`Scanned ${stats} in ${elapsed < 1000 ? `${elapsed}ms` : `${(elapsed / 1000).toFixed(1)}s`}`)];
    for (const f of findings) {
      const [first, ...rest] = f.message.split('\n');
      lines.push('', `- ${fmt.location(`${f.file}${f.line ? `:${f.line}` : ''}`)}: ${links(fmt, first!)}`, ...rest.map((l) => `  ${links(fmt, l)}`));
    }
    // Note warnings tell the author what will not become an edge, so they always print; annotation warnings need --verbose.
    for (const w of notes.warnings) lines.push('', `${fmt.warning('warning')} ${fmt.location(`${w.path ?? ''}${w.line > 0 ? `:${w.line + 1}` : ''}`)}: ${links(fmt, w.message)}`);
    if (ctx.verbose) for (const w of annotations.diagnostics) lines.push('', `${fmt.warning('warning')} ${fmt.location(`${w.path ?? ''}:${w.line}`)}: ${links(fmt, w.message)}`);
    if (findings.length) {
      lines.push('', fmt.error(`${findings.length} error${findings.length === 1 ? '' : 's'} found`));
      ctx.out(`${lines.join('\n')}\n`);
      return EXIT_FINDINGS;
    }
    lines.push(fmt.success('All checks passed'));
    ctx.out(`${lines.join('\n')}\n`);
    return EXIT_OK;
  },
});

register(check);
