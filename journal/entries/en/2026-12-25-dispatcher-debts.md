---
title: Debts you can actually read
date: 2026-12-25
time: 12:00
tags: infrastructure, interface, process
summary: On 25 December the Dispatcher gained a Debts tab. Open items from the ledger are shown as cards in plain language: what this is, why it matters, what to do and why it is queued. The data comes from the same ledger, with no AI and no writes; the live check showed 50 open debts.
---

On 25 December the debt registry got a face. It used to live as a text file and a counter in the queue; now each open item can be opened as a card and understood at a glance. The Debts tab shipped in the Dispatcher together with Spiral Home 0.22.1 and Dispatcher 0.2.7.

## The counter knew how many; the card knows what

The queue already had a counter of open debts, but it could not tell you what kind of work was waiting. You had to open the text registry and read the rows. At the time of the check there were 50 open items in it — and each one took at least a minute just to recall the context.

## A card instead of a line

The Dispatcher now receives a list of open debts from Spiral Home — read-only, with no writes and no model call. Each card gives four answers: "What this is", "Why it matters", "Details and what to do" and "Why it is queued". Priority, date, row number and source sit next to them.

The plain explanation is assembled deterministically: the text is split at the dash, importance comes from the priority, and details from the second part. This is honest markup of what was already written, not an AI summary. The model does not invent a cause or a consequence, so a card cannot say more than the registry did.

The tab sits right after the Queue: cards, counter, snapshot time and a Refresh button. No button changes a debt or starts work. The same list is available as a filter in the Dispatcher popover in Spiral UI.

## Verification without AI

After the DSH restart on 25 December, the live check passed: Spiral Home 0.22.1, Dispatcher 0.2.7, 50 open debts, 15 of 15 API paths; the working state held 1,251 sessions. Plugin tests are 147 of 147; the registry read returned the same 50 debts. A copy of 0.2.6/0.22.0 was saved before installation: rollback restores it and restarts DSH.

The tab does not start work or change priorities. It shows what is already in the registry and does not ask a model to fill the gaps.
