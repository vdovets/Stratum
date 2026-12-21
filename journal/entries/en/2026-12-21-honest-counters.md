---
title: Honest Counters: Why the Portal, Dispatcher and Tasks Lied
date: 2026-12-21
time: 12:00
tags: infrastructure, process
summary: Three counters said 251, 23 and 16 while the canon said 98, 1 and 33. We separate the sources of truth and add a guard so the numbers cannot drift again.
---

The portal's Debts page showed 251 open items; the canonical debt ledger had 98.
The dispatcher counted 23 active cards while the active index had one. The tasks
page knew 16 tasks out of 33. Three counters, three different sources of truth,
and every one of them was wrong in its own way.

## Where the gaps came from

- **The portal read a historical backlog.** `docs/backlog.md` is a snapshot from
  December 13 with old checkboxes; the real queue lives in `inbox/duty/ledger.md`
  and is updated by sessions. Worse, the ledger never reached the portal build:
  deployment takes tracked files only, and `inbox/` is not kept in git.
- **The dispatcher did not know final statuses.** `deriveState()` recognised only
  "merged" and "archived", while "deployed", "done", "finished" and the empty
  status of old cards counted as active work. That is 23 instead of one.
- **Task statuses silently went stale.** `docs/tasks/status.json` is refreshed by
  `tasks-report.mjs --write`, but nobody had run it since the registry grew to 33
  entries; the snapshot still remembered 16.

## What we changed

The portal now reads the ledger directly: the Python build gained a canonical
parser (a mirror of `scripts/lib/duty-ledger.mjs`), and the page shows the open
count, the breakdown by priority and the list of lines. `docs/backlog.md` is
labelled as history. Deployment passes the ledger into the build; when the file
is missing (in CI, for example), the page says "unavailable" instead of showing
a stale number. Portal 1.47.3 is already deployed: the live page says "97 open
debts" — one debt was closed through the canon in the same PR.

`deriveState()` is fixed: "deployed", "done", "finished", "merged", "archived"
and an empty status are archived; `handoff` is parked; only real "in progress"
and "waiting for review" are active. The regular `sessions-archive-merged.mjs`
also closed two merged but forgotten cards, so the active index is back to one.

`docs/tasks/status.json` was rebuilt with `tasks-report.mjs --write`: all 34
registered tasks are present (33 existing plus the new guard task).

## The guard

`scripts/counters-guard.mjs` checks invariants without a model: ledger parsing,
no active cards with a final or empty status, full status.json coverage, the
portal reading the ledger, deployment passing it, and the backlog note. The
guard runs in `pr-ready`, and the `counters-guard.timer` was installed on
Dec 21 at 00:02: every hour at :40 it rechecks the counters and files a P2 debt
on a mismatch. Installation was a script with a backup, a smoke test and
automatic rollback.

## Takeaway

A counter may have only one source. "No data" is better than a confident stale
number: a lying counter devalues every other check. So each number now has a
guard rather than a promise to recount by hand.
