# Spec Delta

## MODIFIED Requirements

### Requirement: Schema folder from the project config
The Obsidian plugin SHALL offer a "Sync settings with .tg/config.json" setting beside its schema folder. The plugin SHALL hold `.tg/config.json` under Obsidian's external change monitoring while it runs (as a user of the `TExternalFile` that `Vault.getFileByPath` returns, released when it unloads), because the file's `roles` are read whether or not the setting is on. While the setting is on, the plugin SHALL adopt the folder named by `schemaFolder` in it when settings load and on each vault `modify` event for the file, and SHALL write its schema folder setting into that file when the setting changes, keeping the file's other keys, creating the file when absent, and leaving a file that is not a JSON object untouched. A new configuration (no saved plugin data) SHALL start with the setting on when the vault has a `.tg/config.json`, and off otherwise; a saved configuration without the setting SHALL keep it off. Turning it on SHALL adopt the file's folder when it names one, and write the setting's otherwise.

The same sync SHALL cover "Frontmatter links as edges" as `parser.frontmatterEdges`: the plugin SHALL adopt a value the file names, and SHALL write the setting into the file when the file names the key or the setting differs from the default (off), so a file is not filled with defaults. Adopting a value that changes the setting SHALL re-index the vault. The inverse edge settings placement, heading, property source of truth and deletions SHALL be synced the same way as `placement`, `heading`, `propertyWinner` and `deletionWinner` in `sync.inverseEdges`, with defaults `heading`, `Relations`, `declared` and `keep`; "Write inverse edges on save" SHALL NOT be synced.

#### Scenario: New configuration
- **WHEN** the plugin loads in a vault whose `.tg/config.json` holds `{"schemaFolder": "Ontology"}` and no plugin data is saved
- **THEN** the setting is on and the schema folder is `Ontology/`; in a vault without the file it is off and the folder is `Types/`

#### Scenario: Two-way sync
- **WHEN** sync is on and the schema folder setting becomes `Schemas`, then the file is edited outside Obsidian to name `Ontology`
- **THEN** the file gains `"schemaFolder": "Schemas"` with its `notes` kept, and on the file's `modify` event the setting becomes `Ontology/`; the event for the plugin's own write changes nothing

#### Scenario: Parser options synced
- **WHEN** sync is on, the file names no `parser`, and "Frontmatter links as edges" is turned on, then the file is edited to `"frontmatterEdges": false`
- **THEN** the file gains `"parser": {"frontmatterEdges": true}`, and on the file's `modify` event the setting turns off and the vault is re-indexed; with the setting off and no key in the file, nothing is written for it

#### Scenario: Inverse edge options synced
- **WHEN** sync is on, the file holds `{"sync": {"inverseEdges": {"heading": "Links"}}}`, and the placement setting becomes "Frontmatter"
- **THEN** the inverse edge heading becomes `Links`, the file gains `"placement": "frontmatter"` beside the heading, and the property and deletion settings, at their defaults, are not written
