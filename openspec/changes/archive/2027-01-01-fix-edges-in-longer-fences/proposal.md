## Why

Documentation shows a fenced block by putting it in a longer fence. `tg` ended the outer block at the inner fence, so edge lines and `@tg:` comments shown as examples became edges, and an odd number of inner fences hid the real edges after them.

## What Changes

- A fenced code block ends only at a fence of the same character that is at least as long and has nothing after it, as in CommonMark.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `edge-parsing`: where a fenced code block ends.

## Impact

- Modifies [[openspec:edge-parsing#Non-edge text is ignored]].
- lat.md sections: `tests/edge-parsing`.
- `packages/core`: `parseEdges`.
