import { describe, expect, it } from 'vitest';
import { BuiltinEngine, Graph, schemasFromGraph, validateSchemas, type NoteInput } from '../src/index.js';

function vault(notes: NoteInput[]): Graph {
  const paths = new Set(notes.map((n) => n.path));
  const graph = new Graph((l) => {
    for (const p of paths) if (p === `${l}.md` || p.endsWith(`/${l}.md`)) return p;
    return null;
  });
  for (const n of notes) graph.upsertNote(n);
  graph.setTypeHierarchy(schemasFromGraph(graph, 'Types/').supertypes);
  return graph;
}

const ontology: NoteInput = {
  path: 'Types/Ontology.md',
  text: '',
  frontmatter: {
    tgs: '0.7',
    schemas: {
      LegalEntity: { abstract: true },
      Person: { is: 'LegalEntity' },
      Employee: { is: 'Person' },
      Company: { is: 'LegalEntity', edges: { hasEmployee: { target: 'Person', many: true } } },
    },
    edgeTypes: { worksAt: { from: 'Person', to: 'Company', inverseEdge: 'hasEmployee' } },
  },
};
const note = (path: string, type: string, text = ''): NoteInput => ({ path, text, frontmatter: { type } });

describe('inverse edges on inherited types', () => {
  // @lat: [[tests/inverse-edges#Inverse edges on inherited types]]
  it('accepts a subtype at a declared end when the edge is written with its inverse name', () => {
    const g = vault([ontology, note('Ann.md', 'Employee'), note('Bob.md', 'Person', 'worksAt:: [[Acme]]\n'), note('Acme.md', 'Company', 'hasEmployee:: [[Ann]]\nhasEmployee:: [[Bob]]\n')]);
    const set = schemasFromGraph(g, 'Types/');
    const codes = validateSchemas(g, set).map((d) => d.code);
    expect(codes).not.toContain('wrong-source-type');
    expect(codes).not.toContain('wrong-target-type');
    expect(codes).not.toContain('abstract-type');
    const rows = new BuiltinEngine(g, () => ({ schemas: set })).run('MATCH (p:LegalEntity)-[:worksAt]->(c:Company) RETURN p.title ORDER BY p.title').rows;
    expect(rows).toEqual([['Ann'], ['Bob']]);
  });

  // @lat: [[tests/inverse-edges#Inverse edges on inherited types]]
  it('still reports an end outside the hierarchy, naming the written type', () => {
    const g = vault([ontology, note('Initech.md', 'Company'), note('Acme.md', 'Company', 'hasEmployee:: [[Initech]]\n')]);
    const wrong = validateSchemas(g, schemasFromGraph(g, 'Types/')).filter((d) => d.code === 'wrong-source-type' || d.code === 'wrong-target-type');
    expect(wrong.length).toBeGreaterThan(0);
    expect(wrong.every((d) => d.message.endsWith('found Company'))).toBe(true);
  });
});
