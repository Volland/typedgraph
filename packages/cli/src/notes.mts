import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileSelection, Graph, isSessionTarget, isSourceTarget, isSpecTarget, noteFormat, noteFrontmatter, noteMarkdown, parseAsciidoc, parseEdges, pathResolver, type Diagnostic, type Finding, type LinkResolver } from '@typedgraph/core';
import { parseYaml } from '@typedgraph/node-vault';
import type { Project } from './project.mjs';

/** Diagnostic codes of notes that fail `tg check`; every other code is a warning. */
const ERROR_CODES = new Set(['ambiguous-link', 'adoc-include', 'frontmatter-yaml', 'edge-syntax']);

/** Whether a link in a Markdown note reaches a note, a docs section, a spec requirement, or names something tg does not judge. */
function linksSomewhere(project: Project, resolver: LinkResolver, from: string, target: string, subpath: string | null): boolean {
  if (!target || resolver(target, from) || resolver.ambiguous?.(target, from) || isSessionTarget(target)) return true;
  const written = subpath ? `${target}#${subpath}` : target;
  if (isSpecTarget(written)) return ['requirement', 'scenario'].includes(project.specIndex()?.resolve(written)?.kind ?? '') || written.includes('#^');
  // An attachment, such as an embedded image, is not a note.
  if (/\.[a-z0-9]{1,5}$/i.test(target) && !/\.(mdx?|adoc)$/i.test(target)) return true;
  if (written.includes('#^')) return project.index().resolve(written).kind === 'element';
  return project.index().section(project.index().resolveRef(written).resolved) !== undefined;
}

export interface NoteCheck {
  findings: Finding[];
  warnings: Diagnostic[];
}

/**
 * Check the notes matched by the `notes` entries: broken includes and cross references, ambiguous links, source
 * links that name a missing file or symbol, and unreadable property blocks are errors; edge syntax that would
 * render, property conflicts, links from a Markdown note to nothing (a note may be planned), entries that together
 * match no file, and `.adoc` files inside the docs folder are warnings, as are `code` entries that together match no file.
 */
// @tg: implements:: [[openspec:asciidoc-notes#Hosts index AsciiDoc notes]]
// @tg: implements:: [[openspec:asciidoc-notes#lat.md folder stays Markdown-only]]
// @tg: implements:: [[openspec:tg-cli#Markdown notes outside the docs folder]] {confidence: partial}
export function checkNotes(project: Project): NoteCheck {
  const findings: Finding[] = [];
  const warnings: Diagnostic[] = [];
  const { config, error } = project.config();
  if (error) findings.push({ kind: 'link', file: '.tg/config.json', line: 0, message: error });
  for (const file of project.latAdocFiles()) {
    warnings.push({ path: file, line: 0, column: 0, code: 'adoc-in-lat', message: `${project.latDirName}/ holds only Markdown; ${file} is not read as lat.md sections` });
  }

  const paths = project.noteFiles();
  const notes = fileSelection(config.notes);
  const code = fileSelection(config.code);
  const left = (exclude: string[] | undefined) => (exclude ? ' that "exclude" leaves in' : '');
  if (notes.include?.length && !paths.length) warnings.push({ path: '.tg/config.json', line: 0, column: 0, code: 'notes-empty', message: `"notes" matches no Markdown or AsciiDoc file${left(notes.exclude)}: ${notes.include.join(', ')} (an MDX file needs an entry that ends in .mdx)` });
  if (code.include?.length && !project.sourceFiles().length) warnings.push({ path: '.tg/config.json', line: 0, column: 0, code: 'code-empty', message: `"code" matches no code file${left(code.exclude)}: ${code.include.join(', ')}` });
  const resolver = pathResolver(() => paths);
  const graph = new Graph(resolver, undefined, { linkEdges: true, parseYaml });
  for (const path of paths) {
    const text = project.text(path) ?? '';
    const fm = noteFrontmatter(path, text, parseYaml);
    graph.upsertNote({ path, text, frontmatter: fm.frontmatter, ...(fm.error && noteFormat(path) !== 'adoc' ? { frontmatterError: fm.error } : {}) });
  }
  for (const d of graph.diagnostics()) {
    if (ERROR_CODES.has(d.code ?? '')) findings.push({ kind: 'link', file: d.path ?? '', line: d.line + 1, message: d.message });
    else warnings.push(d);
  }

  for (const path of paths) {
    const text = project.text(path) ?? '';
    const adoc = noteFormat(path) === 'adoc';
    // `tg check` follows the links of annotations itself.
    const annotated = noteFormat(path) === 'mdx' ? new Set(project.annotations().annotations.flatMap((a) => (a.file === path ? [a.line] : []))) : null;
    for (const e of (adoc ? parseAsciidoc(text, path, { linkEdges: true }) : parseEdges(noteMarkdown(path, text), path, { linkEdges: true })).edges) {
      const line = e.line + 1;
      if (e.hidden && annotated?.has(line)) continue;
      if (adoc && (e.type === 'includes' || (e.type === 'links_to' && /\.adoc$/i.test(e.target)))) {
        if (!existsSync(join(project.root, e.target))) {
          findings.push({ kind: 'link', file: path, line, target: e.target, message: `${e.type === 'includes' ? 'include' : 'cross reference'} target "${e.target}" not found` });
        }
      } else if (isSourceTarget(e.target) && !(noteFormat(e.target) === 'mdx' && (linksSomewhere(project, resolver, path, e.target, e.subpath) || !existsSync(join(project.root, e.target))))) {
        // A page that is no note is code; one that does not exist may be planned, as a note may.
        const err = project.checkSourceLink(e.target, e.subpath);
        if (err) findings.push({ kind: 'link', file: path, line, target: e.target, message: `broken link [[${e.target}${e.subpath ? `#${e.subpath}` : ''}]] — ${err}` });
      } else if (!adoc && !linksSomewhere(project, resolver, path, e.target, e.subpath)) {
        const written = `${e.target}${e.subpath ? `#${e.subpath}` : ''}`;
        warnings.push({ path, line: e.line, column: 0, code: 'unresolved-link', message: `[[${written}]] matches no note or docs section` });
      }
    }
  }
  return { findings, warnings };
}
