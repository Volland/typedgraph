# Spec Delta

## ADDED Requirements

### Requirement: Spec ids in locate and section
`tg section` SHALL accept the id of a requirement or scenario of any spec framework the project uses, and print its full text, scenario steps included, with its file, line and the sections and code that reference it. `tg locate` SHALL find requirements and scenarios by id or by name, listed after matching sections. A spec id SHALL be looked up in the specs only. Any other query that matches a section today SHALL give the same section as before.

#### Scenario: Requirement by id
- **WHEN** `tg section "openspec:auth#Token refresh"` runs and that requirement has two scenarios
- **THEN** its text and the steps of both scenarios are printed with file and line, and the code that implements it is listed

#### Scenario: Scenario by id
- **WHEN** `tg section "openspec:auth#Token refresh#Expired token"` runs
- **THEN** only that scenario's steps are printed, with its file and line

#### Scenario: Locate by name
- **WHEN** `tg locate "Token refresh"` runs and a section and a requirement have that name
- **THEN** both are listed, the section first

#### Scenario: Section named like the requirement
- **WHEN** `tg section "openspec:auth#Token refresh"` runs and a section `lat.md/tests/auth#Token refresh` exists
- **THEN** the requirement is printed, not the section

#### Scenario: Unknown spec id
- **WHEN** `tg section "openspec:auth#Nothing"` runs
- **THEN** it exits 1 with the nearest requirement as a suggestion, when there is one
