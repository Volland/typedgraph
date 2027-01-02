## MODIFIED Requirements

### Requirement: Non-edge text is ignored
The system SHALL NOT create edges from lines inside fenced code blocks or from lines that do not match the inline edge form. A fenced code block SHALL end at a fence of the same character that is at least as long as the opening one and has no text after it.

#### Scenario: Edge syntax in a code fence
- **WHEN** `knows:: [[Bob]]` appears inside a fenced code block
- **THEN** no edge is created

#### Scenario: Fence inside a longer fence
- **WHEN** a block fenced with four backticks shows one fenced with three, which holds an edge line and an `@tg:` comment with an edge, and an edge line follows the outer block
- **THEN** only the edge line after the outer block is an edge
