# Proposal

## Why

`tg sessions` loses what a person writes while Claude Code works. In one long chat it found 66 of 138 messages. Missing were all 71 sent during the agent's work and the one set of answers to `AskUserQuestion`. `tg sessions status` showed "skipped records: none", so nothing pointed to the loss. `tg harvest` and evidence anchors read the same turns and missed the messages too.

Claude Code stores a message sent during its work as an `attachment` record of type `queued_command`. The requirement [[openspec:tg-sessions#Normalized turns]] has all attachments ignored, because some hold account and credential data.

## What Changes

- **Queued messages are turns.** `tg sessions show` and `search` find them, marked as sent while the agent was working. Notifications and messages from other agents are not taken for the person's. Every other attachment stays unread.
- **Answers to questions are the person's words**, a new turn kind `answer`, still tied to the question.
- **Existing anchors keep their meaning.** Queued messages are numbered between the turns around them, as `#t42.01`, and start no episode.
- **`tg sessions status` counts attachments that may hold lost messages**, and sessions an older tg cached as not indexed. `tg sessions index` reads those again when their transcript still exists.
- **`tg:private` and `tg:no-index`** also work in queued messages and answers.

An older tg reports an anchor such as `#t42.01` in the docs as invalid.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `tg-sessions`: queued messages and answers are turns, and their loss would be counted.
- `tg-harvest`: detectors read queued messages as prompts, and do not cite answers.

## Impact

- **Code:** `packages/core/src/sessions/`, `packages/cli/src/sessions-cache.mts`, `sessions-view.mts` and `harvest.mts`.
- **lat.md sections touched:** [[cli#Sessions]], [[cli#Sessions#Numbers between turns]], [[cli#Sessions#One shape of attachment]], [[tests/tg-sessions]].
- **Binding constraints:** [[session-constraints#Transcripts hold secrets and personal data]] and [[session-constraints#Vendor transcript formats]].
- **Requirements added:** [[openspec:tg-sessions#Queued messages]] and [[openspec:tg-sessions#Answers to questions]].
- **Requirements modified:** [[openspec:tg-sessions#Normalized turns]], [[openspec:tg-sessions#Tolerant readers]], [[openspec:tg-sessions#Episodes]], [[openspec:tg-sessions#Redaction before caching]], [[openspec:tg-sessions#Incremental index]], [[openspec:tg-sessions#Session anchors]] and [[openspec:tg-harvest#Candidate detectors]].
- **Out of scope:** what the harvest detectors make of the new prompts, and the reason a person gives when refusing a tool other than `AskUserQuestion`.
