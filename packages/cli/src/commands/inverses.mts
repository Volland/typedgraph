import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  applyInverseEdits,
  DEFAULT_INVERSE_HEADING,
  Graph,
  INVERSE_EDGE_CHOICES,
  normalizeFolder,
  pathResolver,
  planInverseSync,
  schemasFromGraph,
  type NoteInput,
} from '@typedgraph/core';
import { listNotes, parseYaml, readNote } from '@typedgraph/node-vault';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, flags, register, type Ctx, type ParsedFlags } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { FRONTMATTER_EDGES_FLAG, resolveFrontmatterEdges, resolveInverseOptions, VAULT_FLAG } from '../config.mjs';

/**
 * Keep both ends of inverse and symmetric edges written in a vault: list what is missing or differs,
 * and with `--write` add the missing ends, fix mismatches and, unless `--deletion-winner` is `keep`, remove ends
 * left over from deleted edges. A dry run by default; exit 1 when a dry run finds something to do.
 */
// @tg: implements:: [[openspec:schema-notes#Maintain inverse edges]] {reviewed: "fp:308955c93a37"}
// @lat: [[cli#Inverse edges]]
async function runInverses(ctx: Ctx, flags: ParsedFlags<typeof INVERSES_FLAGS>): Promise<number> {
  const vault = resolve(ctx.cwd, flags.get('vault') ?? '.');
  if (!existsSync(vault) || !statSync(vault).isDirectory()) {
    ctx.err(`${vault} is not a directory\n`);
    return EXIT_ERROR;
  }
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
  const set = schemasFromGraph(graph, normalizeFolder(flags.get('schema-folder')));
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
  vault: VAULT_FLAG,
  'schema-folder': { kind: 'string', default: 'Types', description: 'folder of the schema notes in the vault' },
  write: { kind: 'bool', description: 'apply the edits (default: dry run)' },
  // Without a flag the option comes from sync.inverseEdges in .tg/config.json, so none has a default of its own.
  placement: { kind: 'choice', choices: INVERSE_EDGE_CHOICES.placement, description: 'where a missing end is written (else sync.inverseEdges.placement in .tg/config.json, else heading)' },
  heading: { kind: 'string', placeholderRaw: DEFAULT_INVERSE_HEADING, description: 'heading that collects written ends (else sync.inverseEdges.heading, else Relations)' },
  'property-winner': { kind: 'choice', choices: INVERSE_EDGE_CHOICES.propertyWinner, description: 'which end wins when properties disagree (else sync.inverseEdges.propertyWinner, else declared)' },
  'deletion-winner': { kind: 'choice', choices: INVERSE_EDGE_CHOICES.deletionWinner, description: 'what happens when one end was removed (else sync.inverseEdges.deletionWinner, else keep)' },
  'frontmatter-edges': FRONTMATTER_EDGES_FLAG,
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
