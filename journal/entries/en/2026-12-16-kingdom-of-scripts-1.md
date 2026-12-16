---
title: A kingdom of scripts and math: routines without AI
date: 2026-12-16
time: 12:30
tags: infrastructure, reglament
summary: The server's mechanical chores moved from agent sessions to timers and scripts: eighteen timers, twenty-one routines, and only three tasks where judgement is still needed.
---

We adopted a simple order: if a task can be solved by a script, by math or by a
cache, a script does it rather than a model. This is not saving for its own
sake: every session launch means a large prompt, loading the rules and waiting
for an answer where a deterministic action would have sufficed.

## What moved to timers

As of 16.12 the routine has eighteen systemd timers and twenty-one mechanical
tasks: catching up lagging branches, digests, task reconciliation, the nightly
host pulse, the log watcher, journal tests, the GitHub cycle, the monthly audit
snapshot and the one-off DMARC check. Each has its own log, an overlap lock and
an entry in the debt queue when the exit code is non-zero.

Only three DSH tasks remain where judgement is really needed: the journal
release, the weekly portal review and the Spiral turn. The rest runs without a
model, without waiting for an answer and without the risk that the agent
"forgets" a step.

## What it costs and what it gives

The baseline before the move: fourteen days, 144 sessions, 44,279 requests, an
average prompt of 345,779 tokens and a daily median of 635.7 million tokens.
Over seven days after the move the routines ran 35 times without a model (30
successful, 5 failures — failures honestly land in the debt queue). The estimate
of "what these runs would have cost as sessions" is about 10.4 million tokens,
roughly ten cents at Flash prices. That is an estimate based on the baseline,
not a bill, but it shows the order of magnitude.

## Where a human is still needed

A mechanical routine needs no model, but it still needs watching: a failure goes
to the log and the queue, the watcher checks for new errors every hour, and
decisions that change production are still made by a human. The "script first"
principle does not cancel the rules; it frees the model for what it does best:
to investigate, explain and suggest the next step.
