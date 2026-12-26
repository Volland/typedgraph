# Design

## Context

See proposal.md for the motivation. The guard may start in the main checkout while the agent works in a git worktree, so it already judges a path by every project the path is in. `tg section` finds a spec id with `specById` in `packages/cli/src/lookup.mts`.

## Goals / Non-Goals

**Goals:**
- What a role excludes by folder is closed to the agent's file tools too.
- One spec id works in all four reading commands.

**Non-Goals:**
- A security boundary. See [[cli#Roles]].
- Blocking files whose type is excluded, or single files. `exclude.types` is about nodes, and those files are blocked already.

## Decisions

**1. The role is looked for in every project the call touches, and the folders of all of them count.** A role may be declared only in the worktree the agent works in. When none declares it the call is blocked, and a broken role already blocks as an error of the config. This follows [[cli#Roles#Guard fails closed]].
- Rejected: only the project the hook starts in, which would block an agent whose role is new in its worktree.

**2. The guard reads the role at each call, though the server keeps it from its start.** A hook is a new process each time and has nowhere to keep it.
- Consequence: an `exclude` removed while the agent runs opens the folder to `Read` before the server restarts.

**3. An active change stays readable even below an excluded folder.** It is the draft under review, as [[openspec:tg-agent-integration#Draft readable behind a role]] says.

**4. The guard's message does not name the excluded folder.** A `Grep` on a parent folder would otherwise tell a `silent` role what it hides.

**5. `tg refs` on a requirement counts links to that requirement only, not to its scenarios,** as `tg section` does.

## Risks / Trade-offs

- [`reviewer` grows with every active change] → `tg role list` warns when it passes its budget.
