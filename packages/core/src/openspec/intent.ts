import type { Annotation } from '../code/annotations.js';
import type { LatIndex } from '../latmd/index.js';
import { isSpecTarget, type SpecIndex } from './index.js';
import type { TraceDoc } from './trace.js';

/** A docs section that belongs to a requirement, with how that was found. */
export interface IntentSection {
  /** Section id. */
  id: string;
  /** The section itself links to the requirement or to one of its scenarios. */
  direct: boolean;
  /** Declarations with an `implements` edge to both, in file order. */
  code: { file: string; line: number; symbol: string }[];
}

export interface RequirementIntent {
  /** Direct links first, then those found through more code. */
  sections: IntentSection[];
  /** Docs files whose frontmatter names the requirement. */
  files: string[];
  /** Docs files whose frontmatter names only the requirement's whole group. */
  groupFiles: string[];
}

/**
 * The design intent of every requirement, by requirement id: docs sections that link to it, sections implemented by
 * the same declaration, and docs files that name it in their frontmatter. The shared declaration is a finding and not
 * an edge anyone wrote, so it stays out of the graph and names the code it comes from. Negative edges are ignored.
 */
// @tg: implements:: [[openspec:explorer#Design intent links]]
// @tg: implements:: [[explorer#Intent found through shared code]]
// @lat: [[explorer#Intent found through shared code]]
export function designIntent(specs: SpecIndex, index: LatIndex, annotations: Annotation[], docs: TraceDoc[]): Map<string, RequirementIntent> {
  const out = new Map<string, RequirementIntent>(specs.requirements().map((r) => [r.id, { sections: [], files: [], groupFiles: [] }]));
  const byPair = new Map<string, IntentSection>();
  const sectionOf = (requirement: string, id: string): IntentSection => {
    const key = `${requirement}\n${id}`;
    let s = byPair.get(key);
    if (!s) {
      s = { id, direct: false, code: [] };
      byPair.set(key, s);
      out.get(requirement)!.sections.push(s);
    }
    return s;
  };
  const requirementOf = (target: string): string | null => {
    const r = specs.resolve(target);
    return r.kind === 'missing' ? null : r.requirement.id;
  };

  for (const ref of index.refs()) {
    if (!ref.fromSection || !isSpecTarget(ref.target)) continue;
    const requirement = requirementOf(ref.target);
    if (requirement) sectionOf(requirement, index.section(ref.fromSection)?.id ?? ref.fromSection).direct = true;
  }

  const declarations = new Map<string, { file: string; line: number; symbol: string; requirements: Set<string>; sections: Set<string> }>();
  for (const a of annotations) {
    if (a.kind !== 'tg' || a.source.kind !== 'symbol') continue;
    const key = `${a.file}\n${a.source.symbolPath}\n${a.source.line}`;
    for (const e of a.edges) {
      if (e.type !== 'implements' || e.sign < 0) continue;
      const spec = isSpecTarget(e.target);
      const hit = spec ? requirementOf(e.target) : sectionTarget(index, e.target);
      if (!hit) continue;
      let d = declarations.get(key);
      if (!d) declarations.set(key, (d = { file: a.file, line: a.source.line, symbol: a.source.symbolPath, requirements: new Set(), sections: new Set() }));
      (spec ? d.requirements : d.sections).add(hit);
    }
  }
  for (const { requirements, sections, ...at } of declarations.values()) {
    for (const r of requirements) for (const s of sections) sectionOf(r, s).code.push(at);
  }

  for (const d of docs) {
    for (const entry of d.openspec) {
      const whole = !entry.includes('#') && !/^adr:/i.test(entry);
      for (const r of specs.entries(entry)) {
        const list = out.get(r.id)![whole ? 'groupFiles' : 'files'];
        if (!list.includes(d.file)) list.push(d.file);
      }
    }
  }
  for (const i of out.values()) i.sections.sort((a, b) => Number(b.direct) - Number(a.direct) || b.code.length - a.code.length || a.id.localeCompare(b.id));
  return out;
}

/** The section a link reaches; an element's address gives the section that holds it. */
function sectionTarget(index: LatIndex, target: string): string | null {
  const r = index.resolve(target);
  if (r.kind === 'section') return r.id;
  if (r.kind !== 'element') return null;
  return index.sections().filter((s) => s.filePath === r.file && s.startLine <= r.element.line).sort((a, b) => b.startLine - a.startLine)[0]?.id ?? null;
}
