import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  applyInverseEdits,
  Graph,
  normalizeFolder,
  pathResolver,
  planInverseSync,
  schemasFromGraph,
  type DeletionPolicy,
  type InversePlacement,
  type SourceOfTruth,
  type NoteInput,
} from '@typedgraph/core';
import { listNotes, parseYaml, readNote } from '@typedgraph/node-vault';
import { command, EDIT_GROUP, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, type Ctx, type ParsedFlags, toJson } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { VAULT_FLAG } from '../config.mjs';
import { st } from '../cli/styling.mjs';

/**
 * Keep both ends of inverse and symmetric edges written in a vault: list what is missing or differs,
 * and with `--write` add the missing ends, fix mismatches and, unless `--deletion-winner` is `keep`, remove ends
 * left over from deleted edges. A dry run by default; exit 1 when a dry run finds something to do.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]] {reviewed: "fp:6f7eabe9db3a"}
// @lat: [[cli#Inverse edges]]
async function runSync(ctx: Ctx, flags: ParsedFlags<typeof SYNC_FLAGS>): Promise<number> {
  const placement: InversePlacement | null = flags.get('placement');
  const propertyWinner: SourceOfTruth | null = flags.get('property-winner');
  const deletionWinner: DeletionPolicy | null = flags.get('deletion-winner');
  if (!placement || !propertyWinner || !deletionWinner) return EXIT_ERROR;
  const vault = resolve(ctx.cwd, flags.get('vault') ?? '.');
  if (!existsSync(vault) || !statSync(vault).isDirectory()) {
    ctx.err(`${vault} is not a directory\n`);
    return EXIT_ERROR;
  }
  const notes: NoteInput[] = await Promise.all((await listNotes(vault)).map(async (f) => (await readNote(vault, f.path)).note));
  const paths = notes.map((n) => n.path);
  // Frontmatter placement writes links there, so they must be read as edges to count as written.
  const graph = new Graph(pathResolver(() => paths), undefined, { frontmatterEdges: placement === 'frontmatter' || flags.get('frontmatter-edges'), parseYaml });
  for (const n of notes) graph.upsertNote(n);
  const set = schemasFromGraph(graph, normalizeFolder(flags.get('schema-folder')));
  const texts = new Map(notes.map((n) => [n.path, n.text]));
  const plan = planInverseSync(graph, set, (p) => texts.get(p) ?? null, {
    placement,
    heading: flags.get('heading'),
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
    else ctx.out(`\n${changes.length} change${changes.length === 1 ? '' : 's'} in ${plan.edits.size} note${plan.edits.size === 1 ? '' : 's'}${write ? ' written' : '; run with --write to apply'}.${stale ? ` ${stale} edit${stale === 1 ? '' : 's'} skipped because the line changed.` : ''}\n`);
  }
  return write || changes.length === 0 ? EXIT_OK : EXIT_FINDINGS;
}

const SYNC_FLAGS = flags({
  vault: VAULT_FLAG,
  'schema-folder': { kind: 'string', default: 'Types', complete: 'dir', description: 'folder of the schema notes in the vault' },
  write: { kind: 'bool', description: st`apply the edits (default: dry run)` },
  placement: { kind: 'choice', choices: ['heading', 'end', 'frontmatter'], default: 'heading', description: st`where a missing end is written (default: ${st.default('heading')})` },
  heading: { kind: 'string', default: 'Relations', description: st`heading that collects written ends (default: ${st.default('Relations')})` },
  'property-winner': { kind: 'choice', choices: ['declared', 'last-edited'], default: 'declared', description: st`which end wins when properties disagree (default: ${st.default('declared')})` },
  'deletion-winner': { kind: 'choice', choices: ['keep', 'declared', 'last-edited'], default: 'keep', description: st`what happens when one end was removed (default: ${st.default('keep')})` },
  'frontmatter-edges': { kind: 'bool', description: 'read links in frontmatter properties as edges' },
});

export const sync = command({
  name: 'sync',
  aliases: ['inverses'],
  group: EDIT_GROUP,
  summary: st`Write the missing end of inverse and symmetric edges in a vault, and fix ends that disagree (dry run unless ${st.flag('--write')})`,
  flags: SYNC_FLAGS,
  noProject: true,
  exitCodes: {
    [EXIT_OK]: st`every inverse edge is written, or ${st.flag('--write')} applied the changes`,
    [EXIT_FINDINGS]: st`inverse edges are missing; run with ${st.flag('--write')} to add them`,
    [EXIT_ERROR]: 'usage error or the vault is not a directory',
  },
  run(ctx, args, flags): Promise<number> | number {
    if (args.length) {
      ctx.err(`usage: ${usageText(sync)}\n`);
      return EXIT_ERROR;
    }
    return runSync(ctx, flags);
  },
});

register(sync);
