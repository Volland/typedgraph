import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  appendBlock,
  buildLatGraph,
  checkDocuments,
  checkLattice,
  edgeInsertion,
  EVIDENCE_BLOCK_CLOSE,
  EVIDENCE_BLOCK_OPEN,
  evidenceBlock,
  evidenceInsertion,
  isSessionTarget,
  isSpecTarget,
  resolveAnchor,
  formatProps,
  insertLines,
  isEdgeOrHeadingLine,
  isDrawingText,
  isEdgeTypeName,
  isKnownType,
  keepsEveryLine,
  parseEdges,
  parseMarkdown,
  pluralFileStem,
  scanAnnotations,
  scanElements,
  scanFile,
  splitSegments,
  sectionBlock,
  shapeTemplate,
  type Graph,
  type Props,
  type Section,
} from '@typedgraph/core';
import { parseYaml } from '@typedgraph/node-vault';
import { z } from 'zod';
import { checkOntology } from './commands/ontology.mjs';
import { resolveTemplatesFolder } from './config.mjs';
import { unifiedDiff } from './diff.mjs';
import { resolveAnnotationTarget } from './intent.mjs';
import { Project } from './project.mjs';
import { anchorSessions, readManifest, readTurns } from './sessions-cache.mjs';

// ---- output schema ------------------------------------------------------------------------------------------------

const fileOut = z.object({ path: z.string(), created: z.boolean(), base: z.string(), diff: z.string() });
const edgeOut = z.object({ type: z.string(), sign: z.number(), source: z.string(), target: z.string(), props: z.record(z.string(), z.unknown()) });
const findingOut = z.object({ kind: z.string(), file: z.string(), line: z.number(), message: z.string() });

/** The `--json` output of `tg record` and `tg link`, version 1; the MCP tools publish it as `outputSchema`. */
export const writeShape = {
  version: z.literal(1),
  command: z.enum(['record', 'link', 'unlink']),
  /** Whether the files were written; false for a dry run, a finding or a no-op. */
  applied: z.boolean(),
  /** Why nothing needed writing, such as an edge that is already there. */
  noop: z.string().nullable(),
  /** The section recorded or linked from. */
  section: z.string().nullable(),
  files: z.array(fileOut),
  /** Every typed edge the parser finds in the edited files and not in the originals. */
  added: z.array(edgeOut),
  /** The edges `tg unlink` takes away. */
  removed: z.array(edgeOut).optional(),
  findings: z.array(findingOut),
};
export const writeSchema = z.object(writeShape);
export type WriteResult = z.infer<typeof writeSchema>;
type Finding = z.infer<typeof findingOut>;

/** Bad input: exit 2, nothing written. */
export class WriteInputError extends Error {}

export const sha256 = (text: string | null): string => createHash('sha256').update(text ?? '').digest('hex');

// ---- inputs -------------------------------------------------------------------------------------------------------

const MAX_TITLE = 120;

/** Strip `[[` `]]` and whitespace from a link target as given. */
export const bareTarget = (t: string): string => t.trim().replace(/^\[\[/, '').replace(/\]\]$/, '').trim();

// @tg: implements:: [[openspec:tg-write#Hardened inputs]]
export function checkTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new WriteInputError('the title is empty');
  if (/[\r\n]/.test(title)) throw new WriteInputError('the title must be one line');
  if (t.length > MAX_TITLE) throw new WriteInputError(`the title has ${t.length} characters; at most ${MAX_TITLE}`);
  if (t.includes('[[') || t.includes(']]')) throw new WriteInputError('the title may not contain [[ or ]]');
  if (t.startsWith('#')) throw new WriteInputError('the title may not start with #');
  return t;
}

// @tg: implements:: [[openspec:tg-write#Hardened inputs]]
export function checkSummary(summary: string): string {
  const s = summary.trim();
  if (!s) throw new WriteInputError('the summary is empty');
  const lines = s.split(/\r?\n/);
  if (lines.some((l) => !l.trim()) || lines.some(isEdgeOrHeadingLine)) throw new WriteInputError('the summary must be one paragraph without edge lines or headings');
  return s;
}

/** `--props` as a flat YAML (or JSON) mapping of scalars and lists of scalars. */
// @tg: implements:: [[openspec:tg-write#Hardened inputs]]
export function parseProps(text: string | undefined): Props {
  if (text === undefined || !text.trim()) return {};
  let v: unknown;
  try {
    v = parseYaml(text);
  } catch (e) {
    throw new WriteInputError(`props are not valid YAML: ${(e as Error).message.split('\n')[0]}`);
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new WriteInputError('props must be a mapping, such as {since: "2.3"}');
  const scalar = (x: unknown) => x === null || ['string', 'number', 'boolean'].includes(typeof x);
  for (const [k, x] of Object.entries(v)) {
    if (!scalar(x) && !(Array.isArray(x) && x.every(scalar))) throw new WriteInputError(`props must be flat: '${k}' holds a ${Array.isArray(x) ? 'nested list' : 'mapping'}`);
  }
  return v as Props;
}

/** One `--edge` value: a single typed edge in edge-line syntax, returned as a list line. */
function edgeLine(spec: string): string {
  const text = spec.trim().replace(/^[-*+]\s+/, '');
  if (/[\r\n]/.test(text)) throw new WriteInputError(`an edge must be one line: ${JSON.stringify(spec)}`);
  const r = parseEdges(`- ${text}\n`);
  if (r.edges.length !== 1 || r.diagnostics.length) throw new WriteInputError(`not one typed edge: ${JSON.stringify(spec)}; write it as type:: [[target]] {props}`);
  return `- ${text}`;
}

// ---- evidence -----------------------------------------------------------------------------------------------------

/** Text redaction leaves behind; a quote holding one quotes nothing a person said. */
const REDACTION_MARK = /\[(?:redacted:[\w-]+|dropped:[^\]]*|private)\]/;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** True for an edge line whose target is a `session:` anchor: it belongs in the evidence block. */
export function isEvidenceLine(line: string): boolean {
  const e = parseEdges(`${line}\n`).edges[0];
  return !!e && isSessionTarget(e.subpath ? `${e.target}#${e.subpath}` : e.target);
}

/**
 * Check an evidence edge line before it is written: a quote is required, may not hold a redaction marker, and, when
 * the anchor's session is cached here, must occur in the cited turns (case and runs of whitespace ignored).
 */
// @tg: implements:: [[openspec:tg-sessions#Evidence writes]]
export function verifyEvidence(root: string, line: string): void {
  const e = parseEdges(`${line}\n`).edges[0]!;
  const anchor = e.subpath ? `${e.target}#${e.subpath}` : e.target;
  const quote = e.props.quote;
  if (typeof quote !== 'string' || !quote.trim()) throw new WriteInputError(`evidence ${anchor} needs a quote: the words of the cited turn, as {quote: "..."}`);
  if (quote.length > 200) throw new WriteInputError(`the quote of ${anchor} is ${quote.length} characters; keep it to 200`);
  if (REDACTION_MARK.test(quote)) throw new WriteInputError(`the quote of ${anchor} holds a redaction marker; quote words a person can read, not redacted text`);
  const r = resolveAnchor(anchor, anchorSessions(readManifest(root)));
  if (r.kind === 'invalid' || r.kind === 'range' || r.kind === 'ambiguous') throw new WriteInputError(`${anchor}: ${r.message}`);
  if (r.kind !== 'ok') return;
  const turns = readTurns(root, r.session.agent, r.session.id).filter((t) => t.n >= r.from && t.n <= r.to);
  if (!turns.some((t) => norm(t.text).includes(norm(quote)))) throw new WriteInputError(`the quote is not in ${anchor}; quote the turn's own words (run tg sessions show ${anchor})`);
}

// ---- scope --------------------------------------------------------------------------------------------------------

/** A project-relative docs path that is safe to write: markdown, inside the docs folder after resolving symlinks. */
// @tg: implements:: [[openspec:tg-write#Write scope]]
export function checkScope(project: Project, rel: string): void {
  const docs = project.latDirName;
  if (!rel.endsWith('.md')) throw new WriteInputError(`writes are limited to markdown files in the docs folder ${docs}/: ${rel}`);
  const abs = resolve(project.root, rel);
  const lexical = relative(resolve(project.latDir), abs);
  if (!lexical || lexical.startsWith('..') || isAbsolute(lexical)) throw new WriteInputError(`writes are limited to the docs folder ${docs}/: ${rel}`);
  const realDocs = realpathSync(project.latDir);
  let real: string;
  if (existsSync(abs)) real = realpathSync(abs);
  else if (existsSync(dirname(abs))) real = join(realpathSync(dirname(abs)), basename(abs));
  else throw new WriteInputError(`the folder of ${rel} does not exist`);
  if (!real.startsWith(realDocs + sep)) throw new WriteInputError(`the resolved path of ${rel} is outside the docs folder ${docs}/`);
  for (const folder of [project.schemaFolder(), resolveTemplatesFolder(project.root, undefined).folder]) {
    const f = resolve(project.root, folder);
    if (real.startsWith(realpathOr(f) + sep)) throw new WriteInputError(`writes never touch the schema or templates folder: ${rel}`);
  }
}

const realpathOr = (p: string) => (existsSync(p) ? realpathSync(p) : p);

// ---- plans --------------------------------------------------------------------------------------------------------

interface PlannedFile {
  path: string;
  before: string | null;
  after: string;
}

interface Plan {
  command: 'record' | 'link' | 'unlink';
  files: PlannedFile[];
  findings: Finding[];
  noop: string | null;
  /** Section heading (record) or id (link), resolved to an id once the edit is parsed. */
  title: string | null;
  section: string | null;
}

export interface RecordOptions {
  type: string;
  title: string;
  summary: string;
  body?: string;
  edges?: string[];
  file?: string;
  proposedBy?: string;
}

const typesOf = (path: string, text: string): string[] => parseMarkdown(path, text).frontmatter.types ?? [];
const indexPath = (project: Project) => `${project.latDirName}/${project.latDirName}`;

/** The file a type's sections go in: `--file`, else the one file typed with it, else `<docs>/<plural>.md`. */
// @tg: implements:: [[openspec:tg-write#Section placement]]
function placeRecord(project: Project, type: string, file: string | undefined): string {
  if (file !== undefined) {
    const rel = relative(project.root, resolve(project.root, file)).split(sep).join('/');
    const text = project.text(rel);
    if (text !== null && !typesOf(rel, text).includes(type)) throw new WriteInputError(`${rel} is not typed ${type}; its type list must include it`);
    return rel;
  }
  const index = indexPath(project);
  const typed = project.mdFiles().filter((p) => p !== index && typesOf(p, project.text(p) ?? '').includes(type));
  if (typed.length > 1) throw new WriteInputError(`several files are typed ${type}; choose one with --file: ${typed.join(', ')}`);
  return typed[0] ?? `${project.latDirName}/${pluralFileStem(type)}.md`;
}

/** The new file's line in the docs index, the one edit of an existing file besides the target. */
// @tg: implements:: [[openspec:tg-write#Docs index entry]]
function indexEntry(project: Project, path: string, type: string): PlannedFile {
  const index = indexPath(project);
  const before = project.text(index);
  const stem = path.slice(project.latDirName.length + 1).replace(/\.md$/, '');
  const line = `- [[${stem}]] — ${type} sections`;
  const base = (before ?? '').replace(/\s*$/, '');
  const lastLine = base.split('\n').at(-1) ?? '';
  const after = !base ? `${line}\n` : /^\s*[-*+]\s/.test(lastLine) ? `${base}\n${line}\n` : `${base}\n\n${line}\n`;
  return { path: index, before, after };
}

// @tg: implements:: [[openspec:tg-write#Record command]]
// @tg: implements:: [[openspec:tg-write#Section placement]]
export function planRecord(project: Project, o: RecordOptions): Plan {
  const title = checkTitle(o.title);
  const summary = checkSummary(o.summary);
  const all = (o.edges ?? []).map(edgeLine);
  const evidence = all.filter(isEvidenceLine);
  for (const e of evidence) verifyEvidence(project.root, e);
  const edges = all.filter((e) => !isEvidenceLine(e));
  if (o.proposedBy !== undefined) edges.push(`- proposed_by:: [[${bareTarget(o.proposedBy)}]]`);
  const type = o.type.trim();
  const path = placeRecord(project, type, o.file);
  checkScope(project, path);
  const findings: Finding[] = [];
  if (!isKnownType(type, project.schemas())) findings.push({ kind: 'unknown-type', file: path, line: 1, message: `type '${type}' is not in the ontology; run tg ontology to see the declared types` });

  const before = project.text(path);
  const sections = before === null ? [] : parseMarkdown(path, before).flat;
  const depths = sections.map((s) => s.depth).filter((d) => d >= 2);
  const depth = depths.length ? Math.min(...depths) : 2;
  const same = sections.find((s) => s.depth === depth && s.heading.trim().toLowerCase() === title.toLowerCase());
  if (same) findings.push({ kind: 'duplicate-title', file: path, line: same.startLine, message: `${path} already has a section titled '${title}'` });

  const template = project.text(`${resolveTemplatesFolder(project.root, undefined).folder}${type}.md`);
  const body = o.body !== undefined ? o.body : template ? shapeTemplate(template, title, depth) : '';
  const block = sectionBlock(depth, title, summary, edges, evidence.length ? [evidenceBlock(evidence.map((e) => e)), body].filter((x) => x.trim()).join('\n\n') : body);
  const files: PlannedFile[] = [];
  if (before === null) {
    const stem = basename(path, '.md');
    const heading = stem.charAt(0).toUpperCase() + stem.slice(1).replace(/[-_]/g, ' ');
    files.push({ path, before: null, after: `---\ntype: ${type}\n---\n# ${heading}\n\nThe project's ${type} sections.\n\n${block}\n` });
    files.push(indexEntry(project, path, type));
  } else files.push({ path, before, after: appendBlock(before, block) });
  return { command: 'record', files, findings, noop: null, title, section: null };
}

export interface LinkOptions {
  section: string;
  edgeType: string;
  target: string;
  props?: string;
  negative?: boolean;
}

export interface UnlinkOptions extends LinkOptions {
  /** Remove every matching edge instead of refusing when different ones match. */
  all?: boolean;
}

// ---- code comments ------------------------------------------------------------------------------------------------

type Edge = ReturnType<typeof parseEdges>['edges'][number];

const written = (e: { target: string; subpath?: string | null }) => (e.subpath ? `${e.target}#${e.subpath}` : e.target);

/** One spelling per node, so a short link and a full id compare equal. */
function canonical(project: Project, target: string): string {
  const r = project.index().resolve(target);
  if (r.kind === 'section' || r.kind === 'element') return r.id.toLowerCase();
  if (r.kind === 'code') return `${r.file}#${r.symbol ?? ''}`.toLowerCase();
  return target.toLowerCase();
}

/** Whether a written edge has the wanted type and target, whatever its sign and properties. */
function sameRelation(project: Project, e: { type: string; target: string; subpath?: string | null }, wanted: Edge): boolean {
  return e.type === wanted.type && canonical(project, written(e)) === canonical(project, written(wanted));
}

interface CodeSource {
  file: string;
  symbol: string;
  before: string;
  /** 1-based line the declaration starts on. */
  line: number;
}

/** A `file#Symbol` in a source file of this project, or null when the name is not one. */
// @tg: implements:: [[openspec:tg-write#Code comments]]
function codeSource(project: Project, name: string): CodeSource | null {
  const at = name.indexOf('#');
  if (at === -1) return null;
  const file = name.slice(0, at).replace(/^\.\//, '');
  const symbol = name.slice(at + 1);
  // Only files the code layer itself reads: inside the project, not ignored, not another project.
  if (!project.sourceFiles().includes(file)) return null;
  if (!realpathSync(resolve(project.root, file)).startsWith(realpathSync(project.root) + sep)) return null;
  const before = project.text(file);
  if (before === null) return null;
  const found = scanFile(file, before)?.symbols.find((s) => (s.parent ? `${s.parent}#${s.name}` : s.name) === symbol);
  return found ? { file, symbol, before, line: found.startLine } : null;
}

/** The `@tg:` annotations of one declaration. */
const annotationsOf = (c: CodeSource) => scanAnnotations(c.file, c.before).annotations.filter((a) => a.kind === 'tg' && a.source.kind === 'symbol' && a.source.symbolPath === c.symbol);

function planCodeLink(project: Project, c: CodeSource, wanted: Edge, line: string): Plan {
  const section = `${c.file}#${c.symbol}`;
  if (annotationsOf(c).some((a) => a.edges.some((e) => e.sign === wanted.sign && sameRelation(project, e, wanted) && JSON.stringify(e.props) === JSON.stringify(wanted.props)))) {
    return { command: 'link', files: [], findings: [], noop: `${section} already has ${line}`, title: null, section };
  }
  const lines = c.before.split('\n');
  const declaration = c.line - 1;
  // The comment goes above decorators and attributes when the declaration stays close enough to attach.
  let top = declaration;
  while (top > 0 && /^\s*(@|#\[)/.test(lines[top - 1]!)) top--;
  const indent = /^[ \t]*/.exec(lines[declaration]!)![0];
  const mark = c.file.endsWith('.py') ? '#' : '//';
  const comment = `${indent}${mark} @tg: ${line}${c.before.includes('\r\n') ? '\r' : ''}`;
  for (const at of [top, declaration]) {
    const after = insertLines(c.before, at, [comment]);
    const attached = annotationsOf({ ...c, before: after }).some((a) => a.line === at + 1);
    if (attached) return { command: 'link', files: [{ path: c.file, before: c.before, after }], findings: [], noop: null, title: null, section };
  }
  throw new WriteInputError(`a comment above ${section} would not attach to it`);
}

// ---- unlink -------------------------------------------------------------------------------------------------------

/** Remove line `n` (1-based) and, when that leaves two blank lines or a trailing one, one of them. */
function removeLine(text: string, n: number): string {
  const all = text.split('\n');
  const hasFinal = text.endsWith('\n');
  if (hasFinal) all.pop();
  all.splice(n - 1, 1);
  const blank = (i: number) => i >= 0 && i < all.length && !all[i]!.trim();
  if (blank(n - 2) && (n - 1 >= all.length || blank(n - 1))) all.splice(n - 2, 1);
  return `${all.join('\n')}${hasFinal && all.length ? '\n' : ''}`;
}

/** The text without the evidence block around line `n` (1-based), when the removal of that line left the block empty. */
function withoutEmptyEvidence(text: string, n: number): string {
  const lines = text.split('\n');
  const blank = (i: number) => i >= 0 && i < lines.length && !lines[i]!.trim();
  let open = Math.min(n, lines.length) - 2;
  while (blank(open)) open--;
  let close = open + 1;
  while (blank(close)) close++;
  if (lines[open]?.trim() !== EVIDENCE_BLOCK_OPEN || lines[close]?.trim() !== EVIDENCE_BLOCK_CLOSE) return text;
  for (let at = close + 1; at > open; at--) text = removeLine(text, at);
  return text;
}

/** Properties as a key that does not depend on the order they are written in. */
const propsKey = (props: Props) => JSON.stringify(Object.entries(props).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

interface Candidate {
  type: string;
  sign: number;
  props: Props;
  /** 1-based line of the edge. */
  line: number;
}

/**
 * The edges to remove of `edges`, those with the wanted type and target. Without `--props` every one with the wanted
 * sign matches, with it those that have at least these properties; one with exactly these wins, and `{}` names only an
 * edge without properties. Different matches are refused unless `all` is set; copies of one edge go together.
 */
function pickEdges<T extends Candidate>(edges: T[], wanted: Edge, o: UnlinkOptions, file: string): T[] {
  const list = (of: T[]) => of.map((e) => `\n  ${file}:${e.line}  ${e.sign < 0 ? '-' : ''}${e.type}${Object.keys(e.props).length ? ` ${formatProps(e.props)}` : ' (no properties)'}`).join('');
  const signed = edges.filter((e) => e.sign === wanted.sign);
  let hits = signed;
  if (o.props !== undefined) {
    const given = Object.entries(wanted.props);
    const exact = signed.filter((e) => propsKey(e.props) === propsKey(wanted.props));
    const partial = given.length ? signed.filter((e) => given.every(([k, v]) => JSON.stringify(e.props[k]) === JSON.stringify(v))) : exact;
    hits = exact.length && !o.all ? exact : partial;
  }
  if (!hits.length && edges.length) {
    const hint = signed.length ? '' : wanted.sign < 0 ? '; leave out --negative to remove an edge without a minus' : '; add --negative to remove an edge with a leading minus';
    throw new WriteInputError(`no such edge, but there ${edges.length === 1 ? 'is a similar one' : 'are similar ones'}${hint}:${list(edges)}`);
  }
  if (!o.all && new Set(hits.map((e) => propsKey(e.props))).size > 1) {
    const plain = o.props === undefined && hits.some((e) => !Object.keys(e.props).length) ? ` (--props '{}' for the one without properties)` : '';
    throw new WriteInputError(`${hits.length} different edges match; name one with --props${plain}, or remove them all with --all:${list(hits)}`);
  }
  return hits;
}

function planCodeUnlink(project: Project, c: CodeSource, wanted: Edge, line: string, o: UnlinkOptions): Plan {
  const section = `${c.file}#${c.symbol}`;
  const edges = annotationsOf(c).flatMap((a) => a.edges.filter((e) => sameRelation(project, e, wanted)).map((e) => ({ type: e.type, sign: e.sign, props: e.props, line: a.line })));
  const hits = pickEdges(edges, wanted, o, c.file);
  if (!hits.length) return { command: 'unlink', files: [], findings: [], noop: `${section} has no ${line}`, title: null, section };
  const gone = new Set(hits.map((e) => propsKey(e.props)));
  const goes = (segment: string) =>
    parseEdges(segment.startsWith('[[') ? `references:: ${segment}` : segment).edges.some((e) => e.sign === wanted.sign && sameRelation(project, e, wanted) && gone.has(propsKey(e.props)));
  let after = c.before;
  // From the bottom up, so that the lines above keep their numbers.
  for (const n of [...new Set(hits.map((e) => e.line))].sort((a, b) => b - a)) {
    const lines = after.split('\n');
    const text = lines[n - 1]!;
    const parts = /^(.*?@tg:\s*)(.*?)(\s*(?:\*\/|-->)?\s*)$/.exec(text)!;
    const keep = splitSegments(parts[2]!).filter((s) => !goes(s));
    if (keep.length) {
      lines[n - 1] = `${parts[1]}${keep.join(', ')}${parts[3]}`;
      after = lines.join('\n');
    } else if (/^\s*(?:\/\/+|#+|--)\s*@tg:/.test(text)) after = removeLine(after, n);
    else throw new WriteInputError(`the edge is inside a block comment at ${c.file}:${n}; remove it by hand`);
  }
  return { command: 'unlink', files: [{ path: c.file, before: c.before, after }], findings: [], noop: null, title: null, section };
}

/** The lines a section owns: its heading to the line before its first child section. */
const ownEnd = (s: Section): number => (s.children.length ? Math.min(...s.children.map((c) => c.startLine)) - 1 : s.endLine);

// @tg: implements:: [[openspec:tg-write#Link command]]
export function planLink(project: Project, o: LinkOptions): Plan {
  const { line, wanted, section, code } = linkInput(project, o);
  if (code) return planCodeLink(project, code, wanted, line.slice(2));
  const found = section!;
  const before = project.text(found.filePath) ?? '';

  // An identical edge in the section's own lines is a no-op, however its link spells the target. Unlike `canonical`
  // this keeps the case of code symbols, where `Token` and `token` are two declarations.
  const node = (target: string): string => {
    const r = project.index().resolve(target);
    if (r.kind === 'code') return `${r.file}#${r.symbol ?? ''}`;
    return r.kind === 'section' || r.kind === 'element' || isSpecTarget(target) ? resolveAnnotationTarget(project, target) : target;
  };
  const end = ownEnd(found);
  const own = before.split('\n').slice(found.startLine, end).join('\n');
  const key = (e: { type: string; sign: number; target: string; subpath: string | null; props: Props }) => JSON.stringify([e.type, e.sign, node(written(e)), e.props]);
  if (parseEdges(own).edges.some((e) => key(e) === key(wanted))) {
    return { command: 'link', files: [], findings: [], noop: `${found.id} already has ${line.slice(2)}`, title: null, section: found.id };
  }
  const evidence = isEvidenceLine(line);
  if (evidence) verifyEvidence(project.root, line);
  const ins = evidence ? evidenceInsertion(before, found.startLine, end, line) : edgeInsertion(before, found.startLine, end, line);
  return { command: 'link', files: [{ path: found.filePath, before, after: insertLines(before, ins.after, ins.lines) }], findings: [], noop: null, title: null, section: found.id };
}

/** Remove one typed edge, or with `all` every matching one, from a section or a code comment: the mirror of {@link planLink}. */
// @tg: implements:: [[openspec:tg-write#Unlink command]], implements:: [[openspec:tg-write#Unlink in a comment]], implements:: [[openspec:tg-write#Unlink evidence]]
export function planUnlink(project: Project, o: UnlinkOptions): Plan {
  const { line, wanted, section, code } = linkInput(project, o);
  if (code) return planCodeUnlink(project, code, wanted, line.slice(2), o);
  const found = section!;
  const before = project.text(found.filePath) ?? '';
  const end = ownEnd(found);
  // Edges inside an element node start at the element, not at the section.
  const inElement = (n: number) => {
    const walk = (list: ReturnType<typeof scanElements>): boolean => list.some((e) => (e.line <= n && n <= e.endLine) || walk(e.children ?? []));
    return walk(scanElements(before));
  };
  const edges = parseEdges(before)
    .edges.map((e) => ({ ...e, line: e.line + 1 }))
    .filter((e) => e.line > found.startLine && e.line <= end && !inElement(e.line) && sameRelation(project, e, wanted));
  const hits = pickEdges(edges, wanted, o, found.filePath);
  if (!hits.length) return { command: 'unlink', files: [], findings: [], noop: `${found.id} has no ${line.slice(2)}`, title: null, section: found.id };
  let after = before;
  for (const n of [...new Set(hits.map((e) => e.line))].sort((a, b) => b - a)) {
    const text = before.split('\n')[n - 1]!;
    if (text.includes('<!--') !== text.includes('-->')) throw new WriteInputError(`line ${n} of ${found.filePath} opens or closes a comment; edit it by hand`);
    if (parseEdges(`${text}\n`).edges.length !== 1) throw new WriteInputError(`line ${n} of ${found.filePath} holds other edges too; edit it by hand`);
    after = removeLine(after, n);
    if (hits.some((e) => e.evidence && e.line === n)) after = withoutEmptyEvidence(after, n);
  }
  return { command: 'unlink', files: [{ path: found.filePath, before, after }], findings: [], noop: null, title: null, section: found.id };
}

/** The checked arguments of link and unlink, with the source as a docs section or a code declaration. */
function linkInput(project: Project, o: LinkOptions) {
  const type = o.edgeType.trim();
  if (!isEdgeTypeName(type)) throw new WriteInputError(`not an edge type name: ${JSON.stringify(o.edgeType)}`);
  const target = bareTarget(o.target);
  if (!target || /[\r\n]|\[\[|\]\]/.test(target)) throw new WriteInputError(`not a link target: ${JSON.stringify(o.target)}`);
  const props = parseProps(o.props);
  const line = `- ${o.negative ? '-' : ''}${type}:: [[${target}]]${Object.keys(props).length ? ` ${formatProps(props)}` : ''}`;
  const wanted = parseEdges(`${line}\n`).edges[0]!;
  const name = bareTarget(o.section);
  const r = project.index().resolve(name);
  if (r.kind === 'code') {
    const code = codeSource(project, name);
    if (!code) throw new WriteInputError(`no declaration ${JSON.stringify(o.section)} in a source file of this project`);
    return { line, wanted, section: null, code };
  }
  if (r.kind !== 'section') throw new WriteInputError(`no section ${JSON.stringify(o.section)}; use the id tg locate prints`);
  const section = project.index().sections().find((s) => s.id === r.id);
  if (!section) throw new WriteInputError(`no section ${JSON.stringify(o.section)}`);
  checkScope(project, section.filePath);
  if (isDrawingText(project.text(section.filePath) ?? '')) throw new WriteInputError(`${section.filePath} is a drawing; edges are not written into drawings`);
  return { line, wanted, section, code: null };
}

// ---- validation ---------------------------------------------------------------------------------------------------

interface Checked {
  findings: Finding[];
  graph: Graph;
}

/** What `tg check` (links, index, sections) and `tg ontology check` say about a project. */
function checkAll(project: Project, code = false): Checked {
  const index = project.index();
  const lattice = checkLattice(
    {
      index,
      annotations: code ? project.annotations().annotations : [],
      latEntries: project.latEntries(),
      latDirName: project.latDirName,
      readLatFile: (rel) => project.text(`${project.latDirName}/${rel}`),
      checkSourceLink: (f, s) => project.checkSourceLink(f, s),
      specs: project.specIndex(),
    },
    code ? ['md', 'code-refs', 'index', 'sections'] : ['md', 'index', 'sections'],
  );
  const set = project.schemas();
  const graph = code ? codeGraph(project) : docGraph(project);
  const findings: Finding[] = [
    ...lattice.map((f) => ({ kind: f.kind, file: f.file, line: f.line, message: f.message })),
    ...checkOntology(graph, set).map((f) => ({ kind: f.kind, file: f.file, line: f.line, message: f.message })),
    ...checkDocuments(index, project.specIndex(), set).map((d) => ({ kind: d.kind, file: d.file, line: d.line, message: d.message })),
  ];
  return { findings, graph };
}

const STRUCTURAL = new Set(['contains', 'references']);

/** The docs graph with annotated code, for edits of source files. */
const codeGraph = (project: Project): Graph => buildLatGraph(project.index(), { code: { mode: 'annotated', files: project.codeSources() }, specs: project.specIndex(), schemas: project.schemas() }).graph;

/** The file a node was written in: docs nodes say `file`, code nodes `path`. */
const fileOf = (graph: Graph, id: string): string => String(graph.node(id)?.props.file ?? graph.node(id)?.props.path ?? '').split('#')[0]!;

/** Typed edges whose source lies in one of the files. */
function edgesIn(graph: Graph, paths: ReadonlySet<string>) {
  return [...graph.edges()].filter((e) => !STRUCTURAL.has(e.type) && paths.has(fileOf(graph, e.source)));
}

/** The docs and specs graph of a project, without code: what a doc edit can change. */
export const docGraph = (project: Project): Graph => buildLatGraph(project.index(), { specs: project.specIndex(), schemas: project.schemas() }).graph;

export interface DocEdge {
  type: string;
  sign: number;
  source: string;
  target: string;
  props: Record<string, unknown>;
  file: string;
  line: number;
}

/**
 * Typed edges whose source lies in `paths`, in `after` and not in `before` (added) and the reverse (removed), as a
 * multiset difference of type, sign, source, target and properties: an edge that only moved is neither. `tg record`,
 * `tg link` and `tg review` judge edits with it, so an edge written by hand and one written by a tool count alike.
 */
export function edgeDifference(before: Graph, after: Graph, paths: ReadonlySet<string>): { added: DocEdge[]; removed: DocEdge[] } {
  const key = (e: { type: string; sign: number; source: string; target: string; props: Record<string, unknown> }) => JSON.stringify([e.type, e.sign, e.source, e.target, e.props]);
  const side = (g: Graph, e: ReturnType<typeof edgesIn>[number]): DocEdge => ({ type: e.type, sign: e.sign, source: e.source, target: e.target, props: { ...e.props }, file: fileOf(g, e.source), line: e.line });
  const minus = (a: Graph, b: Graph): DocEdge[] => {
    const had = new Map<string, number>();
    for (const e of edgesIn(b, paths)) had.set(key(e), (had.get(key(e)) ?? 0) + 1);
    const out: DocEdge[] = [];
    for (const e of edgesIn(a, paths)) {
      const n = had.get(key(e)) ?? 0;
      if (n > 0) had.set(key(e), n - 1);
      else out.push(side(a, e));
    }
    return out;
  };
  return { added: minus(after, before), removed: minus(before, after) };
}

/**
 * Check the project with the edited files in place: every finding the edit adds aborts the write, and the added
 * edges are what the parser finds in the edited files and not in the originals, wherever they were written.
 */
// @tg: implements:: [[openspec:tg-write#Validated before writing]]
// @tg: implements:: [[openspec:tg-write#Added edges from the parse]]
// @tg: implements:: [[openspec:tg-write#Proposed by agents]]
export function validatePlan(root: string, plan: Plan, opts: { refuseDecidedBy?: boolean } = {}): { findings: Finding[]; added: WriteResult['added']; removed: WriteResult['added']; section: string | null } {
  const original = new Project(root);
  const edited = new Project(root);
  for (const f of plan.files) edited.overlay(f.path, f.after);
  const code = plan.files.some((f) => !f.path.startsWith(`${original.latDirName}/`));
  const a = checkAll(original, code);
  const b = checkAll(edited, code);

  const count = new Map<string, number>();
  const fkey = (f: Finding) => `${f.file}\0${f.kind}\0${f.message}`;
  for (const f of a.findings) count.set(fkey(f), (count.get(fkey(f)) ?? 0) + 1);
  const findings = [...plan.findings];
  for (const f of b.findings) {
    const n = count.get(fkey(f)) ?? 0;
    if (n > 0) count.set(fkey(f), n - 1);
    else findings.push(f);
  }

  const difference = edgeDifference(a.graph, b.graph, new Set(plan.files.map((f) => f.path)));
  const plain = ({ type, sign, source, target, props }: DocEdge) => ({ type, sign, source, target, props });
  const added: WriteResult['added'] = difference.added.map(plain);
  const removed: WriteResult['added'] = difference.removed.map(plain);
  // Through MCP an agent proposes; only people decide.
  if (opts.refuseDecidedBy && added.some((e) => e.type === 'decided_by')) throw new WriteInputError('only people decide: an agent may not write decided_by; record who proposed it with proposed_by');

  let section = plan.section;
  if (plan.title !== null) section = edited.index().sections().find((s) => s.filePath === plan.files[0]!.path && s.heading.trim() === plan.title)?.id ?? null;
  return { findings: findings.sort((x, y) => x.file.localeCompare(y.file) || x.line - y.line), added, removed, section };
}

// ---- applying -----------------------------------------------------------------------------------------------------

/** The current text of a project file, or null when it does not exist. */
const onDisk = (root: string, rel: string): string | null => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);

/**
 * Write each file through a temporary file in its folder, renamed into place once its text is checked to still be
 * what the plan was made from. Returns a message when a file changed in between, and writes nothing then.
 */
// @tg: implements:: [[openspec:tg-write#Atomic writes]]
// @tg: implements:: [[openspec:tg-write#Write scope]]
export function applyPlan(root: string, files: PlannedFile[], removes = false): string | null {
  for (const f of files) {
    // Only unlink takes text away; everything else must be append-only.
    if (!removes && f.before !== null && !keepsEveryLine(f.before, f.after)) throw new Error(`internal: the edit of ${f.path} would change existing lines`);
    if (sha256(onDisk(root, f.path)) !== sha256(f.before)) return `${f.path} changed since dry run; run it again without --write`;
  }
  const temps: [string, string][] = [];
  try {
    for (const f of files) {
      const abs = join(root, f.path);
      const tmp = join(dirname(abs), `.${basename(abs)}.${randomBytes(6).toString('hex')}.tmp`);
      writeFileSync(tmp, f.after, { flag: 'wx' });
      temps.push([tmp, abs]);
    }
    for (const f of files) if (sha256(onDisk(root, f.path)) !== sha256(f.before)) return `${f.path} changed since dry run; run it again without --write`;
    for (const [tmp, abs] of temps) renameSync(tmp, abs);
    temps.length = 0;
    return null;
  } finally {
    for (const [tmp] of temps) rmSync(tmp, { force: true });
  }
}

// ---- the run ------------------------------------------------------------------------------------------------------

export interface RunOptions {
  write?: boolean;
  base?: string;
  refuseDecidedBy?: boolean;
}

/** Plan, validate and, with `write`, apply; the result is what `--json` prints. Throws `WriteInputError` for bad input. */
// @tg: implements:: [[openspec:tg-write#Dry run and base hash]]
export function runWrite(project: Project, plan: Plan, o: RunOptions): WriteResult {
  const files = plan.files.map((f) => ({ path: f.path, created: f.before === null, base: sha256(f.before), diff: unifiedDiff(f.path, f.before, f.after) }));
  if (plan.noop) return { version: 1, command: plan.command, applied: false, noop: plan.noop, section: plan.section, files: [], added: [], findings: [] };
  const v = validatePlan(project.root, plan, { refuseDecidedBy: o.refuseDecidedBy });
  const result: WriteResult = { version: 1, command: plan.command, applied: false, noop: null, section: v.section, files, added: v.added, ...(plan.command === 'unlink' ? { removed: v.removed } : {}), findings: v.findings };
  if (!o.write || v.findings.length) return result;
  const primary = plan.files[0]!;
  if (o.base !== undefined && o.base !== sha256(primary.before)) {
    result.findings.push({ kind: 'stale-base', file: primary.path, line: 0, message: `${primary.path} changed since dry run; run it again without --write` });
    return result;
  }
  const stale = applyPlan(project.root, plan.files, plan.command === 'unlink');
  if (stale) result.findings.push({ kind: 'stale-base', file: primary.path, line: 0, message: stale });
  else result.applied = true;
  return result;
}

/** Why a `--proposed-by` target cannot name the agent, or null when it is a section typed `TeamAgent`. */
// @tg: implements:: [[openspec:tg-write#Proposed by agents]]
export function proposerProblem(project: Project, target: string): string | null {
  const t = bareTarget(target);
  const r = project.index().resolve(t);
  const s = r.kind === 'section' ? project.index().sections().find((x) => x.id === r.id) : undefined;
  if (!s) return `the --proposed-by target ${JSON.stringify(target)} names no section`;
  const types = typesOf(s.filePath, project.text(s.filePath) ?? '');
  return types.includes('TeamAgent') ? null : `the --proposed-by target must be a TeamAgent section; ${t} is ${types.length ? types.join(', ') : 'untyped'}`;
}
