## ADDED Requirements

### Requirement: Comments in MDX pages
`tg link` and `tg unlink` SHALL accept a part of an `.mdx` page as the source, whether or not the page is a note, and SHALL write and remove `{/* @tg: … */}` comments there.

#### Scenario: Link and unlink a page section
- **WHEN** `tg link "docs/login.mdx#Login#Sign in" implements "reqs#Lockout" --write` and then the same `tg unlink` runs
- **THEN** the first adds `{/* @tg: implements:: [[reqs#Lockout]] */}` above the heading, and the second restores the file byte for byte
