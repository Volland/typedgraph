# Design

## Decisions

**1. `code` narrows what is scanned; without it everything is.** The default scans what `lat check` scans.
- Rejected: a default list of source folders. Annotations in other files would stop counting without a word.
- Rejected: `code` entries that bring in Markdown. Annotations in Markdown are examples.

**2. One matcher for both lists.** `notes` and `code` share the pattern rules of a `.gitignore`, and braces are expanded before.
- Rejected: braces in the `.gitignore` reader itself. Git gives them no meaning there.

**3. Impact judges paths alone.** A deleted file is in no listing, so `tg impact` asks whether its path is one `code` matches.
