## MODIFIED Requirements

### Requirement: Ranking and budget
Items SHALL be ordered by kind: `Constraint` with `strength: must`, implemented decisions, requirements, active contradictions, other constraints, further decisions, owners, scenarios and tests, docs, and last, episodes. Within a kind they are ordered by hop count, then by id, with episodes newest first. They SHALL be added whole until the next would exceed the budget, estimated at four characters per token, default 1,500, and a footer SHALL count what was left out.

#### Scenario: Budget cut
- **WHEN** `tg context src/auth --budget 200` reaches more items than fit
- **THEN** the output holds the highest-ranked items, stays within about 800 characters plus the footer, and the footer counts the rest with a `tg section` hint

#### Scenario: Must before should
- **WHEN** two constraints bind the code, one with `strength: must` and one with `strength: should`
- **THEN** the `must` constraint comes first

#### Scenario: Episodes never displace intent
- **WHEN** the budget fits exactly the intent items and one episode touched the target
- **THEN** the intent items are shown and the episode is counted in the footer

## ADDED Requirements

### Requirement: Episodes in context
When sessions are enabled and cached, `tg context` SHALL add an item for each cached episode that edited the target file, or the file holding the target symbol, in the last 90 days. It adds at most 3 such items, or as many as `--episodes <n>` gives, and `--episodes 0` turns them off. Each item SHALL carry:
- the episode anchor;
- the agent and date;
- the opening prompt, cut to 280 characters and quoted as data;
- the files it touched;
- whether the episode is cited as evidence by an item already in the context.

Tool output SHALL never be part of an episode item. The edit hook SHALL add at most one episode, and only when the intent items left room within its budget.

#### Scenario: Recent episode shown
- **WHEN** a cached episode from 2026-12-10 edited `src/auth/token.ts` with the opening prompt "make refresh tokens rotate" and `tg context src/auth/token.ts` runs
- **THEN** the output ends with that episode's anchor, date and quoted prompt

#### Scenario: Turned off
- **WHEN** `tg context src/auth/token.ts --episodes 0` runs
- **THEN** no episode item appears

#### Scenario: Sessions not enabled
- **WHEN** the project has no sessions enabled
- **THEN** `tg context` output is identical to its output before this change

#### Scenario: Hook with a full budget
- **WHEN** the edit hook's intent items use the whole budget of 600
- **THEN** the hook returns no episode
