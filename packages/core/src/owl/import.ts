import { Parser, type Quad, type Term } from 'n3';
import { BUILTIN_PREFIXES, DEFAULT_BASE_IRI, readElementDeclarations, readSectionDeclarations, type EdgeRule, type PropertyKind, type PropertySchema } from '../schema/schema.js';
import { cmp, compact } from '../rdf/turtle.js';
import type { ImportedEdgeType, ImportedType } from '../shacl/import.js';
import { literalValue, parseJson } from '../shacl/import.js';
import { DATATYPE_KIND, localName, RDF } from '../shacl/vocab.js';
import { OWL, RDFS, TGS, XSD } from './vocab.js';

export interface OwlImportOptions {
  /** Base IRI that names declarations without a `uri` (default `urn:tgs:`). */
  base?: string;
}

/** What the OWL import could not map to TGS, and why. */
export type OwlImportLossCode =
  | 'owl-ambiguous-description'
  | 'owl-invalid-annotation'
  | 'owl-inverse-declaration'
  | 'owl-name-conflict'
  | 'owl-open-edges'
  | 'owl-role-conflict'
  | 'owl-some-values'
  | 'owl-unknown-datatype'
  | 'owl-unplaced-property'
  | 'owl-unsupported';

export interface OwlImportLoss {
  code: OwlImportLossCode;
  /** The type, property, edge type or term the loss is about, by name or CURIE. */
  subject: string;
  message: string;
}

/** Declarations read from an OWL ontology, before they are placed into notes by `planImport`. */
export interface OwlImport {
  types: ImportedType[];
  edgeTypes: ImportedEdgeType[];
  /** Prefixes declared in the Turtle file that are not built in. */
  prefixes: Record<string, string>;
  /** Sorted by code, then subject. */
  losses: OwlImportLoss[];
}

type Role = 'class' | 'object' | 'datatype' | 'annotation';
const ROLE_RANK: Record<Role, number> = { class: 0, object: 1, datatype: 2, annotation: 3 };
const DECLARATION: Record<string, Role> = {
  [`${OWL}Class`]: 'class',
  [`${RDFS}Class`]: 'class',
  [`${OWL}ObjectProperty`]: 'object',
  [`${OWL}DatatypeProperty`]: 'datatype',
  [`${OWL}AnnotationProperty`]: 'annotation',
};
/** Datatypes OWL 2 adds to XSD, read like their XSD counterparts. */
const OWL_DATATYPE_KIND: Record<string, PropertyKind> = { [`${OWL}real`]: 'number', [`${OWL}rational`]: 'number', [`${RDFS}Literal`]: 'text', [`${RDF}PlainLiteral`]: 'text' };
/** Vocabularies whose terms are never schema terms. */
const RESERVED = [RDF, RDFS, OWL, XSD, BUILTIN_PREFIXES.sh!, TGS];

const P = {
  type: `${RDF}type`,
  label: `${RDFS}label`,
  comment: `${RDFS}comment`,
  isDefinedBy: `${RDFS}isDefinedBy`,
  subClassOf: `${RDFS}subClassOf`,
  domain: `${RDFS}domain`,
  range: `${RDFS}range`,
  inverseOf: `${OWL}inverseOf`,
  unionOf: `${OWL}unionOf`,
  oneOf: `${OWL}oneOf`,
  onProperty: `${OWL}onProperty`,
  note: `${TGS}note`,
  kind: `${TGS}kind`,
  edgeType: `${TGS}edgeType`,
  visualization: `${TGS}visualization`,
};

/** Predicates the import reads on a class, besides restrictions; anything else is a loss. */
const CLASS_KNOWN = new Set([P.type, P.label, P.comment, P.isDefinedBy, P.subClassOf, P.note, P.visualization, ...['template', 'templateBody', 'sections', 'elements', 'alias', 'abstract', 'edgesClosed'].map((t) => `${TGS}${t}`)]);
const PROPERTY_KNOWN = new Set([P.type, P.label, P.comment, P.isDefinedBy, P.domain, P.range, P.inverseOf, P.note, P.kind, P.edgeType, P.visualization]);
const RESTRICTION_KNOWN = new Set([P.type, P.onProperty, ...['minCardinality', 'maxCardinality', 'cardinality', 'allValuesFrom', 'someValuesFrom'].map((t) => `${OWL}${t}`)]);
/** Property characteristics TGS has no counterpart for. FunctionalProperty and SymmetricProperty are read. */
const PROPERTY_TYPES_READ = new Set([`${OWL}ObjectProperty`, `${OWL}DatatypeProperty`, `${OWL}AnnotationProperty`, `${OWL}FunctionalProperty`, `${OWL}SymmetricProperty`, `${RDF}Property`]);

const key = (t: Term) => (t.termType === 'BlankNode' ? `_:${t.value}` : t.value);

/**
 * Read an OWL 2 ontology in Turtle into TGS declarations, with a report of
 * what TGS cannot express. It reverses the OWL export (TGS section 14), so an
 * exported ontology reads back into the schema it came from, and it reads the
 * global `rdfs:domain`, `rdfs:range` and `owl:FunctionalProperty` axioms of
 * ontologies written by hand or in other tools.
 */
// @tg: implements:: [[owl#Import]] {since: "2026-12-11"}
// @lat: [[owl#Import]]
// @tg: implements:: [[openspec:owl-import#Class and property mapping]]
// @tg: implements:: [[openspec:owl-import#Edge mapping]]
// @tg: implements:: [[openspec:owl-import#Round trip with the OWL export]]
// @tg: implements:: [[openspec:owl-import#Import loss report]]
// @tg: implements:: [[openspec:owl-import#Import OWL into schema notes]] {confidence: partial, note: "reading; planImport places the notes"}
// @tg: implements:: [[openspec:tgs-spec#Conformance levels]] {confidence: partial, note: "the OWL importer level"}
export function importOwl(turtle: string, opts: OwlImportOptions = {}): OwlImport {
  const base = opts.base ?? DEFAULT_BASE_IRI;
  const declaredPrefixes: Record<string, string> = {};
  const quads: Quad[] = new Parser().parse(turtle, null, (prefix: string, iri: { value: string }) => {
    declaredPrefixes[prefix] = iri.value;
  });
  const index = new Map<string, Map<string, Term[]>>();
  const subjects: string[] = [];
  for (const q of quads) {
    const s = key(q.subject);
    let preds = index.get(s);
    if (!preds) {
      index.set(s, (preds = new Map()));
      subjects.push(s);
    }
    const list = preds.get(q.predicate.value) ?? [];
    list.push(q.object);
    preds.set(q.predicate.value, list);
  }
  const get = (node: string | Term, pred: string): Term[] => index.get(typeof node === 'string' ? node : key(node))?.get(pred) ?? [];
  const one = (node: string | Term, pred: string): Term | undefined => get(node, pred)[0];
  const has = (node: string, pred: string) => get(node, pred).length > 0;
  const str = (t: Term | undefined) => (t?.termType === 'Literal' ? t.value : null);
  const preds = (node: string) => [...(index.get(node)?.keys() ?? [])];
  const isA = (node: string | Term, cls: string) => get(node, P.type).some((t) => t.value === cls);
  const rdfList = (node: Term | undefined): Term[] => {
    const out: Term[] = [];
    let cur = node;
    while (cur && !(cur.termType === 'NamedNode' && cur.value === `${RDF}nil`) && out.length < 10000) {
      const first = one(cur, `${RDF}first`);
      if (first) out.push(first);
      cur = one(cur, `${RDF}rest`);
    }
    return out;
  };

  const userPrefixes: Record<string, string> = {};
  for (const [p, iri] of Object.entries(declaredPrefixes)) if (p && BUILTIN_PREFIXES[p] !== iri && iri !== base && !RESERVED.includes(iri)) userPrefixes[p] = iri;
  const allPrefixes = { ...BUILTIN_PREFIXES, ...userPrefixes };
  // Reports name terms by the file's own prefixes, its default prefix included.
  const displayPrefixes = { ...allPrefixes, ...declaredPrefixes };
  const short = (iri: string) => {
    const c = compact(iri, base, displayPrefixes);
    return c.startsWith('<') ? iri : c;
  };
  const uriFor = (iri: string, name: string): string | null => {
    if (iri === base + encodeURIComponent(name)) return null;
    const c = compact(iri, base, allPrefixes);
    return c.startsWith('<') || c.startsWith(':') ? iri : c;
  };
  const reserved = (iri: string) => RESERVED.some((ns) => iri.startsWith(ns));

  const losses = new Map<string, OwlImportLoss>();
  const lose = (code: OwlImportLossCode, subject: string, message: string) => {
    if (!losses.has(`${code}\0${subject}\0${message}`)) losses.set(`${code}\0${subject}\0${message}`, { code, subject, message });
  };
  const unsupported = (subject: string, what: string) => lose('owl-unsupported', subject, `${what} has no TGS counterpart and is not imported`);

  // Roles: each named term gets one, the strongest it is declared with, as in the export.
  const roles = new Map<string, Role>();
  for (const s of subjects) {
    if (s.startsWith('_:') || reserved(s)) continue;
    const declared = [...new Set(get(s, P.type).map((t) => DECLARATION[t.value]).filter((r): r is Role => !!r))].sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b]);
    if (!declared.length) continue;
    roles.set(s, declared[0]!);
    if (declared.length > 1) lose('owl-role-conflict', short(s), `${short(s)} is declared as ${declared.join(' and ')}; it is read as ${declared[0]}`);
  }

  // An ontology written by a TGS exporter names the schema note of every type and edge type, so only those are
  // declarations; the other classes are targets and endpoints. In any other ontology every class is a type.
  const exported = subjects.some((s) => has(s, P.note));
  const BARE = new Set([P.type, P.label, P.isDefinedBy]);
  const classes = subjects.filter((s) => roles.get(s) === 'class');
  const typeClasses = classes.filter((s) => !exported || has(s, P.note) || preds(s).some((p) => !BARE.has(p)));

  /** A term's name: its one plain `rdfs:label` (the export writes the name there), else its local name. */
  const nameOf = (iri: string): string => {
    const plain = get(iri, P.label).filter((t) => t.termType === 'Literal' && !(t as Term & { language?: string }).language);
    return plain.length === 1 ? plain[0]!.value : localName(iri);
  };
  const classNames = new Map<string, string>();
  const takenTypes = new Map<string, string>();
  for (const c of [...classes].sort(cmp)) {
    const name = nameOf(c);
    const other = takenTypes.get(name);
    if (other && typeClasses.includes(c)) {
      lose('owl-name-conflict', name, `${short(c)} and ${short(other)} are both named ${name}; ${short(c)} is read as ${localName(c)}`);
      classNames.set(c, localName(c));
    } else classNames.set(c, name);
    takenTypes.set(classNames.get(c)!, c);
  }
  const typeName = (iri: string) => classNames.get(iri) ?? localName(iri);

  /** Class names of a named class or a union of named classes; null for owl:Thing; undefined when not mappable. */
  const classList = (t: Term | undefined, where: string, what: string): string[] | null | undefined => {
    if (!t) return null;
    if (t.termType === 'NamedNode') return t.value === `${OWL}Thing` ? null : [typeName(t.value)];
    const union = one(t, P.unionOf);
    if (t.termType === 'BlankNode' && union && preds(key(t)).every((p) => p === P.type || p === P.unionOf)) {
      const members = rdfList(union);
      if (members.every((m) => m.termType === 'NamedNode')) return [...new Set(members.map((m) => typeName(m.value)))];
    }
    unsupported(where, `${what} as a class expression other than a class or a union of classes`);
    return undefined;
  };

  /** A class expression as a comparable string, without reporting anything. */
  const classNamesQuiet = (t: Term | undefined): string => {
    if (!t) return '';
    if (t.termType === 'NamedNode') return t.value;
    const union = one(t, P.unionOf);
    return union ? rdfList(union).map((m) => m.value).sort().join(' ') : key(t);
  };

  // Object properties: link properties (tgs:kind "link"), edge types, inverse names and bare edge names.
  const objects = subjects.filter((s) => roles.get(s) === 'object');
  const isLink = (p: string) => str(one(p, P.kind)) === 'link';
  const edgePropsOf = new Map<string, string[]>();
  for (const s of subjects)
    if (roles.get(s) === 'annotation') for (const e of get(s, P.edgeType)) edgePropsOf.set(e.value, [...(edgePropsOf.get(e.value) ?? []), s]);
  const edgeTypeIris = new Set(
    objects.filter((o) => !isLink(o) && (exported ? has(o, P.note) : has(o, P.domain) || has(o, P.range) || has(o, P.comment) || isA(o, `${OWL}SymmetricProperty`) || edgePropsOf.has(o))),
  );

  // Inverse pairs: the edge type keeps the declaration and the other term becomes its inverse name.
  const inverseOfEdge = new Map<string, string>();
  const inverseTerms = new Set<string>();
  const pairs = new Map<string, [string, string]>();
  for (const s of objects)
    for (const t of get(s, P.inverseOf)) {
      if (t.termType !== 'NamedNode' || roles.get(t.value) !== 'object') {
        unsupported(short(s), 'owl:inverseOf of a term that is not an object property');
        continue;
      }
      const id = [s, t.value].sort(cmp).join('\0');
      if (!pairs.has(id)) pairs.set(id, [s, t.value]);
    }
  for (const [s, o] of [...pairs.values()].sort((a, b) => cmp(a[1], b[1]) || cmp(a[0], b[0]))) {
    const stated = (x: string, y: string) => get(x, P.inverseOf).some((t) => t.value === y);
    let [declared, inverse] = has(s, P.note) !== has(o, P.note) ? (has(s, P.note) ? [s, o] : [o, s]) : stated(o, s) && !stated(s, o) ? [s, o] : stated(s, o) && !stated(o, s) ? [o, s] : [s, o].sort(cmp) as [string, string];
    if (s === o) {
      unsupported(short(s), 'owl:inverseOf itself (use owl:SymmetricProperty)');
      continue;
    }
    if (inverseOfEdge.has(declared) || inverseTerms.has(declared) || inverseTerms.has(inverse) || inverseOfEdge.has(inverse)) {
      lose('owl-inverse-declaration', short(inverse), `${short(inverse)} is a second inverse in a chain of owl:inverseOf statements; only the first pair is kept`);
      continue;
    }
    if (isLink(declared) || isLink(inverse)) {
      unsupported(short(inverse), 'owl:inverseOf of a link property');
      continue;
    }
    edgeTypeIris.add(declared);
    edgeTypeIris.delete(inverse);
    inverseOfEdge.set(declared, inverse);
    inverseTerms.add(inverse);
    const swapped = (p: string, q: string) => !has(inverse, p) || classNamesQuiet(one(inverse, p)) === classNamesQuiet(one(declared, q));
    if (!swapped(P.domain, P.range) || !swapped(P.range, P.domain) || edgePropsOf.has(inverse) || has(inverse, P.note))
      lose('owl-inverse-declaration', short(inverse), `${short(inverse)} is read as the inverse name of ${short(declared)}; its own domain, range, schema note and edge properties are not kept`);
  }

  // Restrictions and their annotations, by class.
  interface PropUse {
    required: boolean;
    single: boolean;
    values: unknown[] | null;
    kind: PropertyKind | null;
  }
  interface RuleUse {
    all: string[] | null | undefined;
    some: string[] | null | undefined;
    hasAll: boolean;
    required: boolean;
    single: boolean;
    description?: string;
  }
  const propUses = new Map<string, Map<string, PropUse>>();
  const ruleUses = new Map<string, Map<string, RuleUse>>();
  const restrictionOn = new Map<string, { cls: string; prop: string }>();
  const intOf = (t: Term | undefined) => (t?.termType === 'Literal' && /^\d+$/.test(t.value) ? Number(t.value) : null);
  const kindOf = (dt: string, where: string): PropertyKind => {
    const k = DATATYPE_KIND[dt] ?? OWL_DATATYPE_KIND[dt];
    if (k) return k;
    lose('owl-unknown-datatype', where, `datatype ${short(dt)} is read as text`);
    return 'text';
  };

  for (const cls of typeClasses) {
    const cname = typeName(cls);
    for (const sup of get(cls, P.subClassOf)) {
      if (sup.termType === 'NamedNode') continue;
      const r = key(sup);
      const on = one(r, P.onProperty);
      if (!isA(r, `${OWL}Restriction`) || !on || on.termType !== 'NamedNode') {
        unsupported(cname, 'rdfs:subClassOf a class expression other than a class or a restriction');
        continue;
      }
      const prop = on.value;
      const role = roles.get(prop);
      const where = `${cname}.${role ? nameOf(prop) : short(prop)}`;
      for (const p of preds(r)) if (!RESTRICTION_KNOWN.has(p)) unsupported(where, `a restriction with ${short(p)}`);
      const min = get(r, `${OWL}minCardinality`).map(intOf);
      const max = get(r, `${OWL}maxCardinality`).map(intOf);
      const exact = get(r, `${OWL}cardinality`).map(intOf);
      for (const n of [...min, ...exact]) if (n === null || n > 1) unsupported(where, `a minimum cardinality of ${n ?? 'a non-integer'}`);
      for (const n of [...max, ...exact]) if (n === null || n !== 1) unsupported(where, `a maximum cardinality of ${n ?? 'a non-integer'}`);
      const required = [...min, ...exact].some((n) => n !== null && n >= 1) || has(r, `${OWL}someValuesFrom`);
      const single = [...max, ...exact].includes(1);
      if (role === 'datatype' || (role === 'object' && isLink(prop))) {
        let uses = propUses.get(cls);
        if (!uses) propUses.set(cls, (uses = new Map()));
        const u = uses.get(prop) ?? { required: false, single: false, values: null, kind: null };
        uses.set(prop, u);
        u.required ||= required;
        u.single ||= single;
        for (const v of [...get(r, `${OWL}allValuesFrom`), ...get(r, `${OWL}someValuesFrom`)]) {
          const oneOf = v.termType === 'BlankNode' ? one(v, P.oneOf) : undefined;
          if (v.termType === 'NamedNode' && role === 'datatype') u.kind = kindOf(v.value, where);
          else if (oneOf && role === 'datatype' && has(r, `${OWL}allValuesFrom`)) u.values = rdfList(oneOf).map(literalValue);
          else unsupported(where, 'a value restriction other than a datatype or a list of values');
        }
        continue;
      }
      if (role !== 'object') {
        unsupported(where, `a restriction on ${short(prop)}, which is not declared as an object or datatype property`);
        continue;
      }
      let uses = ruleUses.get(cls);
      if (!uses) ruleUses.set(cls, (uses = new Map()));
      const u = uses.get(prop) ?? { all: null, some: null, hasAll: false, required: false, single: false };
      uses.set(prop, u);
      u.required ||= required;
      u.single ||= single;
      const all = one(r, `${OWL}allValuesFrom`);
      if (all) {
        u.hasAll = true;
        u.all = classList(all, where, 'owl:allValuesFrom');
      }
      const some = one(r, `${OWL}someValuesFrom`);
      if (some) u.some = classList(some, where, 'owl:someValuesFrom');
      restrictionOn.set(r, { cls, prop });
    }
  }

  // Annotated axioms: a comment on the axiom of a type's edge restriction is that edge's description.
  for (const s of subjects) {
    if (!isA(s, `${OWL}Axiom`)) continue;
    const src = one(s, `${OWL}annotatedSource`);
    const target = one(s, `${OWL}annotatedTarget`);
    const on = target ? restrictionOn.get(key(target)) : undefined;
    const comment = str(one(s, P.comment));
    if (one(s, `${OWL}annotatedProperty`)?.value === P.subClassOf && on && src?.value === on.cls && comment !== null) {
      const u = ruleUses.get(on.cls)!.get(on.prop)!;
      u.description = comment;
      for (const p of preds(s)) if (![P.type, P.comment, `${OWL}annotatedSource`, `${OWL}annotatedProperty`, `${OWL}annotatedTarget`].includes(p)) unsupported(typeName(on.cls), `an annotation ${short(p)} on an axiom`);
    } else unsupported(src?.termType === 'NamedNode' ? short(src.value) : 'ontology', 'an annotated axiom other than the description of an edge restriction');
  }

  const jsonOf = (s: string, pred: string, where: string): Record<string, unknown> | null => {
    const v = str(one(s, pred));
    if (v === null) return null;
    const parsed = parseJson(v, () => lose('owl-invalid-annotation', where, `${short(pred)} is not valid JSON and is ignored`));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  };
  const describedBy = (iri: string, where: string): { description?: string } => {
    const cs = [...new Set(get(iri, P.comment).map((c) => c.value))];
    if (cs.length > 1) lose('owl-ambiguous-description', where, `${where} has ${cs.length} comments; the first is kept as its description`);
    return cs.length ? { description: cs[0]! } : {};
  };
  const reportUnknown = (iri: string, known: Set<string>, where: string) => {
    for (const p of preds(iri)) if (!known.has(p)) unsupported(where, short(p));
    for (const t of get(iri, P.type)) if (!DECLARATION[t.value] && !PROPERTY_TYPES_READ.has(t.value) && t.value !== `${OWL}Restriction`) unsupported(where, `rdf:type ${short(t.value)}`);
  };

  // Frontmatter properties: datatype properties and link properties, owned by their domain and their restrictions.
  const propsOf = new Map<string, { iri: string; prop: PropertySchema }[]>();
  const placed = new Set<string>();
  const typeIris = new Map(typeClasses.map((c) => [typeName(c), c]));
  const propertyIris = subjects.filter((s) => roles.get(s) === 'datatype' || (roles.get(s) === 'object' && isLink(s))).sort(cmp);
  for (const iri of propertyIris) {
    const name = nameOf(iri);
    const where = short(iri);
    reportUnknown(iri, PROPERTY_KNOWN, where);
    if (has(iri, P.edgeType) || has(iri, P.inverseOf) || has(iri, P.note)) unsupported(where, 'an edge type annotation on a frontmatter property');
    const link = roles.get(iri) === 'object';
    const domains = get(iri, P.domain);
    if (domains.length > 1) unsupported(where, 'several rdfs:domain statements (an intersection); the first is used');
    const fromDomain = classList(domains[0], where, 'rdfs:domain') ?? [];
    const owners = new Set<string>();
    for (const n of fromDomain) owners.add(n);
    for (const [cls, uses] of propUses) if (uses.has(iri)) owners.add(typeName(cls));
    const ranges = get(iri, P.range);
    if (ranges.length > 1) unsupported(where, 'several rdfs:range statements; the first is used');
    let kind: PropertyKind = link ? 'link' : 'text';
    if (!link && ranges[0]) {
      if (ranges[0].termType === 'NamedNode') kind = kindOf(ranges[0].value, where);
      else unsupported(where, 'an rdfs:range other than a named datatype');
    }
    if (!link && str(one(iri, P.kind)) === 'list') kind = 'list';
    const noRange = !link && !ranges.length && kind !== 'list';
    const functional = isA(iri, `${OWL}FunctionalProperty`);
    const description = describedBy(iri, where);
    if (!owners.size) {
      lose('owl-unplaced-property', where, `${where} has no rdfs:domain and no class restricts it, so no type declares it`);
      continue;
    }
    for (const owner of [...owners].sort()) {
      const cls = typeIris.get(owner);
      if (!cls) {
        lose('owl-unplaced-property', `${owner}.${name}`, `${owner} is not a type of this ontology, so ${name} is not declared on it`);
        continue;
      }
      const u = propUses.get(cls)?.get(iri);
      const k = u?.kind && kind !== 'list' ? u.kind : kind;
      if (noRange && !u?.kind) lose('owl-unknown-datatype', `${owner}.${name}`, `${where} has no rdfs:range and ${owner} does not restrict its datatype; it is read as text`);
      const list = propsOf.get(cls) ?? [];
      if (list.some((x) => x.prop.name === name)) {
        lose('owl-name-conflict', `${owner}.${name}`, `two properties of ${owner} are named ${name}; ${short(iri)} is left out`);
        continue;
      }
      list.push({ iri, prop: { name, kind: k, default: null, required: !!u?.required, many: k === 'list' || !(u?.single || functional), values: u?.values ?? null, uri: uriFor(iri, name), ...description } });
      propsOf.set(cls, list);
      placed.add(iri);
    }
  }

  // Types.
  const types: ImportedType[] = [];
  for (const cls of typeClasses) {
    const name = typeName(cls);
    reportUnknown(cls, CLASS_KNOWN, name);
    // Properties in the order of their restrictions, as the export writes them, then the rest by IRI.
    const order = [...(propUses.get(cls)?.keys() ?? [])];
    const props = (propsOf.get(cls) ?? []).sort((a, b) => {
      const ia = order.indexOf(a.iri);
      const ib = order.indexOf(b.iri);
      return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib) || cmp(a.iri, b.iri);
    });
    const rules: EdgeRule[] = [];
    for (const [prop, u] of ruleUses.get(cls) ?? []) {
      const ename = nameOf(prop);
      let targets = u.hasAll ? u.all ?? null : null;
      const range = edgeTypeIris.has(prop) ? classList(one(prop, P.range), ename, 'rdfs:range') : null;
      if (u.some !== null && u.some !== undefined && !(range && range.join() === u.some.join())) {
        if (!u.hasAll) lose('owl-some-values', `${name}.${ename}`, `owl:someValuesFrom ${u.some.join(', ')} is read as required, with any target`);
        else if (u.all && u.some.join() !== u.all.join()) lose('owl-some-values', `${name}.${ename}`, `owl:someValuesFrom ${u.some.join(', ')} differs from owl:allValuesFrom; it is read as required`);
      }
      if (targets && !targets.length) targets = null;
      rules.push({ type: ename, targets, many: !u.single && !isA(prop, `${OWL}FunctionalProperty`), required: u.required, ...(u.description ? { description: u.description } : {}) });
    }
    const closed = one(cls, `${TGS}edgesClosed`)?.value === 'true';
    if (!closed && rules.length) {
      // TGS cannot constrain some edges of a type and leave the rest open, so the allow-list keeps every edge
      // type whose domain names this type.
      for (const e of [...edgeTypeIris].sort(cmp))
        if (!ruleUses.get(cls)?.has(e) && (classList(one(e, P.domain), nameOf(e), 'rdfs:domain') ?? []).includes(name)) rules.push({ type: nameOf(e), targets: null, many: true, required: false });
      lose('owl-open-edges', name, `the edge restrictions of ${name} are read as its edges, with the edge types whose domain names it; other edges are no longer allowed on ${name}`);
    }
    const supers = [...new Set(get(cls, P.subClassOf).filter((c) => c.termType === 'NamedNode' && c.value !== `${OWL}Thing`).map((c) => typeName(c.value)))];
    types.push({
      type: name,
      properties: props.map((p) => p.prop),
      edges: closed || rules.length ? rules : null,
      style: jsonOf(cls, P.visualization, name),
      uri: uriFor(cls, name),
      template: str(one(cls, `${TGS}template`)),
      note: str(one(cls, P.note)),
      templateBody: str(one(cls, `${TGS}templateBody`)),
      ...describedBy(cls, name),
      ...(one(cls, `${TGS}abstract`)?.value === 'true' ? { abstract: true } : {}),
      ...nonEmpty('is', supers),
      ...nonEmpty('elements', readElementDeclarations(jsonOf(cls, `${TGS}elements`, name) ?? undefined, (m) => lose('owl-invalid-annotation', name, `tgs:elements: ${m}`))),
      ...nonEmpty('sections', readSectionDeclarations(jsonOf(cls, `${TGS}sections`, name) ?? undefined, (m) => lose('owl-invalid-annotation', name, `tgs:sections: ${m}`))),
      ...nonEmpty('aliases', [...new Set(get(cls, `${TGS}alias`).map((a) => a.value.trim()).filter((a) => a && a !== name))]),
    });
  }

  // Edge properties: annotation properties tied to an edge type with tgs:edgeType.
  const edgeProps = new Map<string, PropertySchema[]>();
  for (const iri of subjects.filter((s) => roles.get(s) === 'annotation').sort(cmp)) {
    const where = short(iri);
    const edges = get(iri, P.edgeType);
    if (!edges.length) {
      unsupported(where, 'an annotation property that is not an edge property (no tgs:edgeType)');
      continue;
    }
    reportUnknown(iri, PROPERTY_KNOWN, where);
    const name = nameOf(iri);
    const range = one(iri, P.range);
    let kind: PropertyKind = range?.termType === 'NamedNode' ? kindOf(range.value, where) : 'text';
    const k = str(one(iri, P.kind));
    if (k === 'list' || k === 'link') kind = k;
    for (const e of edges) {
      if (!edgeTypeIris.has(e.value)) {
        lose('owl-unplaced-property', `${nameOf(e.value)}.${name}`, `${short(e.value)} is not an edge type of this ontology, so edge property ${name} is not declared on it`);
        continue;
      }
      const list = edgeProps.get(e.value) ?? [];
      list.push({ name, kind, default: null, required: false, many: kind === 'list', values: null, uri: uriFor(iri, name), ...describedBy(iri, where) });
      edgeProps.set(e.value, list);
    }
  }

  // Edge types.
  const edgeTypes: ImportedEdgeType[] = [];
  for (const iri of [...edgeTypeIris].sort(cmp)) {
    const name = nameOf(iri);
    reportUnknown(iri, PROPERTY_KNOWN, name);
    for (const p of [P.domain, P.range]) if (get(iri, p).length > 1) unsupported(name, `several ${short(p)} statements (an intersection); the first is used`);
    if (isA(iri, `${OWL}FunctionalProperty`) && ![...ruleUses.values()].some((u) => u.has(iri))) unsupported(name, 'owl:FunctionalProperty on an edge type that no type restricts');
    const inv = inverseOfEdge.get(iri);
    const symmetric = isA(iri, `${OWL}SymmetricProperty`);
    if (symmetric && inv) lose('owl-inverse-declaration', name, `${name} is symmetric and has the inverse ${short(inv)}; the inverse is not kept`);
    const inverseEdge = symmetric
      ? { name, uri: null, style: null }
      : inv
        ? { name: nameOf(inv), uri: uriFor(inv, nameOf(inv)), style: jsonOf(inv, P.visualization, name), ...describedBy(inv, `${name} inverse ${nameOf(inv)}`) }
        : undefined;
    if (inv) for (const p of preds(inv)) if (!PROPERTY_KNOWN.has(p)) unsupported(`${name} inverse ${nameOf(inv)}`, short(p));
    edgeTypes.push({
      type: name,
      from: classList(one(iri, P.domain), name, 'rdfs:domain') ?? null,
      to: classList(one(iri, P.range), name, 'rdfs:range') ?? null,
      properties: edgeProps.get(iri) ?? [],
      uri: uriFor(iri, name),
      style: jsonOf(iri, P.visualization, name),
      note: str(one(iri, P.note)),
      ...describedBy(iri, name),
      ...(inverseEdge ? { inverseEdge } : {}),
    });
  }

  // Bare edge names, the ontology and anything else that was not read.
  for (const s of subjects) {
    if (s.startsWith('_:') || reserved(s)) continue;
    const role = roles.get(s);
    if (role === 'object' && !edgeTypeIris.has(s) && !inverseTerms.has(s) && !placed.has(s) && !isLink(s)) {
      reportUnknown(s, new Set([P.type, P.label, P.isDefinedBy, P.comment]), short(s));
      continue;
    }
    if (role || placed.has(s)) continue;
    if (isA(s, `${OWL}Ontology`)) {
      if (has(s, `${OWL}imports`)) unsupported(short(s), 'owl:imports (imported ontologies are not read)');
      continue;
    }
    if (isA(s, `${OWL}Axiom`)) continue;
    if (isA(s, `${RDFS}Datatype`)) unsupported(short(s), 'a named datatype');
    else if (get(s, P.type).some((t) => roles.get(t.value) === 'class' || t.value === `${OWL}NamedIndividual`)) unsupported(short(s), 'an individual');
    else unsupported(short(s), `an undeclared term with ${preds(s).map(short).join(', ')}`);
  }
  // Statements about blank nodes the import does not reach, such as general class axioms.
  for (const s of subjects) {
    if (!s.startsWith('_:') || isA(s, `${OWL}Axiom`)) continue;
    if (get(s, P.subClassOf).length || get(s, `${OWL}equivalentClass`).length) unsupported('ontology', 'a general class axiom (a class expression as the subject of an axiom)');
  }
  for (const q of quads)
    if (q.predicate.value === P.type && [`${OWL}AllDisjointClasses`, `${OWL}AllDisjointProperties`, `${OWL}AllDifferent`, `${OWL}NegativePropertyAssertion`].includes(q.object.value)) unsupported('ontology', short(q.object.value));

  // Only the prefixes an identifier uses; an ontology declares many for annotations the import does not keep.
  const uris = [...types, ...edgeTypes].flatMap((d) => [d.uri, ...d.properties.map((p) => p.uri), ...('inverseEdge' in d ? [d.inverseEdge?.uri ?? null] : [])]);
  const prefixes = Object.fromEntries(Object.entries(userPrefixes).filter(([p]) => uris.some((u) => u?.startsWith(`${p}:`))));
  const byName = <T extends { type: string }>(a: T, b: T) => cmp(a.type, b.type);
  return {
    types: types.sort(byName),
    edgeTypes: edgeTypes.sort(byName),
    prefixes,
    losses: [...losses.values()].sort((a, b) => cmp(a.code, b.code) || cmp(a.subject, b.subject) || cmp(a.message, b.message)),
  };
}

function nonEmpty<K extends string, T>(k: K, list: T[]): Partial<Record<K, T[]>> {
  return list.length ? ({ [k]: list } as Record<K, T[]>) : {};
}
