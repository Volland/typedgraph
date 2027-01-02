# tg-dashboard Specification

## Purpose

Creates and refreshes a dashboard drawing from a query without an editor, so a script or CI can keep one current.

## Requirements

### Requirement: Dashboard command
The system SHALL provide `tg dashboard <file> [--query <cypher>] [--title <text>] [--code off|annotated|all] [--write] [--base <hash>] [--json]`, which previews the change to a dashboard drawing and writes it only with `--write`. It SHALL refuse a file outside the project, a file that is not an empty, new or dashboard drawing, and a query other than the one the dashboard stores. `--title` SHALL be the heading of a new dashboard; given another title for an existing one, it SHALL keep the heading and say so on stderr. The query SHALL run with the code mode of `--code`, else of `TG_CODE`, else `annotated`, as in `tg cypher`.

#### Scenario: Preview writes nothing
- **WHEN** `tg dashboard lat.md/why.excalidraw.md --query <q>` runs without `--write`
- **THEN** it reports what would be added and no file is created

#### Scenario: Title of an existing dashboard
- **WHEN** `tg dashboard <file> --title Other` runs on a dashboard whose heading is `Why`
- **THEN** stderr says that it keeps the heading `Why`, the heading is unchanged and the exit code is 0

#### Scenario: Code mode of the query
- **WHEN** a dashboard of `MATCH (c:CodeSymbol)-[r:implements]->(d) RETURN c, r, d` is previewed with `--code off`, or with `TG_CODE=off` and no `--code`
- **THEN** the query finds no code, so it exits 2, and with `--code annotated` the code is drawn whatever `TG_CODE` says

#### Scenario: Other files are left alone
- **WHEN** the target is an ordinary note
- **THEN** it exits 2 and the note is unchanged

### Requirement: Refresh keeps what the user did
A refresh SHALL keep positions and hand-drawn additions, draw what vanished as dashed and leave out what the user deleted.

#### Scenario: A new node appears
- **WHEN** the query returns a node the drawing does not have
- **THEN** a box for it is added below the others

### Requirement: Same drawing as Vaultdraw
For the same query result the command SHALL draw what the Vaultdraw extension draws.

#### Scenario: Shared fixture
- **WHEN** the fixture result shared with Vaultdraw is drawn
- **THEN** the elements match the fixture
