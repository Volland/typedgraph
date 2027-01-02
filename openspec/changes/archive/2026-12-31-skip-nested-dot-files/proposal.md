# Proposal

## Why

`tg` leaves out dot files and folders at the top level but reads nested ones, such as `packages/a/.storybook/`. `lat check` reads none, so the two disagree about annotations there.

## What Changes

- Without an `exclude` of their own, `notes` and `code` leave out dot files and folders at any depth.

## Capabilities

### New Capabilities

### Modified Capabilities
- `tg-cli`: the default excludes hold at any depth.

## Impact

`packages/cli`. A project that keeps annotations or notes in nested dot folders sets `exclude` for them.

Binds: [[cli#Excluded files]], [[cli#Compatibility contract]].
