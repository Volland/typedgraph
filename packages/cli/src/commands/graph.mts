import { BuiltinEngine, buildLatGraph, CypherError, isSpecTarget, resultToJson, type CodeMode, type GraphSession, type GraphView, type QueryResult, type Value } from '@typedgraph/core';
import { anchorSessions, mayRead, NOT_ENABLED, readManifest, sessionsSettings } from '../sessions-cache.mjs';
import { parseYaml } from '@typedgraph/node-vault';
import { command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, QUERY_GROUP, register, toJson, jsonFlag } from '../cli.mjs';
import { usageText } from '../cli/help.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { resolveSchemaFolder, SCHEMA_FOLDER_FLAG } from '../config.mjs';
import { st } from '../cli/styling.mjs';
import { MISSING_ONTOLOGY, missingOntology } from '../schema-folder.mjs';
import { IGNORE_MISSING_ONTOLOGY_FLAG } from '../finding-flags.mjs';

// @tg: implements:: [[openspec:code-layer#Code mode setting]]
function codeMode(flag: string | true | undefined, env: string | undefined): CodeMode {
  const v = typeof flag === 'string' ? flag : env;
  if (v === 'off' || v === 'all' || v === 'annotated') return v;
  if (v) throw new Error(`unknown code mode "${v}"; expected off, annotated or all`);
  return 'annotated';
}

function cell(v: Value): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'object' && 'props' in (v as object)) {
    const n = v as { id?: string; props?: Record<string, unknown> };
    return String(n.props?.section ?? n.props?.requirement ?? n.props?.scenario ?? n.props?.element ?? n.props?.title ?? n.id ?? '?');
  }
  return typeof v === 'string' ? v : JSON.stringify(v);
}

export const cypher = command({
  name: 'cypher',
  group: QUERY_GROUP,
  summary: 'Run a read-only openCypher query over the graph of docs, requirements and code',
  description: st`The nodes are ${st.type('Section')}, ${st.type('Element')}, ${st.type('Requirement')}, ${st.type('Scenario')}, ${st.type('CodeFile')} and ${st.type('CodeSymbol')}, and the notes and types of your ontology; the edges are ${st.edge('contains')}, ${st.edge('references')} and every typed edge. ${st.cmd('tg cypher "MATCH (n) RETURN labels(n), count(*)"')} counts what is there. An unknown label gives no rows and an unknown property gives null, without an error.`,
  seeAlso: [{ type: 'command', target: ['ontology'] }, { type: 'command', target: ['edges'] }, { type: 'command', target: ['dashboard'] }],
  args: [{ name: 'query', kind: 'string', required: true, variadic: true, description: 'read-only openCypher query, in quotes' }],
  flags: {
    json: jsonFlag('minify'),
    code: { kind: 'choice', choices: ['off', 'annotated', 'all'], description: st`code nodes to add to the graph: none, the files and symbols with an ${st.code('@lat')} or ${st.code('@tg')} comment and the code such comments point at, or all (default: ${st.value('TG_CODE')}, else ${st.default('annotated')})` },
    'schema-folder': SCHEMA_FOLDER_FLAG,
    ignore: IGNORE_MISSING_ONTOLOGY_FLAG,
    sessions: { kind: 'bool', description: st`add the cached agent sessions as ${st.value('Session')} and ${st.value('Episode')} nodes (needs ${st.cmd('tg sessions enable')})` },
  },
  exitCodes: {
    [EXIT_OK]: 'query ran, with or without rows',
    [EXIT_ERROR]: 'usage error, no project or schema notes, sessions not enabled, or a query that has a syntax error, is not supported or runs longer than 10 seconds',
  },
  supportsRole: true,
  run(ctx, args, flags) {
    const query = args.join(' ').trim();
    if (!query) {
      ctx.err(`usage: ${usageText(cypher)}\n`);
      return EXIT_ERROR;
    }
    const schema = resolveSchemaFolder(ctx.root, flags.get('schema-folder'));
    if (schema.error) {
      ctx.err(`${schema.error}\n`);
      return EXIT_ERROR;
    }
    let project: Project;
    try {
      project = ctx.role ? ctx.role.current().project : new Project(ctx.root, { schemaFolder: schema.folder });
    } catch (e) {
      if (e instanceof NoLatDir) {
        ctx.err(`${e.message}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    const noOntology = flags.get('ignore')?.includes(MISSING_ONTOLOGY) ? null : missingOntology(project.root, schema.folder);
    if (noOntology) {
      ctx.err(`${noOntology}\n`);
      return EXIT_ERROR;
    }
    let sessions: GraphSession[] | null = null;
    if (flags.get('sessions')) {
      if (ctx.role) {
        ctx.err(`--sessions cannot be used behind the role "${ctx.role.name}"\n`);
        return EXIT_ERROR;
      }
      if (!mayRead(sessionsSettings(ctx.root, ctx.env))) {
        ctx.err(`${NOT_ENABLED}\n`);
        return EXIT_ERROR;
      }
      sessions = anchorSessions(readManifest(ctx.root));
    }
    let result: QueryResult;
    try {
      const schemas = project.schemas();
      const whole = (): GraphView => {
        const mode = codeMode(flags.get('code'), ctx.env.TG_CODE);
        const files = mode === 'off' ? [] : project.codeSources();
        return buildLatGraph(project.index(), { code: { mode, files }, specs: project.specIndex(), schemas, notes: project.noteInputs(), parseYaml, sessions }).graph;
      };
      // Behind a role the graph itself is limited, so counts and conditions do not read hidden values either.
      // @tg: implements:: [[openspec:tg-agent-integration#Role graph queries]] {reviewed: "fp:8706e60f9a5d"}
      result = new BuiltinEngine(ctx.role ? ctx.role.current().lens.limited() : whole(), () => ({ timeoutMs: 10_000, schemas })).run(query);
    } catch (e) {
      if (e instanceof CypherError) {
        ctx.err(`${e.message}${e.line > 0 ? ` (line ${e.line}, column ${e.column})` : ''}\n`);
        return EXIT_ERROR;
      }
      throw e;
    }
    if (ctx.json) {
      ctx.out(`${toJson(resultToJson(result), ctx.jsonFormat)}\n`);
      return EXIT_OK;
    }
    const cols = result.columns.map((c) => c.name);
    const rows = result.rows.map((r) => r.map(cell));
    const widths = cols.map((c, i) => Math.max(c.length, ...rows.map((r) => r[i]!.length)));
    const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i]!)).join(' | ').trimEnd();
    ctx.out(`${[line(cols), widths.map((w) => '-'.repeat(w)).join('-+-'), ...rows.map(line), '', `${rows.length} row${rows.length === 1 ? '' : 's'}`, ...(result.notices ?? [])].join('\n')}\n`);
    return EXIT_OK;
  },
});

export const edges = command({
  name: 'edges',
  group: QUERY_GROUP,
  summary: st`List the edges and links written in code as ${st.code('@lat')} and ${st.code('@tg')} comments`,
  description: st`Each line gives the code, the edge type, the section or requirement it points at, and the properties. Edges written in the docs are not listed; query those with ${st.cmd('tg cypher')}.`,
  seeAlso: [{ type: 'command', target: ['cypher'] }, { type: 'command', target: ['refs'] }, { type: 'command', target: ['ontology'] }],
  flags: {
    json: jsonFlag('minify'),
    type: { kind: 'string', placeholder: 'type', description: st`only edges of this type, such as ${st.edge('implements')}, without the minus sign of a negative edge; plain links have the type ${st.edge('references')}` },
    to: { kind: 'string', placeholder: 'section', complete: 'section', description: 'only edges whose target, as printed, contains this text, in any case' },
    file: { kind: 'string', placeholder: 'path', complete: 'file', description: 'only edges written in files under this path' },
  },
  exitCodes: {
    [EXIT_OK]: 'edges listed',
    [EXIT_FINDINGS]: 'no edge matches',
    [EXIT_ERROR]: 'usage error',
  },
  run(ctx, _args, flags) {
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
    const index = project.index();
    const specs = project.specIndex();
    const resolveTarget = (t: string): string => {
      if (!isSpecTarget(t)) return index.resolveRef(t).resolved;
      const r = specs?.resolve(t);
      return r?.kind === 'requirement' ? r.requirement.id : r?.kind === 'scenario' ? r.scenario.id : t;
    };
    const type = flags.get('type');
    const to = flags.get('to');
    const file = flags.get('file');
    const rows = project.annotations().annotations.flatMap((a) =>
      a.edges.map((e) => ({
        type: e.type,
        sign: e.sign,
        source: `${a.file}${a.source.kind === 'symbol' ? `#${a.source.symbolPath}` : ''}`,
        line: a.line,
        target: resolveTarget(e.target),
        props: e.props,
        kind: a.kind,
      })),
    );
    const out = rows.filter((r) => (typeof type !== 'string' || r.type === type) && (typeof to !== 'string' || r.target.toLowerCase().includes(to.toLowerCase())) && (typeof file !== 'string' || r.source.startsWith(file)));
    if (ctx.json) {
      ctx.out(`${toJson(out, ctx.jsonFormat)}\n`);
      return out.length ? EXIT_OK : EXIT_FINDINGS;
    }
    if (!out.length) {
      ctx.out('No edges found.\n');
      return EXIT_FINDINGS;
    }
    ctx.out(`${out.map((r) => `${r.source}:${r.line}  ${r.sign < 0 ? '-' : ''}${r.type}  [[${r.target}]]${Object.keys(r.props).length ? ` ${JSON.stringify(r.props)}` : ''}`).join('\n')}\n`);
    return EXIT_OK;
  },
});

register(cypher, edges);
