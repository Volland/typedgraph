import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { RoleConfig } from '@typedgraph/core';
import { CONFIG_FILE } from './config.mjs';
import { NoLatDir, Project } from './project.mjs';
import { ProjectRoles, RoleInputError, type RoleLens } from './roles.mjs';
import { walkProject } from './walk.mjs';

/** A project as a role reads it now. */
export interface RoleReading {
  project: Project;
  lens: RoleLens;
}

/**
 * The role an MCP server was started with. Its definition stays as it was at the start; docs and code are read as they
 * are at each call. The graph is kept between calls and built again only when a file it depends on changed.
 */
// @tg: implements:: [[openspec:tg-agent-integration#Role server start]]
export class RoleScope {
  /** How many times the graph was built, for tests. */
  builds = 0;
  private reading: { stamp: string; files: ReadonlySet<string>; result: RoleReading | Error } | null = null;

  constructor(
    readonly root: string,
    readonly name: string,
    readonly role: RoleConfig,
  ) {}

  /** The project and the role's view of it. Throws, with no content, while the role cannot be used. */
  current(): RoleReading {
    if (this.reading && this.stamp(this.reading.files) !== this.reading.stamp) this.reading = null;
    if (!this.reading) {
      this.builds++;
      const before = this.stamp(new Set());
      let result: RoleReading | Error;
      let files: ReadonlySet<string> = new Set();
      try {
        const project = new Project(this.root);
        try {
          result = { project, lens: new ProjectRoles(project).lens(this.name, this.role) };
        } finally {
          files = project.filesRead();
        }
      } catch (e) {
        if (!(e instanceof RoleInputError) && !(e instanceof NoLatDir)) throw e;
        result = e;
      }
      // A file saved while the graph was built may be in it only in part, so this view is not kept.
      const kept = this.stamp(new Set()) === before;
      this.reading = { stamp: kept ? this.stamp(files) : '', files, result };
    }
    if (this.reading.result instanceof Error) throw this.reading.result;
    // A file first read by an earlier call, such as an ignored one that a section links to, is not in the stamp.
    this.reading.result.project.keepTexts(this.reading.files);
    return this.reading.result;
  }

  /** Path, size and modification time of every file of the project, and of those read from folders the walk leaves out. */
  private stamp(read: ReadonlySet<string>): string {
    let project: string[] = [];
    try {
      const p = new Project(this.root);
      project = [...p.latEntries().map((e) => `${p.latDirName}/${e}`), ...p.specPaths(), ...p.noteFiles(), ...p.sourceFiles()];
    } catch (e) {
      if (!(e instanceof NoLatDir)) throw e;
    }
    return [...new Set([...walkProject(this.root), ...project, ...read, CONFIG_FILE])].sort().map((f) => {
      try {
        const s = statSync(join(this.root, f));
        return `${f}\0${s.size}\0${s.mtimeMs}`;
      } catch {
        return `${f}\0-`;
      }
    }).join('\n');
  }
}

/** The scope to serve a role with. Throws a `RoleInputError` for a role that is unknown, broken or has no `select`. */
// @tg: implements:: [[openspec:tg-agent-integration#Role server start]]
export function servedRole(root: string, name: string): RoleScope {
  const role = ProjectRoles.find(new Project(root), name);
  if (!role.select) throw new RoleInputError(`role "${name}" has no "select": a role needs one to be served, since hiding alone did not make reviews better. tg role show works for it`);
  const scope = new RoleScope(root, name, role);
  scope.current();
  return scope;
}
