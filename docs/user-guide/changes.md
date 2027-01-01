---
description: "See which decisions and requirements a code change affects."
icon: git-compare
---
# Changes and review {#changes}

*Ask the graph before an edit, after it and in the pull request.*

These commands read the typed graph from the side of a change. They read git and files and never write. Each has a `--json` output, and all but `tg role` have `version: 1` in it and an MCP tool that returns the same JSON as structured content. With `--since <ref>` they compare the working tree, uncommitted and untracked files included, with the merge base of `<ref>` and `HEAD`, as a pull request does.

Every option is listed in [Trace and review](cli/trace.md).

|  |  |
| --- | --- |
| `tg context [<target...>] [--since ref] [--budget n] [--format md\|json]` | **Before an edit.** The intent that binds a file, `path#symbol`, section or requirement: constraints first, then decisions with their reasons, requirements, known debt with tickets and deadlines, owners, scenarios and tests. Ranked, each item cited with file and line, and cut to a token budget (default 1500). Quoted doc text is marked as documentation, not instructions. MCP: `tg_context`. |
| `tg impact [<target...>] [--since ref \| --staged] [--tests]` | **After an edit.** For each changed declaration, the requirements and decisions it implements, their scenarios and tests, binding constraints, contradictions and the docs that explain them; for changed docs and specs, the code that points at them; the coverage the diff removes; and the test files to run (`--tests` prints only those, for a test runner). MCP: `tg_impact`. |
| `tg drift [--since ref] [--as-of date] [--strict] [--format text\|json\|sarif]` | **Over time.** Relations that may no longer hold: code changed after the requirement or decision it implements (`stale-intent`), a symbol changed after the section that describes it (`stale-doc`), code implementing a superseded decision, and a `-contradicts` edge past its `until` date, month or quarter (`contradiction-expired`, an error). Once someone has re-read the code, the suggested `{reviewed: "fp:…"}` on the annotation records the declaration's fingerprint and the warning stays quiet until the code changes again. `--since` limits warnings to edges the diff touches; expired debt is always reported. A shallow clone skips the edges it cannot judge and says how many. MCP: `tg_drift`. |
| `tg review --since ref [--approvers logins] [--format text\|markdown\|json] [--repo-url url] [--head sha] [--max-bytes n] [--as-of date] [--strict]` | **In the pull request.** One report: requirements and decisions touched with their tests, binding constraints, lost coverage, tests to run, the typed doc edges the diff adds and removes, drift, expired debt and the trace gaps of touched requirements. A `decided_by` the diff adds must name a person whose handle, the first `@login` in their section's leading paragraph, is in `--approvers`. `--format markdown` is a pull request comment: it starts with `<!-- tg:review v1 -->`, links to files at `--head` under `--repo-url`, escapes doc text so it never pings anyone, and stays under `--max-bytes` (default 60,000) by cutting the least important parts first. MCP: `tg_review`, so an agent can review its own branch before opening the pull request. |
| `tg role list \| show \| resolve \| agent` | **For a focused reviewer.** What one kind of agent or person sees of the graph. See [Roles](roles.md). |
| `tg trace --html <dir> [--repo-url <url>] [--ref <ref>]` | The same trace as a static site for readers without a terminal: coverage per capability, a gaps page and `trace.json`, with links to the code. No scripts and no outside requests. [This project's own report](https://typedgraph.org/trace/) |
| `tg trace [<capability...>] [--gaps] [--strict]` | For each requirement of your [spec frameworks](../../site/src/content/pages/spec-frameworks.md), the code that implements it, the tests that verify its scenarios and the lat.md files that explain it. MCP: `tg_trace`. |

Exit codes follow the other commands: 0 when nothing fails, 1 on errors (expired debt, an unapproved decision, a requirement the diff leaves without code) or on warnings with `--strict`, 2 on bad input such as an unknown ref.
