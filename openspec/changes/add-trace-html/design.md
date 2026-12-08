## Context

`tg trace --json` already returns, per requirement, the implementing code, verifying tests per scenario, explaining docs and status. The site (`site/`) is published by `pages.yml`. Spec text and doc text are written by anyone with commit access, and the report may be published publicly.

## Goals / Non-Goals

**Goals:**
- A page a non-developer can read: coverage per capability at a glance, then requirement by requirement.
- Safe to publish: nothing in the docs can inject script or load from elsewhere.

**Non-Goals:**
- A dynamic dashboard, history charts or trends over time; those need stored history, which belongs to the hosted tier.
- Rendering Markdown of requirement text beyond inline code; it is shown as escaped text with backticks kept.

## Decisions

**1. Render from the trace data, not the graph.** The HTML renderer takes the same objects `--json` prints, so the page and the CLI cannot disagree, and the JSON written next to the pages is exactly that data.

**2. No JavaScript.** Filters are separate static pages (`index.html`, `gaps.html`, one per capability); collapsing uses `<details>`. A strict `Content-Security-Policy` meta tag (`default-src 'none'; style-src 'unsafe-inline'`) makes that a rule, not a habit.

**3. Escape everything, link only to the repository.** Every string from specs, docs and code paths goes through one escape function; links are built only from `--repo-url`, `--ref` and repository-relative paths, after rejecting `..` and URL schemes in paths.

**4. Own the folder by marker.** The command writes `.tg-trace-html` with its version into the folder and refuses a non-empty folder without it, so `tg trace --html .` cannot overwrite a project. Files it wrote before that no longer apply are removed; other files are refused, not deleted.

## Risks / Trade-offs

- [Large projects produce many pages] → One page per capability, not per requirement; about 1 KB per requirement.
- [Pages show unreleased pending requirements] → Pending requirements are marked with their change name, as in `tg trace`.

## Migration Plan

Additive.
