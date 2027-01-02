import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { buildLatGraph, BuiltinEngine, CypherError, resultToJson } from '@typedgraph/core';
import { parseYaml } from '@typedgraph/node-vault';
import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, jsonFlag, register, toJson } from '../cli.mjs';
import { dashboardOf, parseResult, refreshPatch, apply } from '../dashboard.mjs';
import { isDrawing, newDrawing, readDrawing } from '../drawing.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { sha256 } from '../write.mjs';
import { st } from '../cli/styling.mjs';

/** Bad input: exit 2, nothing written. */
class Refused extends Error {}

/** The file's path, refused unless it is a Markdown file inside the project. */
function target(root: string, cwd: string, file: string): string {
  const path = resolve(cwd, file);
  if (!path.endsWith('.md')) throw new Refused('a drawing is a .md file, such as tg.md/why.excalidraw.md');
  if (!existsSync(dirname(path))) throw new Refused(`no such folder: ${dirname(file)}`);
  // Symlinks must not lead the write out of the project.
  const real = existsSync(path) ? realpathSync(path) : join(realpathSync(dirname(path)), basename(path));
  const inside = relative(realpathSync(root), real);
  if (inside === '..' || inside.startsWith(`..${sep}`) || resolve(inside) === inside) throw new Refused(`${file} is outside the project`);
  return real;
}

// @tg: implements:: [[openspec:tg-dashboard#Dashboard command]] {reviewed: "fp:447e63ceddb8"}
export const dashboard = command({
  name: 'dashboard',
  group: EDIT_GROUP,
  summary: st`Draw what a query returns as an Excalidraw drawing, or refresh one: a dry run first, written with ${st.flag('--write')}`,
  description: 'The nodes become boxes and the relations arrows, in a file that Obsidian opens with its Excalidraw plugin. Given alone, an existing dashboard is refreshed: your layout and additions stay, and what the query no longer returns is dashed.',
  seeAlso: [{ type: 'command', target: ['cypher'] }, { type: 'command', target: ['ontology'] }],
  args: [{ name: 'file', kind: 'string', required: true, complete: 'file', description: st`the drawing, a ${st.loc('.md')} file in an existing folder of the project, such as ${st.loc('tg.md/why.excalidraw.md')}` }],
  flags: {
    json: jsonFlag('pretty'),
    query: { kind: 'string', placeholder: 'cypher', description: st`what to draw: a read-only openCypher query that returns whole nodes and relations (${st.value('RETURN a, r, b')}), at most 50 nodes; needed for a new drawing, which then remembers it. For another query, use a new file` },
    title: { kind: 'string', placeholder: 'text', description: 'the heading of a new drawing (default: the file name)' },
    write: { kind: 'bool', description: 'write the change; without it nothing is written' },
    base: { kind: 'string', placeholder: 'hash', description: st`with ${st.flag('--write')}, refuse when the file changed since the dry run that printed this base` },
  },
  exitCodes: {
    [EXIT_OK]: 'written, previewed, or already up to date',
    [EXIT_FINDINGS]: 'not written: the file changed since the dry run',
    [EXIT_ERROR]: 'usage error, a query that cannot run, draws nothing in a new drawing, draws more than 50 nodes or differs from the one the drawing remembers, or a file that is not a dashboard',
  },
  run(ctx, args, flags) {
    try {
      if (args.length !== 1) throw new Refused('tg dashboard needs one drawing file');
      const project = new Project(ctx.root);
      const path = target(project.root, ctx.cwd, args[0]!);
      const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
      const source = before !== null && isDrawing(before) ? before : newDrawing();
      if (before !== null && before.trim() && source !== before) throw new Refused(`${args[0]} is not a drawing, so it was left alone`);
      const elements = readDrawing(source).scene.elements;
      const state = dashboardOf(elements);
      const given = flags.get('query') as string | undefined;
      if (!state && elements.some((e) => !e.isDeleted)) throw new Refused(`${args[0]} is a drawing but not a dashboard, so it was left alone`);
      if (state && given !== undefined && given !== state.query) throw new Refused(`this dashboard already draws: ${state.query}`);
      const query = state?.query ?? given;
      if (!query) throw new Refused('a new dashboard needs --query');

      const schemas = project.schemas();
      const { graph } = buildLatGraph(project.index(), { code: { mode: 'annotated', files: project.codeSources() }, specs: project.specIndex(), schemas, notes: project.noteInputs(), parseYaml, sessions: null });
      const result = parseResult(resultToJson(new BuiltinEngine(graph, () => ({ timeoutMs: 10_000, schemas })).run(query)));
      const named = flags.get('title') as string | undefined;
      const heading = state && elements.find((e) => e.id === state.id)?.text;
      if (state && named !== undefined && named !== heading) ctx.err(`--title only names a new dashboard; this one keeps the heading ${JSON.stringify(heading)}; unlock and edit it in the drawing to change it\n`);
      const title = named ?? basename(path).replace(/(\.excalidraw)?\.md$/, '');
      const patch = refreshPatch(elements, query, title, result);

      const base = sha256(before);
      const added = patch.elements.filter((e) => !elements.some((old) => old.id === e.id)).length;
      const report = { version: 1, command: 'dashboard', file: relative(realpathSync(project.root), path).split(sep).join('/'), base, added, updated: patch.elements.length - added, applied: false };
      let stale = false;
      if (flags.get('write') === true && patch.elements.length) {
        const wanted = flags.get('base') as string | undefined;
        const now = existsSync(path) ? readFileSync(path, 'utf8') : null;
        stale = sha256(now) !== base || (wanted !== undefined && wanted !== base);
        if (!stale) {
          const temp = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
          try {
            writeFileSync(temp, apply(source, patch), { flag: 'wx' });
            renameSync(temp, path);
          } finally {
            rmSync(temp, { force: true });
          }
          report.applied = true;
        }
      }
      if (ctx.json) ctx.out(`${toJson(report, ctx.jsonFormat)}\n`);
      else if (!patch.elements.length) ctx.out(`${report.file} is up to date.\n`);
      else ctx.out(`${report.file}: ${added} element${added === 1 ? '' : 's'} to add, ${report.updated} to change.\n`);
      if (stale) ctx.err(`${report.file} changed since the dry run; run it again without --write\n`);
      else if (!ctx.json && patch.elements.length) ctx.out(report.applied ? 'Written.\n' : `Dry run: nothing written. Apply with --write --base ${base}\n`);
      return stale ? EXIT_FINDINGS : EXIT_OK;
    } catch (e) {
      // A drawing that cannot be read, a query that cannot run or draws nothing: all are bad input.
      if (e instanceof CypherError || e instanceof NoLatDir || e instanceof Error) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
  },
});

register(dashboard);
