---
type: Scenario
openspec: [tg-cli]
lat:
  require-code-mention: true
---
# Config Files Tests

Test specifications for the `notes` and `code` file lists of `.tg/config.json`. See [[cli#File lists in the config]] and [[cli#Code files]].

## Files folders and braces

Entries name files, folders, globs of folders and brace groups, nested ones too; `!` takes files out and the last match wins.

## MDX entries

`docs/**` reads `.md` and `.adoc` only, an entry ending in `.mdx` adds the MDX pages, and a `!` folder takes them out.

## Code setting

Only files matched by `code` are scanned, Markdown never is, and without the key every other file is, MDX included.

## Code findings

`code` entries that match nothing give a warning, and a value that is not a list of strings is a config error.

## Impact outside code

A diff that removes an annotation from a file outside `code` reports no lost coverage.
