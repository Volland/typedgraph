## ADDED Requirements

### Requirement: Unlink in a comment
`tg unlink` SHALL remove an edge in a Markdown `@tg:` comment of one line together with the comment. It SHALL refuse, with exit 2, an edge whose line opens or closes a comment of several lines, since the rest of the comment would change its meaning.

#### Scenario: Comment of one line
- **WHEN** `tg unlink ... --write` names the edge of a comment of one line
- **THEN** the line is gone and the rest of the file is unchanged

#### Scenario: Line that opens the comment
- **WHEN** a comment holds two edges on two lines and `tg unlink ... --write` names the one on its opening line
- **THEN** it exits 2 and the file does not change
