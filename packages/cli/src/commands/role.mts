import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseMarker, TG_CONFIG_PATH } from '@typedgraph/core';
import { AGENT_GROUP, command, EXIT_ERROR, EXIT_FINDINGS, EXIT_OK, jsonFlag, register, toJson, type Ctx } from '../cli.mjs';
import { st } from '../cli/styling.mjs';
import { unifiedDiff } from '../diff.mjs';
import { NoLatDir, Project } from '../project.mjs';
import { agentFile, agentPath, CLAUDE_CODE_VERSION, isGenerated } from '../role-agent.mjs';
import { servedRole } from '../role-scope.mjs';
import { contentMarkdown, declaredRoles, ProjectRoles, reviewSubject, RoleInputError, unknownRole, type RoleNode, type RoleView } from '../roles.mjs';

const NOT_ACCESS_CONTROL = 'A role focuses its reader and is not access control: whoever can open the files can read what it hides.';

/** Run `task` on the project, turning a missing docs folder and an unusable role, marker or change into exit 2. */
function onProject(ctx: Ctx, task: (project: Project) => number): number {
  try {
    return task(new Project(ctx.root));
  } catch (e) {
    if (!(e instanceof NoLatDir) && !(e instanceof RoleInputError)) throw e;
    ctx.err(`${e.message}\n`);
    return EXIT_ERROR;
  }
}

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;

function countsOf(v: RoleView) {
  const of = (kind: RoleNode['kind']) => v.visible.filter((n) => n.kind === kind).length;
  return { sections: of('section'), requirements: of('requirement'), scenarios: of('scenario'), notes: of('note') };
}

function countsText(v: RoleView): string {
  const c = countsOf(v);
  return [plural(c.sections, 'section'), plural(c.requirements, 'requirement'), plural(c.scenarios, 'scenario'), ...(c.notes ? [plural(c.notes, 'note')] : [])].join(', ');
}

const sizeText = (v: RoleView): string => `about ${v.tokens} tokens, budget ${v.budget}`;

// @tg: implements:: [[openspec:tg-roles#Role listing]]
const list = command({
  name: 'list',
  summary: 'List the roles of the project with what each sees and its estimated size against its budget',
  flags: { json: jsonFlag('pretty') },
  exitCodes: {
    [EXIT_OK]: 'roles listed, or none declared',
    [EXIT_FINDINGS]: 'a role is broken; the others are listed',
    [EXIT_ERROR]: st`usage error, no docs folder, or ${st.loc(TG_CONFIG_PATH)} cannot be read`,
  },
  run: (ctx) => onProject(ctx, (project) => {
    const { names, roles, errors } = declaredRoles(project);
    if (!names.length) {
      ctx.out(ctx.json ? `${toJson({ roles: [] }, ctx.jsonFormat)}\n` : `No roles are declared in ${TG_CONFIG_PATH}.\n`);
      return EXIT_OK;
    }
    const evaluate = roles.size ? new ProjectRoles(project) : null;
    const rows = names.map((name): { name: string; view: RoleView | null; error: string | null } => {
      const role = roles.get(name);
      if (!role) return { name, view: null, error: errors.get(name)! };
      try {
        return { name, view: evaluate!.view(name, role), error: null };
      } catch (e) {
        if (e instanceof RoleInputError) return { name, view: null, error: e.message };
        throw e;
      }
    });
    if (ctx.json) ctx.out(`${toJson({ roles: rows.map(({ name, view, error }) => (view ? { name, purpose: view.purpose, ...countsOf(view), tokens: view.tokens, budget: view.budget, error: null } : { name, error })) }, ctx.jsonFormat)}\n`);
    else {
      for (const { name, view, error } of rows) {
        if (!view) ctx.out(`${ctx.fmt.header(name)}  ${ctx.fmt.error('broken')}: ${error}\n`);
        else ctx.out(`${ctx.fmt.header(name)}  ${view.purpose}\n  sees ${countsText(view)}; ${sizeText(view)}${view.tokens > view.budget ? ` ${ctx.fmt.warning('(over budget)')}` : ''}\n`);
      }
    }
    return rows.some((r) => r.error !== null) ? EXIT_FINDINGS : EXIT_OK;
  }),
});

/** What a role sees and hides, as `tg role show` prints it. */
function preview(ctx: Ctx, v: RoleView): string {
  const { fmt } = ctx;
  const groups = new Map<string, RoleNode[]>();
  for (const n of v.visible) groups.set(n.type, [...(groups.get(n.type) ?? []), n]);
  const hidden = Object.entries(v.hidden).sort(([a], [b]) => a.localeCompare(b));
  const how = { title: 'shown as type and title, excluded ones as markers', marker: 'shown as markers', silent: 'not shown at all' }[v.outside] ?? v.outside;
  return `${[
    `${fmt.header(`Role ${v.name}`)}: ${v.purpose}`,
    `Sees ${countsText(v)}; ${sizeText(v)}`,
    ...(v.tokens > v.budget ? [fmt.warning('Larger than its budget: narrow select, or exclude folders or types.')] : []),
    ...[...groups].sort(([a], [b]) => a.localeCompare(b)).flatMap(([type, nodes]) => ['', `${fmt.nodeType(type)} (${nodes.length})`, ...nodes.map((n) => `  ${n.id}`)]),
    '',
    ...(hidden.length ? [`Hidden, ${how}:`, ...hidden.map(([type, n]) => `  ${fmt.nodeTypeRef(type)}: ${n}`)] : ['Hides nothing.']),
    '',
    fmt.instructions(NOT_ACCESS_CONTROL),
  ].join('\n')}\n`;
}

// @tg: implements:: [[openspec:tg-roles#Role preview]] {reviewed: "fp:191915507a52"}
const show = command({
  name: 'show',
  summary: st`Show what a role sees and hides by type, or with ${st.flag('--content')} the text itself`,
  args: [{ name: 'name', kind: 'string', required: true, description: st`a role of ${st.loc(TG_CONFIG_PATH)}` }],
  flags: {
    json: jsonFlag('pretty'),
    content: { kind: 'bool', description: 'print the whole text the role sees, with links to hidden content redacted' },
    subject: { kind: 'string', placeholder: 'change', description: st`with ${st.flag('--content')}, add the files of this active OpenSpec change as the draft under review, never redacted` },
  },
  exitCodes: {
    [EXIT_OK]: 'role shown, whether or not it fits its budget',
    [EXIT_ERROR]: st`usage error, no docs folder, ${st.loc(TG_CONFIG_PATH)} cannot be read, an unknown or broken role, or a change that is not active`,
  },
  run: (ctx, args, flags) => {
    const [name] = args;
    if (!name || args.length > 1) {
      ctx.err('usage: tg role show <name> [--content [--subject <change>]]\n');
      return EXIT_ERROR;
    }
    const change = flags.get('subject');
    const content = flags.get('content');
    if (change !== undefined && !content) {
      ctx.err('--subject needs --content\n');
      return EXIT_ERROR;
    }
    return onProject(ctx, (project) => {
      const role = ProjectRoles.find(project, name);
      const subject = change === undefined ? null : reviewSubject(project, change);
      const view = new ProjectRoles(project).view(name, role, change);
      const { name: _name, purpose, outside, budget, visible, hidden, items, tokens } = view;
      if (!ctx.json) ctx.out(content ? contentMarkdown(view, subject) : preview(ctx, view));
      else ctx.out(`${toJson({ name, purpose, outside, tokens, budget, overBudget: tokens > budget, ...(content ? { items } : { ...countsOf(view), visible }), hidden, ...(subject ? { subject } : {}) }, ctx.jsonFormat)}\n`);
      return EXIT_OK;
    });
  },
});

// @tg: implements:: [[openspec:tg-roles#Marker resolution]] {reviewed: "fp:74e35cf7f480"}
const resolve = command({
  name: 'resolve',
  summary: 'Print the id, type, file and line of what a hidden marker stands for',
  args: [{ name: 'marker', kind: 'string', required: true, description: st`a marker an agent behind a role cites, such as ${st.value('hidden:reviewer/3f9a2c1b')}` }],
  flags: { json: jsonFlag('pretty') },
  exitCodes: {
    [EXIT_OK]: 'marker resolved',
    [EXIT_FINDINGS]: 'the marker stands for nothing in the project now',
    [EXIT_ERROR]: st`usage error, not a marker, no docs folder, or ${st.loc(TG_CONFIG_PATH)} cannot be read`,
  },
  run: (ctx, args) => {
    const parsed = args.length === 1 ? parseMarker(args[0]!) : null;
    if (!parsed) {
      ctx.err('usage: tg role resolve <marker>, such as hidden:reviewer/3f9a2c1b\n');
      return EXIT_ERROR;
    }
    return onProject(ctx, (project) => {
      const { names } = declaredRoles(project);
      const nodes = new ProjectRoles(project).marked(parsed.role, parsed.marker).map(({ id, type, file, line }) => ({ id, type, file, line }));
      if (ctx.json) ctx.out(`${toJson({ marker: parsed.marker, nodes }, ctx.jsonFormat)}\n`);
      else if (nodes.length) ctx.out(nodes.map((n) => `${n.id}  (${n.type})${n.file ? `  ${n.file}${n.line ? `:${n.line}` : ''}` : ''}\n`).join(''));
      // The role is part of what a marker is made from, so a wrong name finds nothing. A removed role's old markers still resolve.
      if (!nodes.length) ctx.err(`${parsed.marker} stands for nothing in the project now; ${names.includes(parsed.role) ? 'the section may have been renamed or removed' : unknownRole(parsed.role, names)}\n`);
      return nodes.length ? EXIT_OK : EXIT_FINDINGS;
    });
  },
});

// @tg: implements:: [[openspec:tg-agent-integration#Role agent file]] {reviewed: "fp:abab9a5647b7"}
const agent = command({
  name: 'agent',
  summary: 'Print a Claude Code agent that reads the project only through a role, for reviews by a subagent',
  args: [{ name: 'name', kind: 'string', required: true, description: st`a role of ${st.loc(TG_CONFIG_PATH)} with a ${st.value('select')}` }],
  flags: { write: { kind: 'bool', description: st`write it to ${st.loc('.claude/agents/tg-<name>.md')}, unless that file was changed by hand` } },
  exitCodes: {
    [EXIT_OK]: 'agent file printed or written',
    [EXIT_FINDINGS]: 'the file there was not written by tg, or was changed since; the difference is shown and the file kept',
    [EXIT_ERROR]: st`usage error, or a role that is unknown, broken or has no ${st.value('select')}`,
  },
  run: (ctx, args, flags) => {
    const [name] = args;
    if (!name || args.length > 1) {
      ctx.err('usage: tg role agent <name> [--write]\n');
      return EXIT_ERROR;
    }
    return onProject(ctx, () => {
      const text = agentFile(servedRole(ctx.root, name));
      const notes = `Claude Code ${CLAUDE_CODE_VERSION} or later is needed, and the folder must be trusted: elsewhere the agent runs without its tg tools and without the guard.\n${NOT_ACCESS_CONTROL}\n`;
      if (!flags.get('write')) {
        ctx.out(text);
        ctx.err(notes);
        return EXIT_OK;
      }
      const path = agentPath(name);
      let before: string | null = null;
      try {
        before = readFileSync(join(ctx.root, path), 'utf8');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      if (before !== null && before !== text && !isGenerated(before)) {
        ctx.out(unifiedDiff(path, before, text, ctx.fmt));
        ctx.err(`${path} was not written by tg or was changed since, so it is kept. Move it away to write the generated one.\n`);
        return EXIT_FINDINGS;
      }
      mkdirSync(dirname(join(ctx.root, path)), { recursive: true });
      writeFileSync(join(ctx.root, path), text);
      ctx.out(`Wrote ${path}\n`);
      ctx.err(notes);
      return EXIT_OK;
    });
  },
});

export const role = command({
  name: 'role',
  group: AGENT_GROUP,
  summary: st`List and preview the roles of ${st.loc(TG_CONFIG_PATH)}: what each kind of agent or person that reads the graph sees`,
  description: st`A role is declared under ${st.prop('roles')} in ${st.loc(TG_CONFIG_PATH)}; ${st.cmd('tg init')} can add the default ones. An agent uses one through ${st.cmd('tg mcp --role')}.`,
  seeAlso: [{ type: 'command', target: ['init'] }, { type: 'command', target: ['mcp'] }, { type: 'topic', target: ['config-file'] }],
  subCommands: { list, show, resolve, agent },
});

register(role);
