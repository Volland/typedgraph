## MODIFIED Requirements

### Requirement: Source walker
The system SHALL enumerate files under the project root, always skipping `.git/`, `node_modules/` and every dot entry at the top level (which includes the `.tg/` cache), and skipping paths matched by any `.gitignore` in the root or a subdirectory, with standard precedence and negation. The files read as notes and code SHALL be enumerated by the rules of [[openspec:tg-cli#Excluded files]] instead.

#### Scenario: Ignored folder
- **WHEN** `node_modules/` exists and is listed in `.gitignore`
- **THEN** none of its files are enumerated

#### Scenario: Nested gitignore
- **WHEN** `src/.gitignore` lists `secret.ts`
- **THEN** neither `src/secret.ts` nor `src/keep/secret.ts` is enumerated, while `src/a.ts` is
