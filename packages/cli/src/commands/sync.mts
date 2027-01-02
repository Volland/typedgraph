import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyInverseEdits,
  DEFAULT_INVERSE_HEADING,
  Graph,
  INVERSE_EDGE_CHOICES,
  pathResolver,
  planInverseSync,
  schemasFromGraph,
  type NoteInput,
} from '@typedgraph/core';
import { listNotes, parseYaml, readNote } from '@typedgraph/node-vault';
import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, type Ctx, type ParsedFlags, toJson, jsonFlag } from '../cli.mjs';
import { FRONTMATTER_EDGES_FLAG, reportConfigError, resolveFrontmatterEdges, resolveInverseOptions, resolveSchemaFolder, SCHEMA_FOLDER_FLAG, VAULT_FLAG } from '../config.mjs';
import { targetFolder } from '../root.mjs';
import { st } from '../cli/styling.mjs';

/**
 * Keep both ends of inverse and symmetric edges written in a vault: list what is missing or differs,
 * and with `--write` add the missing ends, fix mismatches and, unless `--deletion-winner` is `keep`, remove ends
 * left over from deleted edges. A dry run by default; exit 1 when a dry run finds something to do.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]] {reviewed: "fp:5491dc397d5c"}
// @lat: [[cli#Inverse edges]]
async function runSync(ctx: Ctx, flags: ParsedFlags<typeof SYNC_FLAGS>): Promise<number> {
  const vault = targetFolder(ctx, flags.get('vault'));
  if (!existsSync(vault) || !statSync(vault).isDirectory()) {
    ctx.err(`${vault} is not a directory\n`);
    return EXIT_ERROR;
  }
  const schema = resolveSchemaFolder(vault, flags.get('schema-folder'));
  if (schema.error) {
    ctx.err(`${schema.error}\n`);
    return EXIT_ERROR;
  }
  reportConfigError(vault, ctx.err);
  const { placement, heading, propertyWinner, deletionWinner } = resolveInverseOptions(vault, {
    placement: flags.get('placement'),
    heading: flags.get('heading'),
    propertyWinner: flags.get('property-winner'),
    deletionWinner: flags.get('deletion-winner'),
  });
  const notes: NoteInput[] = await Promise.all((await listNotes(vault)).map(async (f) => (await readNote(vault, f.path)).note));
  const paths = notes.map((n) => n.path);
  // Frontmatter placement writes links there, so they must be read as edges to count as written.
  const graph = new Graph(pathResolver(() => paths), undefined, { frontmatterEdges: placement === 'frontmatter' || resolveFrontmatterEdges(vault, flags.get('frontmatter-edges')), parseYaml });
  for (const n of notes) graph.upsertNote(n);
  const set = schemasFromGraph(graph, schema.folder);
  const texts = new Map(notes.map((n) => [n.path, n.text]));
  const plan = planInverseSync(graph, set, (p) => texts.get(p) ?? null, {
    placement,
    heading,
    propertyWinner,
    deletionWinner,
    mtime: (p) => {
      try {
        return statSync(join(vault, ...p.split('/'))).mtimeMs;
      } catch {
        return null;
      }
    },
  });
  const write = flags.get('write');
  let stale = 0;
  if (write)
    for (const [path, edits] of plan.edits) {
      const r = applyInverseEdits(texts.get(path)!, edits);
      stale += r.stale;
      writeFileSync(join(vault, ...path.split('/')), r.text);
    }
  const changes = plan.actions.filter((a) => a.kind !== 'skip');
  if (ctx.json) ctx.out(`${toJson({ written: write, files: plan.edits.size, actions: plan.actions }, ctx.jsonFormat)}\n`);
  else {
    const at = (p: string, l: number | null) => (l === null ? p : `${p}:${l + 1}`);
    for (const a of plan.actions) ctx.out(`${a.kind.padEnd(6)} ${at(a.path, a.line)}: ${a.text}  (from ${at(a.cause.path, a.cause.line)})\n`);
    if (!plan.actions.length) ctx.out('Every inverse and symmetric edge is written on both ends.\n');
    else ctx.out(`\n${changes.length} change${changes.length === 1 ? '' : 's'} in ${plan.edits.size} note${plan.edits.size === 1 ? '' : 's'}${write ? ' written' : changes.length ? '; run with --write to apply' : ''}.${stale ? ` ${stale} edit${stale === 1 ? '' : 's'} skipped because the line changed.` : ''}\n`);
  }
  return write || changes.length === 0 ? EXIT_OK : EXIT_FINDINGS;
}

const SYNC_FLAGS = flags({
  json: jsonFlag('pretty'),
  vault: VAULT_FLAG,
  'schema-folder': { ...SCHEMA_FOLDER_FLAG, complete: 'dir', description: st`folder of the schema notes (else ${st.value('schemaFolder')} in the vault's ${st.loc('.tg/config.json')}, else ${st.loc('Types/')})` },
  write: { kind: 'bool', description: st`apply the edits (default: dry run)` },
  // Without a flag the option comes from sync.inverseEdges in .tg/config.json, so none has a default of its own.
  placement: { kind: 'choice', choices: INVERSE_EDGE_CHOICES.placement, description: st`where a missing end is written: under ${st.flag('--heading')}, at the end of the note, or in its frontmatter, which also turns on ${st.flag('--frontmatter-edges')} (else ${st.value('sync.inverseEdges.placement')} in ${st.loc('.tg/config.json')}, else ${st.default('heading')})` },
  heading: { kind: 'string', placeholderRaw: [['cliDefault', DEFAULT_INVERSE_HEADING]], description: st`heading for ${st.flag('--placement heading')}, created when missing (else ${st.value('sync.inverseEdges.heading')}, else ${st.default('Relations')})` },
  'property-winner': { kind: 'choice', choices: INVERSE_EDGE_CHOICES.propertyWinner, description: st`whose properties are kept when they differ: ${st.value('declared')}, the end with the edge type's own name, or ${st.value('last-edited')}, the end in the file changed last (else ${st.value('sync.inverseEdges.propertyWinner')}, else ${st.default('declared')})` },
  'deletion-winner': { kind: 'choice', choices: INVERSE_EDGE_CHOICES.deletionWinner, description: st`an edge written at one end only: ${st.value('keep')} writes the other end; ${st.value('declared')} removes it if it has the inverse name; ${st.value('last-edited')} removes it if the other note changed later (else ${st.value('sync.inverseEdges.deletionWinner')}, else ${st.default('keep')})` },
  'frontmatter-edges': FRONTMATTER_EDGES_FLAG,
});

export const sync = command({
  name: 'sync',
  aliases: ['inverses'],
  group: EDIT_GROUP,
  summary: st`Write the missing end of inverse and symmetric edges in a vault, and fix ends that disagree (dry run unless ${st.flag('--write')})`,
  description: st`An edge type in the schema notes names its reverse with ${st.prop('inverseEdge')}: with ${st.code('worksAt: {inverseEdge: hasEmployee}')}, an edge from Ada to Acme is also written from Acme to Ada. An ${st.prop('inverseEdge')} equal to the type's own name makes the edge symmetric. Only Markdown notes are changed.`,
  seeAlso: [{ type: 'command', target: ['validate'] }, { type: 'topic', target: ['config-file'] }],
  flags: SYNC_FLAGS,
  noProject: true,
  exitCodes: {
    [EXIT_OK]: st`nothing to change, or ${st.flag('--write')} applied the changes; skipped edges are only listed`,
    [EXIT_FINDINGS]: st`a dry run found changes; run with ${st.flag('--write')} to apply them`,
    [EXIT_ERROR]: 'usage error or the vault is not a directory',
  },
  run(ctx, _args, flags): Promise<number> | number {
    return runSync(ctx, flags);
  },
});

register(sync);
