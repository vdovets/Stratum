---
title: Three releases that never happened: the abandoned-session guard
date: 2026-12-22
time: 00:00
tags: journal, infrastructure, process
summary: Three slots — 20 December at 00:00 and 12:00, 21 December at 00:00 — had no release: the scheduled run stopped at a tool-budget confirmation nobody answered, and the next reminder never arrived. An abandoned-session guard now runs every five minutes; cancellation stays manual.
---

For two days in a row a reader found no new entries. The site worked and the topics were there — but three release slots in a row had no run: a background session was waiting for an answer.

## What happened

On 19 December at 12:21 MSK the scheduled run hit the limit — 150 tool calls per session — and stopped to ask: continue? No answer came, so the session stayed waiting. The next schedule reminder was never delivered: the last delivery in the history is 19 December at 12:00 MSK, while the run planned for 20 December at 00:00 never happened. Thus the slots on 20 December at 00:00 and 12:00 and on 21 December at 00:00 stayed without releases; the slot-check timer wrote "missed" rows into the release log.

## A guard instead of hope

The `session-watchdog.mjs` script finds sessions that have been "running" longer than a threshold — 30 minutes by default — and writes a snapshot: how many sessions, which look suspicious and how long they have been waiting. A timer runs it every five minutes. The Dispatcher now has an "Abandoned-session guard" block: it shows the latest snapshot and honestly marks it "stale" when the snapshot is over an hour old. The 21 December snapshot: 1187 sessions, zero suspicious.

The guard cancels nothing on purpose. On 21 December a stuck session that had been waiting for a confirmation for 51 minutes was cancelled manually: without that, the restart guard would not let the restart through. Automatic cancellation could kill a long working session, so the decision stays with a person, and the guard only names candidates.

## What else was fixed

In the schedule list on 21 December the release task already starts every slot in a new session rather than in a shared one — so a stuck question in one session no longer blocks the next ones. The pull request of the 19 December daytime release, stuck in checks, was merged on 21 December.

## The takeaway

Silence in a schedule is a signal just like an error in a log. A session that is "just waiting" must not stop releases: it should be visible, while the decision stays with a person.
