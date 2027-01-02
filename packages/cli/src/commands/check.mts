import { checkLattice, noteFormat, pathResolver, type CheckScope } from '@typedgraph/core';
import { evidenceNotes } from '../sessions-cache.mjs';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, register, toJson, VALIDATION_GROUP, jsonFlag } from '../cli.mjs';
import { formatFinding, formatLocation, highlightLinks } from '../colors.mjs';
import { checkNotes } from '../notes.mjs';
import { countByExt, NoLatDir, Project } from '../project.mjs';
import { st } from '../cli/styling.mjs';

const SCOPES: Record<string, CheckScope> = { md: 'md', 'code-refs': 'code-refs', index: 'index', sections: 'sections' };

// @tg: implements:: [[openspec:tg-annotations#Annotation validation]] {reviewed: "fp:a4b652d84fdd"}
// @tg: implements:: [[openspec:tg-check#Check]] {reviewed: "fp:a4b652d84fdd"}
// @tg: implements:: [[openspec:tg-check#Colored check output]] {reviewed: "fp:a4b652d84fdd"}
export const check = command({
  name: 'check',
  group: VALIDATION_GROUP,
  summary: 'Validate links, code references, index files and section structure',
  seeAlso: [{ type: 'topic', target: ['diagnostics'] }],
  args: [
    {
      name: 'scope',
      kind: 'choice',
      choices: Object.keys(SCOPES),
      description: st`run one check only: links (${st.value('md')}), code references and coverage (${st.value('code-refs')}), index files (${st.value('index')}) or leading paragraphs (${st.value('sections')}); default: ${st.default('all')}`,
    },
  ],
  flags: { json: jsonFlag('pretty') },
  exitCodes: {
    [EXIT_OK]: 'no errors found',
    [EXIT_FINDINGS]: 'errors found in links, code refs, indexes or sections',
    [EXIT_ERROR]: 'usage error, unknown check or unreadable docs folder',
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
      const names = Object.keys(SCOPES);
      ctx.err(`unknown check "${scope}"; expected ${names.slice(0, -1).join(', ')} or ${names.at(-1)}\n`);
      return EXIT_ERROR;
    }
    const scopes = scope ? [SCOPES[scope]!] : undefined;
    const needsCode = !scope || scope === 'code-refs';
    const annotations = needsCode ? project.annotations() : { annotations: [], diagnostics: [] };
    const isMdxNote = (path: string) => noteFormat(path) === 'mdx' && project.noteFiles().includes(path);
    const reach = pathResolver(() => project.noteFiles());
    const lattice = checkLattice(
      {
        index: project.index(),
        annotations: annotations.annotations,
        reachesNote: (from, target) => isMdxNote(from) && reach(target, from) !== null,
        latEntries: project.latEntries(),
        latDirName: project.latDirName,
        readLatFile: (rel) => project.text(`${project.latDirName}/${rel}`),
        checkSourceLink: (f, s) => project.checkSourceLink(f, s),
        specs: project.specIndex(),
      },
      scopes,
    );
    // Notes and `.adoc` files in the docs folder are checked with the links.
    const notes = !scope || scope === 'md' ? checkNotes(project) : { findings: [], warnings: [] };
    const findings = [...lattice, ...notes.findings];
    const files = countByExt([...new Set([...project.mdFiles(), ...project.noteFiles(), ...(needsCode ? project.sourceFiles() : [])])]);
    const elapsed = Date.now() - started;
    const evidence = !scope || scope === 'md' ? evidenceNotes(project.root, project.index().files, ctx.env) : [];
    const info = evidence.filter((e) => e.severity === 'info');
    const warnings = [...annotations.diagnostics, ...notes.warnings, ...evidence.filter((e) => e.severity === 'warning').map(({ severity: _s, ...w }) => w)];
    if (ctx.json) {
      ctx.out(`${toJson({ ok: findings.length === 0, findings, warnings, ...(info.length ? { info: info.map(({ severity: _s, ...i }) => i) } : {}), files, elapsedMs: elapsed }, ctx.jsonFormat)}\n`);
      return findings.length ? EXIT_FINDINGS : EXIT_OK;
    }
    // Colors only wrap pieces of the lat-style lines, so the text without them is unchanged (see the parity suite).
    const { fmt } = ctx;
    const stats = Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([e, n]) => `${n} ${e}`).join(', ');
    const lines = [fmt.summary(`Scanned ${stats} in ${elapsed < 1000 ? `${elapsed}ms` : `${(elapsed / 1000).toFixed(1)}s`}`)];
    for (const f of findings) {
      const [first, ...rest] = f.message.split('\n');
      lines.push('', `- ${formatFinding(fmt, f.file, f.line || null, first!)}`, ...rest.map((l) => `  ${highlightLinks(fmt, l)}`));
    }
    // Note warnings tell the author what will not become an edge, so they always print; annotation warnings need --verbose.
    for (const w of notes.warnings) lines.push('', `${fmt.warning('warning')} ${formatFinding(fmt, w.path ?? '', w.line > 0 ? w.line + 1 : null, w.message, w.messageParts)}`);
    for (const e of evidence) lines.push('', `${e.severity === 'info' ? fmt.instructions('info') : fmt.warning('warning')} ${formatFinding(fmt, e.path, e.line || null, e.message)}`);
    if (ctx.verbose) for (const w of annotations.diagnostics) lines.push('', `${fmt.warning('warning')} ${formatFinding(fmt, w.path ?? '', w.line, w.message, w.messageParts)}`);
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
