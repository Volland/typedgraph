import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Kept out of the source text, or `tg` would read the annotations of these files as this repository's own. */
export const TG = '@' + 'tg:';

const AUTH_SPEC = `# auth Specification

## Purpose
Sign-in.

## Requirements

### Requirement: Check token
The system SHALL refuse a token that has expired, as [[auth#Sessions]] explains, and note it in the audit log.

#### Scenario: Valid token
- **WHEN** the token is valid
- **THEN** the caller is let in

#### Scenario: Expired token
- **WHEN** the token has expired
- **THEN** the caller is refused

### Requirement: Log out
The system SHALL end the session.

#### Scenario: Session ended
- **WHEN** the user logs out
- **THEN** the token stops working
`;

const CHANGE_SPEC = `## ADDED Requirements

### Requirement: Remember me
The system SHALL keep a session for 30 days when asked to.

#### Scenario: Box ticked
- **WHEN** the box is ticked
- **THEN** the session lasts 30 days

## MODIFIED Requirements

### Requirement: Check token
The system SHALL refuse a token that has expired or was revoked.

#### Scenario: Valid token
- **WHEN** the token is valid
- **THEN** the caller is let in

#### Scenario: Revoked token
- **WHEN** the token was revoked
- **THEN** the caller is refused
`;

/** A small project with one requirement linked in every way, one without links, and a pending change. */
export const PROJECT: Record<string, string> = {
  'lat.md/lat.md': '# Docs\n\nThe docs of this project.\n\n- [[auth]] — signing in\n',
  'lat.md/auth.md': `---
type: Decision
openspec: [auth]
---
# Auth

How signing in works, with [[auth#Sessions]] in the middle.

## Sessions

A session is a token with an end, kept in [[src/auth.ts#verifyToken]].

- motivated_by:: [[auth#Audit]] {weight: primary}

## Audit

Every refused token goes to the audit log. See [[auth#Sessions]].
`,
  'openspec/specs/auth/spec.md': AUTH_SPEC,
  'openspec/specs/audit/spec.md': '# audit Specification\n\n## Purpose\nLog.\n\n## Requirements\n\n### Requirement: Refusals logged\nThe system SHALL log every refused token.\n\n#### Scenario: Logged\n- **WHEN** a token is refused\n- **THEN** the log has a line\n',
  'openspec/changes/add-x/proposal.md': '# Proposal\n',
  'openspec/changes/add-x/specs/auth/spec.md': CHANGE_SPEC,
  'docs/adr/0001-use-tokens.md': '# 1. Use tokens\n\n## Status\n\nAccepted\n\n## Context\n\nCookies.\n\n## Decision\n\nWe use tokens.\n',
  'src/auth.ts': `const LIMIT = 15;

// ${TG} implements:: [[openspec:auth#Check token]]
// ${TG} implements:: [[openspec:audit#Refusals logged]]
// ${TG} implements:: [[auth#Sessions]]
export function verifyToken(age: number): boolean {
  return age < LIMIT; // <b>minutes</b>
}

export function logOut(): void {}
`,
  'test/auth.test.ts': `// ${TG} verifies:: [[openspec:auth#Check token#Valid token]]
it('lets a valid token in', () => {});
`,
  '.gitignore': '.env\n',
  '.env': 'SECRET=hunter2\n',
};

const made: string[] = [];

/** Write a project into a new folder. Files given as null are left out. */
export function makeProject(changes: Record<string, string | null> = {}): string {
  const root = makeFolder('tg-explorer-');
  for (const [path, text] of Object.entries({ ...PROJECT, ...changes })) if (text !== null) write(root, path, text);
  return root;
}

export function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A new folder that `removeProjects` removes too. */
export function makeFolder(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

export const removeProjects = (): void => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));

export const portOf = (server: Server): number => (server.address() as AddressInfo).port;

/** Ask a server on this machine, with any headers and method. */
export function ask(port: number, path: string, options: { method?: string; host?: string; origin?: string } = {}): Promise<{ status: number; text: string; headers: Record<string, unknown> }> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method: options.method ?? 'GET', headers: { ...(options.host && { host: options.host }), ...(options.origin && { origin: options.origin }) }, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (d: string) => (text += d)).on('end', () => done({ status: res.statusCode!, text, headers: res.headers }));
    });
    req.on('error', fail).end();
  });
}
