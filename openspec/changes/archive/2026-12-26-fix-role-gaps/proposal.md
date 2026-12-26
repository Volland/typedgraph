# Proposal

## Why

A review of `add-agent-roles` and `add-role-mcp` before their release found three gaps:

- **The read guard ignores its role.** `tg hook claude PreToolUse --role <name>` never reads the name. A folder in the role's `exclude.folders` that holds plain files, such as the `docs/private` of the documented example, stays readable, and a role that does not exist is accepted.
- **`tg refs` and `tg expand` reject spec ids** that `tg section` accepts. `tg expand` then asks the user to correct a reference that is right. The prompt hook runs `tg expand`, so this also happens without a role.
- **This repository's `reviewer` and `security` roles see no requirement.** The selection that passed the experiment held Constraints, what they constrain and the touched requirements.

## What Changes

- **Guard:** blocks the folders the role excludes, in every copy of the project, and blocks every call when the role is unknown or broken.
- **`tg refs` and `tg expand`:** accept the id of a requirement or scenario, looked up in the specs only, with and without a role.
- **Roles of this repository:** `reviewer` sees the requirements of active changes in place of all Concepts, and `security` the requirements that say what tg must not do with sessions, writes and pull requests.

A text whose spec refs made `tg expand` exit 1 now expands. Nothing else changes for a project without roles.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `tg-agent-integration`: the guard follows its role, and `tg_refs` and `tg_expand` cover requirements.
- `tg-check`: `tg refs` and `tg expand` accept spec ids.

## Impact

- **Code:** `packages/cli/src/read-guard.mts`, `packages/cli/src/commands/hook.mts`, `packages/cli/src/commands/read.mts`.
- **Config:** `.tg/config.json`.
- **lat.md sections touched:** [[cli#Roles]], [[cli#Roles#Guard fails closed]], [[cli#Roles#Spec ids are looked up in specs]], [[tests/tg-roles#Read guard]], [[tests/tg-check#Spec ids]].
- **Binding decisions:** [[cli#Roles#Guard fails closed]], [[cli#Roles#A broken role is dropped whole]] and [[cli#Roles#Spec ids are looked up in specs]].
- **Requirements modified:** [[openspec:tg-agent-integration#Role read guard]], [[openspec:tg-agent-integration#Role requirement lookup]] and [[openspec:tg-check#Refs and expand]].
- **Out of scope:** `CLAUDE.md`, `CONTEXT.md` and other prose outside the docs stay readable unless a role excludes their folder.
