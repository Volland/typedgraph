import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  applyInverseEdits,
  DEFAULT_INVERSE_HEADING,
  DEFAULT_SCHEMA_FOLDER,
  Graph,
  normalizeFolder,
  pathResolver,
  planInverseSync,
  schemasFromGraph,
  type DeletionPolicy,
  type InversePlacement,
  type SourceOfTruth,
  type NoteInput,
} from '@obsigraph/core';
import { listNotes, parseYaml, readNote } from '@obsigraph/node-vault';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, type Ctx, type ParsedFlags } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { TypedMap } from '../cli/args.mjs';

function choice<T extends string, K extends string = string>(ctx: Ctx, flags: TypedMap<Partial<Record<K, string>>>, key: K, allowed: readonly T[], fallback: T): T | null {
  const v = flags.get(key) ?? fallback;
  if ((allowed as readonly string[]).includes(v)) return v as T;
  ctx.err(`unknown --${key} "${v}"; expected ${allowed.join(', ')}\n`);
  return null;
}

/**
 * Keep both ends of inverse and symmetric edges written in a vault: list what is missing or differs,
 * and with `--write` add the missing ends, fix mismatches and, unless `--deletion-winner` is `keep`, remove ends
 * left over from deleted edges. A dry run by default; exit 1 when a dry run finds something to do.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]]
// @lat: [[cli#Inverse edges]]
async function runInverses(ctx: Ctx, flags: ParsedFlags<typeof INVERSES_FLAGS>): Promise<number> {
  const placement = choice<InversePlacement, 'placement'>(ctx, flags, 'placement', ['heading', 'end', 'frontmatter'], 'heading');
  const propertyWinner = choice<SourceOfTruth, 'property-winner'>(ctx, flags, 'property-winner', ['declared', 'last-edited'], 'declared');
  const deletionWinner = choice<DeletionPolicy, 'deletion-winner'>(ctx, flags, 'deletion-winner', ['keep', 'declared', 'last-edited'], 'keep');
  if (!placement || !propertyWinner || !deletionWinner) return EXIT_ERROR;
  const vault = resolve(ctx.cwd, flags.get('vault') ?? '.');
  if (!existsSync(vault) || !statSync(vault).isDirectory()) {
    ctx.err(`${vault} is not a directory\n`);
    return EXIT_ERROR;
  }
  const notes: NoteInput[] = await Promise.all((await listNotes(vault)).map(async (f) => (await readNote(vault, f.path)).note));
  const paths = notes.map((n) => n.path);
  // Frontmatter placement writes links there, so they must be read as edges to count as written.
  const graph = new Graph(pathResolver(() => paths), undefined, { frontmatterEdges: placement === 'frontmatter' || flags.has('frontmatter-edges'), parseYaml });
  for (const n of notes) graph.upsertNote(n);
  const set = schemasFromGraph(graph, normalizeFolder(flags.get('schema-folder') ?? DEFAULT_SCHEMA_FOLDER));
  const texts = new Map(notes.map((n) => [n.path, n.text]));
  const plan = planInverseSync(graph, set, (p) => texts.get(p) ?? null, {
    placement,
    heading: flags.get('heading') ?? DEFAULT_INVERSE_HEADING,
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
  const write = flags.has('write');
  let stale = 0;
  if (write)
    for (const [path, edits] of plan.edits) {
      const r = applyInverseEdits(texts.get(path)!, edits);
      stale += r.stale;
      writeFileSync(join(vault, ...path.split('/')), r.text);
    }
  const changes = plan.actions.filter((a) => a.kind !== 'skip');
  if (ctx.json) ctx.out(`${JSON.stringify({ written: write, files: plan.edits.size, actions: plan.actions }, null, 2)}\n`);
  else {
    const at = (p: string, l: number | null) => (l === null ? p : `${p}:${l + 1}`);
    for (const a of plan.actions) ctx.out(`${a.kind.padEnd(6)} ${at(a.path, a.line)}: ${a.text}  (from ${at(a.cause.path, a.cause.line)})\n`);
    if (!plan.actions.length) ctx.out('Every inverse and symmetric edge is written on both ends.\n');
    else ctx.out(`\n${changes.length} change${changes.length === 1 ? '' : 's'} in ${plan.edits.size} note${plan.edits.size === 1 ? '' : 's'}${write ? ' written' : '; run with --write to apply'}.${stale ? ` ${stale} edit${stale === 1 ? '' : 's'} skipped because the line changed.` : ''}\n`);
  }
  return write || changes.length === 0 ? EXIT_OK : EXIT_FINDINGS;
}

const INVERSES_FLAGS = flags({
  vault: { kind: 'string', placeholder: 'dir', description: 'vault folder to read (default: the current directory)' },
  'schema-folder': { kind: 'string', default: 'Types', description: 'folder of the schema notes in the vault' },
  write: { kind: 'bool', description: 'apply the edits (default: dry run)' },
  placement: { kind: 'string', choices: ['heading', 'end', 'frontmatter'], description: 'where a missing end is written (default: heading)' },
  heading: { kind: 'string', default: 'Relations', description: 'heading that collects written ends (default: Relations)' },
  'property-winner': { kind: 'string', choices: ['declared', 'last-edited'], description: 'which end wins when properties disagree (default: declared)' },
  'deletion-winner': { kind: 'string', choices: ['keep', 'declared', 'last-edited'], description: 'what happens when one end was removed (default: keep)' },
  'frontmatter-edges': { kind: 'bool', description: 'read links in frontmatter properties as edges' },
});

export const inverses = command({
  name: 'inverses',
  summary: 'Write the missing end of inverse and symmetric edges in a vault, and fix ends that disagree (dry run unless --write)',
  flags: INVERSES_FLAGS,
  noProject: true,
  run(ctx, args, flags): Promise<number> | number {
    if (args.length) {
      ctx.err(`usage: ${usageText(inverses)}\n`);
      return EXIT_ERROR;
    }
    return runInverses(ctx, flags);
  },
});

register(inverses);
