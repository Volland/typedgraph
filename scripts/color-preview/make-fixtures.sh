#!/usr/bin/env bash
# Creates the fixtures for render.mjs: a docs project, a vault and an OKF bundle, each with findings.
# Usage: make-fixtures.sh <path to typedgraph checkout> <fixtures dir>
# TG overrides the command that runs tg (default: the built CLI), e.g. for scripts/color-schemes.
set -euo pipefail
REPO=$(cd "$1" && pwd)
TG=${TG:-"node $REPO/packages/cli/dist/tg.mjs"}
rm -rf "$2" && mkdir -p "$2"
# Absolute, because the steps below change directory into each fixture.
F=$(cd "$2" && pwd)

# 1. Docs project: broken links, a missing index entry and typed edges the ontology rejects.
mkdir -p "$F/project" && cd "$F/project" && git init -q && $TG init --agent claude >/dev/null 2>&1
cat > lat.md/decisions.md <<'EOF'
---
type: Decision
---
# Decisions

Choices we made, with their reasons.

## Short-lived tokens

Access tokens expire after 15 minutes; see [[constraints#Session limit]] and [[auth#Refresh]].

- motivatedBy:: [[decisions#Stateless gateway]]
- supersedes:: [[decisions#Stateless gateway]] {reason: "audit", ticket: "PLAT-481"}

## Stateless gateway

The gateway keeps no session state.
EOF
cat > lat.md/concepts.md <<'EOF'
---
type: Concept
---
# Concepts

Terms used across the project.

## Session

A logged-in period of a user.

- supersedes:: [[decisions#Short-lived tokens]]
EOF
cat > lat.md/constraints.md <<'EOF'
---
type: Constraint
---
# Constraints

Limits the design has to respect.

## Session limit

Sessions end after eight hours.

- constrains:: [[decisions#Short-lived tokens]] {strength: medium}
EOF
printf '# Project\n\nIndex.\n\n- [[code-ontology]] — ontology guide\n- [[decisions]] — decisions\n' > lat.md/lat.md

# 2. Vault for tg validate: one declaration error and three warnings.
mkdir -p "$F/vault/Types" && cd "$F/vault"
printf -- '---\nschema:\n  properties: {email: {required: true}, level: {values: [junior, senior]}}\n  edges: {knows: Person}\n---\n' > Types/Person.md
printf -- '---\nschema:\n  edges: 5\n---\n' > Types/Thing.md
printf -- '---\ntype: Person\nemail: alice@example.org\nlevel: principal\n---\n\nknows:: [[Bob]]\nowns:: [[Car]]\n' > Alice.md
printf -- '---\ntype: Person\n---\n' > Bob.md

# 3. OKF bundle for tg okf check: one conformance error and two warnings.
mkdir -p "$F/okf/tables" && cd "$F/okf"
printf -- '---\nokf_version: "0.2"\n---\n# Bundle\n\n* [Orders](tables/orders.md) - Orders.\n' > index.md
printf -- '---\ntype: BigQuery Table\n---\n# Orders\n\nJoined with [customers](/tables/customers.md).\n' > tables/orders.md
printf '# No frontmatter\n' > tables/notes.md

# 4. Traced project for tg trace: an OpenSpec spec, a pending change, ADRs and annotated code and tests.
A='@''tg:'
mkdir -p "$F/trace" && cd "$F/trace"
mkdir -p lat.md openspec/specs/auth openspec/changes/add-2fa/specs/auth src test docs/adr
printf '# Lat\n\nIndex.\n\n- [[auth]] — auth\n' > lat.md/lat.md
printf -- '---\nopenspec: [auth]\n---\n# Auth\n\nHow login works.\n' > lat.md/auth.md
cat > openspec/specs/auth/spec.md <<'EOF'
# auth Specification

## Purpose
Login.

## Requirements

### Requirement: Login
The system SHALL accept valid credentials and reject expired tokens.

#### Scenario: Valid password
- **WHEN** the password matches
- **THEN** a session starts

#### Scenario: Expired token
- **WHEN** the token is expired
- **THEN** login fails

### Requirement: Logout
The system SHALL end the session.

### Requirement: Audit log
The system SHALL record every login.
EOF
cat > openspec/changes/add-2fa/specs/auth/spec.md <<'EOF'
## ADDED Requirements

### Requirement: Two factor
The system SHALL ask for a second factor.

#### Scenario: Code sent
- **WHEN** login succeeds
- **THEN** a code is sent

## REMOVED Requirements

### Requirement: Logout
**Reason**: sessions expire.
EOF
printf '// %s implements:: [[openspec:auth#Login]]\nexport function login() {}\n// %s implements:: [[openspec:auth#Logout]]\nexport function logout() {}\n' "$A" "$A" > src/auth.ts
printf "// %s verifies:: [[openspec:auth#Login#Valid password]]\nit('accepts a valid password', () => {});\n" "$A" > test/auth.test.ts
adr() { printf -- '---\nstatus: %s\ndate: 2026-01-01\n---\n# %s\n\n## Decision Outcome\n\nWe do it.\n' "$2" "$1"; }
adr 'Use Postgres' 'superseded by ADR-0002' > docs/adr/0001-use-postgres.md
adr 'Use SQLite' accepted > docs/adr/0002-use-sqlite.md
printf '// %s implements:: [[adr:0002]]\nexport const db = "sqlite";\n' "$A" > src/db.ts

# 5. Diffs: a folder with only CLAUDE.md (tg init --dry-run), a plain lat.md project (tg migrate --dry-run)
#    and an initialized project with an edited skill and instructions (tg upgrade --dry-run).
mkdir -p "$F/fresh" && cd "$F/fresh" && git init -q && printf '# Notes\n\nBuild with npm run build.\n' > CLAUDE.md
mkdir -p "$F/lat/lat.md" && cd "$F/lat"
printf '# Project\n\nIndex.\n\n- [[decisions]] — decisions\n' > lat.md/lat.md
printf '# Decisions\n\nChoices.\n\n## Tokens\n\nShort-lived, because of [[decisions#Gateway]].\n\n## Gateway\n\nStateless.\n' > lat.md/decisions.md
mkdir -p "$F/upgrade" && cd "$F/upgrade" && git init -q && $TG init --agent claude >/dev/null 2>&1
printf '\nOld local note.\n' >> .claude/skills/tg-docs/SKILL.md

echo "fixtures in $F"
