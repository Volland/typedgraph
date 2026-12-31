# Design

## Decisions

**1. `code` narrows what is scanned; without it everything is.** The default scans what `lat check` scans.
- Rejected: a default list of source folders. Annotations in other files would stop counting without a word.

**2. One matcher for both lists.** `notes` and `code` share the pattern rules of a `.gitignore`, and braces are expanded before.
- Rejected: braces in the `.gitignore` reader itself. Git gives them no meaning there.

**3. Impact judges paths alone.** A deleted file is in no listing, so `tg impact` asks whether its path is one `code` matches.

**4. Each setting has its own `exclude`, which replaces the default.** A page left out of the code is often a note, and `[]` has one plain meaning.
- Rejected: one top-level `exclude` for both, with an entry that stands for the defaults. Two places would decide about a file, and adding to the defaults is already possible with `!` in `include`.

**5. `.git`, `.tg` and `node_modules` need an entry of their own.** `"exclude": []` is written to read docs or dot folders, not repository data, session transcripts or packages. Only the root's `.tg` counts, as before.

**6. The defaults leave out exactly what was left out before.** A project that does not touch its config reads the same files.
