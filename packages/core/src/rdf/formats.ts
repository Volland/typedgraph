import { Parser } from 'n3';
import { BUILTIN_PREFIXES } from '../schema/schema.js';

const { rdf: RDF, rdfs: RDFS, owl: OWL, sh: SH } = BUILTIN_PREFIXES as Record<'rdf' | 'rdfs' | 'owl' | 'sh', string>;

/**
 * Which schema languages a Turtle file uses: SHACL when it has a node shape as `importShacl` finds one, OWL when it
 * declares an OWL or RDFS term. A file can use both, or neither. Throws on invalid Turtle, like the imports.
 */
// @tg: implements:: [[rdf#Commands]]
// @lat: [[rdf#Commands]]
// @tg: implements:: [[openspec:shacl-interop#Import format must match the file]]
export function schemaFormats(turtle: string): { shacl: boolean; owl: boolean } {
  const found = { shacl: false, owl: false };
  for (const { predicate, object } of new Parser().parse(turtle)) {
    if (predicate.value === `${SH}targetClass` || predicate.value === `${SH}property`) found.shacl = true;
    if (predicate.value !== `${RDF}type`) continue;
    if (object.value === `${SH}NodeShape`) found.shacl = true;
    if (object.value.startsWith(OWL) || object.value === `${RDFS}Class` || object.value === `${RDF}Property`) found.owl = true;
  }
  return found;
}
