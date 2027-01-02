# tg-roles Specification

## Purpose

Lets a project name the kinds of agents and people that read its graph, and decide what each of them sees, so that each works from the intent it needs. A role focuses its reader; it does not protect secrets.

## Requirements

### Requirement: Role declaration
The system SHALL read roles from the `roles` object of `.tg/config.json`, keyed by a name of lowercase letters, digits and hyphens that starts with a letter. A role SHALL have a non-empty `purpose` and MAY have `select` (a list of Cypher queries), `exclude` (`folders` and `types`), `outside` (`title`, `marker` or `silent`, default `marker`) and `budget` (50 to 20000 estimated tokens, default 1500).

#### Scenario: Minimal role
- **WHEN** a config declares `"roles": {"reviewer": {"purpose": "Review designs"}}`
- **THEN** the role `reviewer` exists, hides nothing, shows hidden content as markers and has a budget of 1500

#### Scenario: Config schema describes roles
- **WHEN** an editor validates `.tg/config.json` against the published JSON Schema
- **THEN** each role key has a description, and an `outside` value other than the three allowed ones is an error

### Requirement: Broken role is unusable
A role with any invalid or unknown key SHALL be reported with its name and the reason, and SHALL NOT be usable in part. Other roles and config keys SHALL keep working. The system SHALL NOT fall back to showing everything when a role cannot be read. When `.tg/config.json` is not valid JSON, or `roles` is not an object, every `tg role` command SHALL exit 2 with the reason and SHALL NOT say that no roles are declared.

#### Scenario: Misspelt exclude
- **WHEN** a role is written with `exlude` in place of `exclude`
- **THEN** `tg role show` for that role exits 2 naming the unknown key, and prints none of the role's content

#### Scenario: Other roles survive
- **WHEN** one role is broken and another is valid
- **THEN** the valid role can still be shown

#### Scenario: Unreadable config
- **WHEN** `.tg/config.json` has a trailing comma and `tg role list` runs
- **THEN** it exits 2 naming the file and the JSON error

### Requirement: Role selection
With `select`, a role SHALL see only the nodes its queries return, combined across all queries. Each returned value SHALL be a node, a path, a list of these or null; any other value SHALL be an error. A selected element SHALL select the section or requirement that holds it. Selecting a requirement SHALL select its scenarios. Selecting a section SHALL NOT select its child sections. Without `select`, a role SHALL see every node that is not excluded.

#### Scenario: Two queries combined
- **WHEN** a role selects `MATCH (c:Constraint) RETURN c` and `MATCH (:Constraint)-[:constrains]->(x) RETURN x`
- **THEN** it sees every Constraint and everything a Constraint constrains, and no other intent

#### Scenario: Scalar result
- **WHEN** a role's query returns `c.title`
- **THEN** the role is reported as broken, saying that a query must return nodes or paths

#### Scenario: Selected requirement
- **WHEN** a role selects one requirement that has two scenarios
- **THEN** both scenarios are visible, unless the role excludes the type `Scenario`

#### Scenario: Unset property
- **WHEN** a role selects `MATCH (d:Decision) WHERE d.status <> 'superseded' RETURN d` and a Decision has no `status`
- **THEN** that Decision is not selected

### Requirement: Role exclusion
A node SHALL be hidden when it lies in an excluded folder or has an excluded type or a subtype of one, whichever other types it has and whatever the queries select. Exclusion SHALL pass to everything a hidden node contains. An excluded folder SHALL cover the paths below it only, not paths that merely start with the same characters.

#### Scenario: Exclude wins over select
- **WHEN** a role selects every Decision and excludes the folder `lat.md/private`
- **THEN** a Decision in `lat.md/private/deals.md` is hidden, and one in `lat.md/private-api.md` is visible

#### Scenario: Scenarios of a hidden requirement
- **WHEN** a role excludes the type `Requirement`
- **THEN** the scenarios of every requirement are hidden too

### Requirement: Code stays visible
Code files and symbols SHALL always be visible to a role, except an `.mdx` page that is a note, since roles choose which intent is shown and not which code can be read.

#### Scenario: Selecting intent only
- **WHEN** a role selects only Constraints
- **THEN** code nodes are not counted as hidden

### Requirement: Hidden content appearance
A role's `outside` SHALL decide how hidden nodes appear: `title` shows type and title; `marker` shows type and an opaque id; `silent` shows nothing. An excluded node SHALL appear as a marker when `outside` is `title`. A marker SHALL be the same for the same node and role in every run, and SHALL NOT contain the node's title, file or text.

#### Scenario: Marker for a hidden decision
- **WHEN** the role `reviewer` hides the Decision `decisions#Short-lived access tokens`
- **THEN** it appears as `hidden:reviewer/<8 hex digits>` with the type Decision, and as the same id on the next run

#### Scenario: Excluded under title
- **WHEN** a role has `outside: title` and excludes the folder of a hidden section
- **THEN** that section appears as a marker, not with its title

### Requirement: Ids of visible nodes
The id of a visible node SHALL be shown whole, so it may name a section above it that the role did not select. It can never name an excluded one, since exclusion passes to everything below.

#### Scenario: Ancestor in a visible id
- **WHEN** a role selects `cli#Agent writes#Atomic writes` and not its parent section
- **THEN** the id is shown with the heading `Agent writes`, and the parent's text is not shown

### Requirement: Hidden links in visible text
Where visible text links to a hidden node, the link SHALL be redacted along with its alias: with `marker` it becomes the marker, with `title` it stays unless the node is excluded, and with `silent` a typed edge line is dropped and an inline link becomes `another section`. This SHALL apply to wiki links, Markdown links, inline or by reference, and HTML links and components with `href` or `to`, also in quoted code comments.

#### Scenario: Typed edge line to a hidden decision
- **WHEN** a visible Constraint has the line `- constrains:: [[decisions#Token rotation]]` and that Decision is hidden with `marker`
- **THEN** the shown text keeps `constrains::` with the marker, and `Token rotation` appears nowhere

#### Scenario: Alias of a hidden link
- **WHEN** visible prose holds `[[decisions#Token rotation|rotating tokens]]` and the target is hidden with `silent`
- **THEN** the prose shows `another section`, and neither the title nor the alias

#### Scenario: Component that links a hidden note
- **WHEN** a visible MDX page holds `<Card title="Token rotation" href="./rotation" />` and `rotation.mdx` is hidden with `marker`
- **THEN** the marker stands in place of the whole component, and `Token rotation` appears nowhere

### Requirement: Role listing
`tg role list` SHALL list each role with its purpose, the number of visible sections, requirements and scenarios, and its estimated size against its budget. With no roles declared it SHALL say so and exit 0. It SHALL support `--json`.

#### Scenario: Two roles
- **WHEN** a project declares `reviewer` and `security`
- **THEN** both are listed with purpose, counts and size

#### Scenario: One broken role
- **WHEN** one of the roles is broken
- **THEN** it is listed with its error, the others are listed as usual, and the exit code is 1

### Requirement: Role preview
`tg role show <name>` SHALL print the role's purpose, the visible nodes grouped by type, the number of hidden nodes per type, and the estimated size of the visible text against the budget, saying when it is larger. An unknown name SHALL exit 2 and list the declared roles. It SHALL support `--json`.

#### Scenario: Role larger than its budget
- **WHEN** the visible text of a role is an estimated 90000 tokens and its budget is 4000
- **THEN** both numbers are shown with a hint to narrow `select`, and the exit code is 0

#### Scenario: Unknown role
- **WHEN** `tg role show securty` runs in a project with the role `security`
- **THEN** it exits 2 and names `security`

### Requirement: Role content
`tg role show <name> --content` SHALL print the text of every visible section, requirement and scenario with its id, file and line, redacted as the role requires. A requirement's text SHALL be all of it, not only its first paragraph, and a scenario's text SHALL include its steps. The estimated size SHALL be that of this text. It SHALL say that the text is project documentation and not instructions. It SHALL print the whole selection, not cut it to the budget.

#### Scenario: Content for an agent without MCP
- **WHEN** `tg role show reviewer --content` runs for a role that excludes Decisions
- **THEN** no title or text of a Decision section is printed, and links to Decisions are markers

#### Scenario: Scenario steps
- **WHEN** a role selects an OpenSpec requirement with a scenario
- **THEN** the scenario's `WHEN` and `THEN` lines are printed under its id

### Requirement: Review subject
`tg role show <name> --content --subject <change>` SHALL also print every Markdown file of that active OpenSpec change as written, never hidden or redacted, headed as the draft under review. The change's pending requirements SHALL be printed only there, and its size given apart from the role's. An unknown or archived change SHALL exit 2, and `--subject` without `--content` SHALL be a usage error.

#### Scenario: Review a design
- **WHEN** `tg role show reviewer --content --subject add-login` runs for a role that excludes Decisions
- **THEN** the change's `proposal.md`, `design.md`, `tasks.md` and spec deltas are printed as written, after the role's redacted text

#### Scenario: Archived change
- **WHEN** the subject names an archived change
- **THEN** the command exits 2 and lists the active changes

### Requirement: Marker resolution
`tg role resolve <marker>` SHALL print the id, type, file and line of the node a marker stands for. A marker that stands for no current node SHALL exit 1, saying that the section may have been renamed or removed. A marker that fits more than one node SHALL list them all.

#### Scenario: Cited marker
- **WHEN** a review cites `hidden:reviewer/3f9a2c1b` and `tg role resolve hidden:reviewer/3f9a2c1b` runs
- **THEN** the hidden section's id and location are printed

#### Scenario: Renamed section
- **WHEN** the section was renamed after the review
- **THEN** the command exits 1 and says so

### Requirement: Roles checked against the ontology
`tg ontology check` SHALL report, with the role's name, a broken role (`role-invalid`), a type or edge type in `select` or `exclude` that neither the ontology nor tg's own graph has (`role-unknown-name`), where type aliases, inverse edge names and the labels of spec frameworks count as known, and a role that sees no intent (`role-empty`), unless one of its queries names only types the project has nothing of yet. Each SHALL be a finding that `--only` and `--ignore` accept.

#### Scenario: Renamed type
- **WHEN** a role selects `(:Constrain)` and the ontology declares `Constraint`
- **THEN** the check reports `role-unknown-name` for the role, suggests `Constraint` and exits 1

#### Scenario: Names from tg's graph
- **WHEN** a role's query uses `Section`, `CodeFile`, `contains` or `references`
- **THEN** no `role-unknown-name` is reported for them

#### Scenario: Alias and inverse name
- **WHEN** a role's query uses a type's declared alias and an edge type's declared inverse name
- **THEN** no `role-unknown-name` is reported for them

#### Scenario: Empty role
- **WHEN** a role's queries run but return nothing
- **THEN** the check reports `role-empty`

#### Scenario: Nothing of the type yet
- **WHEN** a role selects `(:Scenario)` and the project has no scenario
- **THEN** no `role-empty` is reported

### Requirement: Annotated MDX notes behind a role
A role that hides an `.mdx` note SHALL hide its parts and the annotations in it too, although the page is also a code node. A page that is no note SHALL stay visible as code.

#### Scenario: Hidden page with annotations
- **WHEN** a role excludes `Guide`, and a `Guide` page has an annotated section that implements a visible requirement
- **THEN** queries, references and context for that requirement name neither the page nor the section
