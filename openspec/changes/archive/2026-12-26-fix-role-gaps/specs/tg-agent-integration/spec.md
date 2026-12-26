## MODIFIED Requirements

### Requirement: Role read guard
`tg hook claude PreToolUse --role <name>` SHALL block `Read`, `Grep` and `Glob` on the docs folder, spec folders, note files, `.tg/` and the folders the role excludes, and `Grep` on any folder that holds one of them, including a call without a path. The message SHALL name the tg tools to use, or a narrower folder. It SHALL block when it cannot read its input or the project's config, and when the role is unknown or broken. Other files SHALL be allowed.

#### Scenario: Read a docs file
- **WHEN** the agent calls `Read` on `lat.md/decisions.md`, given as a relative path, an absolute path or through `src/../lat.md/decisions.md`
- **THEN** the call is blocked with a message naming `tg_section`

#### Scenario: Search the whole project
- **WHEN** the agent calls `Grep` without a path
- **THEN** the call is blocked with a message to name a source folder

#### Scenario: Read source code
- **WHEN** the agent calls `Read` on `src/auth.ts`
- **THEN** the call is allowed

#### Scenario: Unreadable input
- **WHEN** the hook gets input that is not JSON
- **THEN** the call is blocked

#### Scenario: Excluded folder
- **WHEN** the role excludes `docs/private` and the agent calls `Read` on `docs/private/plan.md`, or `Grep` on `docs`
- **THEN** the call is blocked, and the message for `Grep` does not name the excluded folder

#### Scenario: Guard for an unknown role
- **WHEN** the hook runs with `--role nobody` and no project of the call declares that role
- **THEN** every `Read`, `Grep` and `Glob` is blocked, with a message naming the role

### Requirement: Role requirement lookup
Behind a role, `tg_locate`, `tg_section`, `tg_refs`, `tg_expand` and `tg_search` SHALL cover visible requirements and scenarios as well as sections, under the rules of [[openspec:tg-agent-integration#Role results]].

#### Scenario: Search finds a requirement
- **WHEN** an agent behind a role that sees a requirement searches for words in one of its scenario's steps
- **THEN** the scenario is returned with its `openspec:` id, which `tg_section` accepts

#### Scenario: References of a requirement behind a role
- **WHEN** an agent calls `tg_refs` or `tg_expand` with the id of a visible requirement, and then of a hidden one
- **THEN** the first is answered with its references or location, and the second as `tg_section` answers a hidden id
