# Spec Delta

## MODIFIED Requirements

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
