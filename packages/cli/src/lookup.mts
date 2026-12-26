import { isSpecTarget, type FindMatch, type SpecRequirement, type SpecScenario } from '@typedgraph/core';
import type { Project } from './project.mjs';
import type { HiddenMatch, RoleLens } from './roles.mjs';
import { suggestName } from './suggest-name.mjs';

/** The one section a query names, the hidden ones it names instead, or neither with what a role says about hidden matches. */
export type Pick = { match: FindMatch } | { hidden: string[] } | { none: HiddenMatch[] };

/** How sure a match is: by id or file, by name or path, or only similar. */
const tierOf = (m: FindMatch): number => (/^(?:exact match|file stem)/.test(m.reason) ? 0 : m.reason.startsWith('fuzzy') ? 2 : 1);

/** The best section for a query. Behind a role a hidden section wins only when it is named more exactly than any visible one. */
export function pickSection(project: Project, lens: RoleLens | null, query: string): Pick {
  const index = project.index();
  const match = index.find(query, lens ? (s) => lens.sees(s.id) : undefined)[0];
  if (!lens) return match ? { match } : { none: [] };
  const hidden = index.find(query).filter((m) => lens.label(m.section.id) !== null && !lens.sees(m.section.id));
  const best = Math.min(2, ...hidden.map(tierOf));
  if (match && tierOf(match) <= best) return { match };
  return best < 2 ? { hidden: hidden.filter((m) => tierOf(m) === best).map((m) => m.section.id) } : { none: lens.matches(hidden.map((m) => m.section.id)) };
}

/** A requirement, or one of its scenarios. */
export interface SpecEntry {
  id: string;
  name: string;
  file: string;
  startLine: number;
  requirement: SpecRequirement;
  scenario: SpecScenario | null;
}

const entryOf = (requirement: SpecRequirement, scenario: SpecScenario | null): SpecEntry => {
  const { id, name, file, line } = scenario ?? requirement;
  return { id, name, file, startLine: line, requirement, scenario };
};

/** Every requirement, each followed by its scenarios. */
export function specEntries(project: Project): SpecEntry[] {
  return (project.specIndex()?.requirements() ?? []).flatMap((r) => [entryOf(r, null), ...r.scenarios.map((s) => entryOf(r, s))]);
}

/** The last line of an entry, and its first paragraph (the steps, for a scenario) as the reader may see it. */
export function describeSpec(project: Project, lens: RoleLens | null, e: SpecEntry): { endLine: number; summary: string } {
  const lines = project.specIndex()?.source(e.id)?.lines ?? [];
  const steps = () => (lens ? (lens.text(e.id) ?? '').split('\n') : lines.map((l) => l.text)).slice(1).join('\n').trim();
  return { endLine: lines[lines.length - 1]?.line ?? e.startLine, summary: e.scenario ? steps() : lens ? lens.lead(e.id, e.requirement.text) : e.requirement.text };
}

/** The requirement or scenario a spec id names, or null. */
export function specById(project: Project, query: string): SpecEntry | null {
  const r = isSpecTarget(query) ? project.specIndex()?.resolve(query) : undefined;
  return r?.kind === 'scenario' ? entryOf(r.requirement, r.scenario) : r?.kind === 'requirement' ? entryOf(r.requirement, null) : null;
}

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Requirements and scenarios by id or by name; with `partial` also those whose name holds the query, when none is equal. */
// @tg: implements:: [[openspec:tg-check#Spec ids in locate and section]]
export function findSpecs(project: Project, query: string, partial: boolean): { entry: SpecEntry; reason: string }[] {
  if (isSpecTarget(query)) {
    const entry = specById(project, query);
    return entry ? [{ entry, reason: 'exact match' }] : [];
  }
  const q = norm(query);
  const all = specEntries(project);
  const names = (e: SpecEntry) => [e.name, ...((e.scenario ?? e.requirement).aliases ?? [])].map(norm);
  const same = all.filter((e) => names(e).includes(q));
  if (same.length || !partial || q.length < 3) return same.map((entry) => ({ entry, reason: 'name match' }));
  return all.filter((e) => names(e).some((n) => n.includes(q))).map((entry) => ({ entry, reason: 'name contains the query' }));
}

/** Why a spec id reaches nothing, with the nearest one. Behind a role the answer is the same for a silently hidden id. */
export function unknownSpec(project: Project, lens: RoleLens | null, query: string): string {
  if (lens) {
    const near = suggestName(query, specEntries(project).filter((e) => lens.sees(e.id)).map((e) => e.id));
    return `No requirement or scenario "${query}"${near ? `; did you mean "${near}"?` : ''}`;
  }
  const r = project.specIndex()?.resolve(query);
  const why = r?.kind === 'missing' ? r : { message: 'no specs in this project', suggestion: null };
  return `No requirement or scenario "${query}": ${why.message}${why.suggestion ? `; did you mean "${why.suggestion}"?` : ''}`;
}
