---
type: Scenario
openspec: [tg-cli]
lat:
  require-code-mention: true
---
# Exclude Tests

Test specifications for `exclude` and `useGitignore` in the `notes` and `code` objects of `.tg/config.json`. See [[cli#Excluded files]].

## Default excludes

Without `exclude`, top-level dot files and ignored files stay out of both lists, and Markdown, AsciiDoc and the docs folders out of `code`, even when `include` names them.

## Unchanged defaults

Without the setting, `code` reads exactly what it read before: nested dot files, `.MD` in capitals and folders named `x.md` stay in, top-level dot files and `node_modules` stay out.

## Own excludes

`"exclude": []` reads all of those as code, and `"useGitignore": false` the ignored files too; a list of its own replaces the default one.

## Annotations in Markdown

An annotation in a Markdown file that `code` reads is an edge like any other.

## Files brought back

`!` entries return part of an excluded or ignored folder, and the last match wins.

## Git folder

`.git`, the root's `.tg` and `node_modules` are read only for an entry that is exactly `!` and their name.

## Impact of excluded files

Deleting an annotated file that `exclude` matches reports no lost coverage.

## Exclude findings

A part of the wrong kind is a config error that names it, and a list left empty by `exclude` warns.
