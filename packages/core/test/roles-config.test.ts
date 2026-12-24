import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { checkConfig, DEFAULT_ROLE_BUDGET, DEFAULT_ROLE_OUTSIDE, Graph, parseConfig, ROLE_BUDGET, ROLE_NAME, ROLE_OUTSIDE, roleVisibility, withConfig } from '../src/index.js';

const schema = JSON.parse(readFileSync(join(import.meta.dirname, '../../../spec/tg-config.schema.json'), 'utf8'));
const validate = new Ajv({ strict: false }).compile(schema);
const rolesOf = (roles: unknown) => checkConfig({ roles });

describe('roles in .tg/config.json', () => {
  // @lat: [[tests/tg-roles#Role config#Minimal role]]
  // @tg: verifies:: [[openspec:tg-roles#Role declaration#Minimal role]] {level: unit}
  it('takes a role with only a purpose, which hides nothing', () => {
    const { config, error, roleErrors } = parseConfig('{"roles": {"reviewer": {"purpose": "Review designs"}}}');
    expect(error).toBeNull();
    expect(roleErrors).toBeUndefined();
    const role = config.roles!.reviewer!;
    expect(role).toEqual({ purpose: 'Review designs' });
    expect([DEFAULT_ROLE_OUTSIDE, DEFAULT_ROLE_BUDGET]).toEqual(['marker', 1500]);
    const graph = new Graph((l) => l);
    graph.upsertNote({ path: 'a.md', text: '', frontmatter: { type: 'Decision' } });
    expect([...roleVisibility(graph, role).values()]).toEqual(['visible']);
  });

  // @lat: [[tests/tg-roles#Role config#Schema describes roles]]
  // @tg: verifies:: [[openspec:tg-roles#Role declaration#Config schema describes roles]] {level: unit}
  it('describes every role key in the JSON Schema and checks its values as tg does', () => {
    const role = schema.properties.roles.additionalProperties;
    for (const key of ['purpose', 'select', 'exclude', 'outside', 'budget']) expect(role.properties[key].description, key).toBeTruthy();
    expect(role.properties.outside.enum).toEqual([...ROLE_OUTSIDE]);
    expect([role.properties.budget.minimum, role.properties.budget.maximum]).toEqual([ROLE_BUDGET.min, ROLE_BUDGET.max]);
    expect(schema.properties.roles.propertyNames.pattern).toBe(ROLE_NAME.source);
    const cases: [unknown, boolean][] = [
      [{ a: { purpose: 'x', select: ['MATCH (n) RETURN n'], exclude: { folders: ['docs'], types: ['Decision'] }, outside: 'silent', budget: 50 } }, true],
      [{ a: { purpose: 'x', outside: 'hidden' } }, false],
      [{ a: { purpose: ' ' } }, false],
      [{ a: {} }, false],
      [{ a: { purpose: 'x', budget: 49 } }, false],
      [{ a: { purpose: 'x', budget: 50.5 } }, false],
      [{ a: { purpose: 'x', exclude: { status: 'superseded' } } }, false],
      [{ Reviewer: { purpose: 'x' } }, false],
    ];
    for (const [roles, ok] of cases) {
      expect(validate({ roles }), JSON.stringify(roles)).toBe(ok);
      expect(rolesOf(roles).error === null, JSON.stringify(roles)).toBe(ok);
    }
  });

  // @lat: [[tests/tg-roles#Role config#Broken role dropped whole]]
  it('drops a role with a misspelt or invalid key whole and keeps the others and the other keys', () => {
    const { config, error, roleErrors, rolesError } = checkConfig({ notes: ['a'], roles: { open: { purpose: 'x', exlude: { types: ['Decision'] } }, up: { purpose: 'x', exclude: { folders: ['../up'] } }, ok: { purpose: 'y' } } });
    expect(config).toEqual({ notes: ['a'], roles: { ok: { purpose: 'y' } } });
    expect([...roleErrors!.keys()]).toEqual(['open', 'up']);
    expect(roleErrors!.get('open')).toContain('unknown key "exlude"');
    expect(roleErrors!.get('up')).toContain('must stay inside the project');
    expect(error).toContain('role "open": unknown key "exlude"');
    expect(rolesError).toBeUndefined();
    // A name that is also a property of every object is a name like any other.
    expect([...rolesOf(JSON.parse('{"__proto__": {"purpose": "x"}}')).roleErrors!.keys()]).toEqual(['__proto__']);
  });

  // @lat: [[tests/tg-roles#Role config#Roles that cannot be read]]
  it('says that no role can be read, rather than that there are none', () => {
    for (const roles of [[], 'x', null, 3]) expect(rolesOf(roles).rolesError, JSON.stringify(roles)).toBe('.tg/config.json: "roles" must be an object');
    const bad = parseConfig('{"roles": {},}');
    expect(bad.rolesError).toBe(bad.error);
    expect(bad.rolesError).toMatch(/^\.tg\/config\.json: /);
    expect(parseConfig(null).rolesError).toBeUndefined();
  });

  it('patches one role and keeps the others', () => {
    expect(withConfig({ roles: { a: { purpose: 'x' }, b: { purpose: 'y' } } }, { roles: { a: { budget: 100 } } })).toEqual({ roles: { a: { purpose: 'x', budget: 100 }, b: { purpose: 'y' } } });
  });
});
