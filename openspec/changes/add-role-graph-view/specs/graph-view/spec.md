# Spec Delta

## ADDED Requirements

### Requirement: Role picker
When `.tg/config.json` declares roles, the Graph view's controls SHALL offer them by name with their purpose and the number of notes each sees in the vault, and "Everything". The numbers MAY appear after the picker does. Choosing a role SHALL remove from the view the nodes it does not see and their edges. The followed note SHALL stay even when the role hides it, marked as outside the role. Without roles no picker SHALL be shown.

#### Scenario: Choose a role
- **WHEN** the user chooses `security`, which selects Constraints and what they constrain
- **THEN** only those nodes and the edges between them stay, with the number of nodes hidden by the role

#### Scenario: Followed note outside the role
- **WHEN** the role hides the note the view follows
- **THEN** the note stays in the view and is marked as outside the role

#### Scenario: Role for sections
- **WHEN** a role selects only `Requirement` nodes, which a vault does not have
- **THEN** the picker shows 0 notes beside it

#### Scenario: Back to everything
- **WHEN** the user chooses "Everything"
- **THEN** the nodes the role removed are back

### Requirement: Chosen role stays visible
While a role is chosen, the view SHALL show its name and the number of nodes of the current view it hides, also when the controls are closed.

#### Scenario: Controls closed
- **WHEN** a role is chosen and the user closes the controls
- **THEN** the view still names the role and the number of nodes it hides

### Requirement: Role with other filters
A role SHALL apply before the Node types filters, whose counts and values SHALL be those of the nodes the role sees. Expanding a node SHALL add only neighbors the role sees. The choice SHALL last while the view is open and across followed notes, and "Clear filters" SHALL NOT change it. A query whose result is a table SHALL show the table as it is, with a notice that the role does not apply to tables.

#### Scenario: Types offered under a role
- **WHEN** a role hides every Decision
- **THEN** Decision is not listed in Node types

#### Scenario: Expand under a role
- **WHEN** the user expands a node with two neighbors, one of them hidden by the role
- **THEN** one neighbor is added

#### Scenario: Table under a role
- **WHEN** a role is chosen and the user runs `MATCH (n) RETURN count(n)`
- **THEN** the table is shown with the notice that the role does not apply to it

### Requirement: Roles that cannot be used
A role that is broken, whose query fails on the vault, or whose queries together take longer than one second SHALL be listed with its reason and SHALL NOT be selectable. When the chosen role becomes unusable, or is removed from the config, the view SHALL show no nodes but the followed note, if it has one, together with the reason. Changes to the roles in the config SHALL apply to an open view whether or not settings are synced with the config.

#### Scenario: Broken role listed
- **WHEN** a role has an unknown key
- **THEN** it is listed as unavailable with that reason, and other roles can be chosen

#### Scenario: Chosen role removed
- **WHEN** the chosen role is deleted from `.tg/config.json` while the view is open
- **THEN** the view does not go back to everything by itself, and says that the role is gone

#### Scenario: Slow role
- **WHEN** a role's query runs for more than one second on the vault
- **THEN** it is stopped, the role is listed as unavailable because it is too slow, and the view stays usable

#### Scenario: Role edited without settings sync
- **WHEN** "Sync settings with .tg/config.json" is off and a role is added to the config
- **THEN** the open view's picker offers it
