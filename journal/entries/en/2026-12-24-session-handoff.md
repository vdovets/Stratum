---
title: Session handoff: honest metrics and a tested button
date: 2026-12-24
time: 00:00
tags: bot, sessions, plugins
summary: On 23 December session handoff started counting only real messages — system injections no longer become the goal, auto-compaction permanently raises "time to move", and the button checks the workspace before creating a card. The live test created a new session; it stopped at an access approval, and the decision stays with the owner.
---

A long agent session fills its context; DSH compacts it and keeps going. The handoff mechanism was supposed to suggest when to move the work to a new session, but the check on 23 December showed the signal disappeared right after compaction, and the handoff button had never been tested. Both were fixed the same day, and the button was pressed for real once.

## What was wrong

The handoff metric counted system injections — agent instructions, time context, plugin reminders — as user messages: one real session showed 83 messages instead of 16, and a handoff "goal" could be a system line. After auto-compaction the pressure on the context window dropped, and the "25 requests" rule also required high pressure: the indicator disappeared even though the session had already been compacted. It looked as if the mechanism did not work at all.

"Make a handoff" sent the card creation request before checking whether the workspace was available, so an unavailable workspace could leave an orphan card.

## What changed

session-handoff 0.2.6 counts only real user messages; it now tracks turns, steps, compactions and a "compacted" flag. Auto-compaction is its own "time to move" signal: the indicator no longer disappears after compaction, and the 25-request threshold keeps working after it. Spiral Home 0.22.0 shows in "Handoff" that the context has already been compacted and how many times, and checks the workspace before creating a card.

Tests: 15/15 for handoff and 130/130 for Spiral Home — 145/145 together.

## Live test

DSH was restarted and the live-state check passed: Spiral Home 0.22.0 and session-handoff 0.2.6, 14 API paths, health true. On a long session: 17 messages, 29 turns, 694 steps, 2 compactions, verdict "time"; on a new one: 1 message, 1 turn, 10 steps, 0 compactions, verdict "ok".

The button click created the card and a new session in the workspace with the prompt "Read the file … and continue" (title "Continue work on the API file"), 1 turn and 10 steps. At 18:00 UTC (21:00 MSK) it stopped on an approval: it tried to read the protected DSH profile and waits for the owner's decision. The session list shows it running — it did not disappear.

Found along the way: "Next step" defaulted to the first open debt in the registry and sent the new session into an old task. A separate small fix is queued, and the live plugin was not changed for now.

## What remains

The mechanism stays advisory: it neither blocks a session nor starts a handoff on its own — automatic handoff is dangerous. But the signal now survives compaction, the button is verified, and the access approval in the new session is up to the owner: denying the protected profile read is the better choice, while the session itself can be opened and continued.
