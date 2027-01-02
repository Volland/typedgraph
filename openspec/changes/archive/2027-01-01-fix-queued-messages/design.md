# Design

## Context

See proposal.md for the motivation. Turns are numbered in the order they are read, and evidence blocks in the docs cite those numbers. The docs travel with git, while the cache is local and may have been written by another tg version.

## Goals / Non-Goals

**Goals:**
- Every message a person sent is a turn, and no other sender's is taken for one.
- Anchors already written keep naming the same turns.

**Non-Goals:**
- Changing the detectors of `tg harvest`.
- Recovering messages of cached sessions whose transcript is gone.

## Decisions

**1. Queued messages are numbered between whole turns, as `42.01`.** Motivated by [[cli#Sessions#The quote travels with the edge]]: an anchor is in the docs for good.
- Rejected: counting them like other turns. Every later anchor would silently name another turn.
- Rejected: mapping old numbers to new ones in the cache. An anchor does not say which numbering it uses.
- Rejected: finding a moved turn by its quote. Short quotes occur more than once, and `tg harvest` and the graph resolve anchors without one.
- Two digits, so that `42.10` follows `42.09`, and the number compares and sorts as a plain number.

**2. A queued message starts no episode.** It was sent during the work of one. The numbers of episodes, and the files and commands each holds, stay as they are.
- Rejected: an episode per message, which would shift every `#e` anchor and split work in the middle.

**3. One shape of attachment is allowed, by sender.** Motivated by [[session-constraints#Transcripts hold secrets and personal data]]. A message is read only when its record says a person sent it. One with an unknown sender is counted, not guessed.
- Consequence: a transcript from a release that records no sender shows a skipped count in place of the messages.

**4. An answer replaces the tool result in place, as its own kind.** A `prompt` would start an episode and lose the link to the question. A second turn would repeat the text. The text stays whole, so a quote already taken from it still holds.

**5. A privacy marker counts wherever the turn holds it.** The text of an answer repeats the agent's question, and the two cannot be told apart safely.

## Risks / Trade-offs

- [An older tg calls `#t42.01` an invalid anchor] → it says so in `tg check` instead of resolving it to a wrong turn.
- [`tg harvest` takes a queued message after a refused call as its reason, though it may be about something else] → left to a change of the detectors.
