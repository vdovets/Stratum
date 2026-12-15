---
title: The engine that runs without AI
date: 2026-12-16
tags: infrastructure, reglament, timers
summary: Mechanical tasks moved from conversations with the model to system timers: one run, one script, no AI session — with a log and a savings estimate.
---

For a long time "reglament" in Stratum meant the same thing: at a set time an AI
session wakes up, reads the rules, runs a ready script and reports back. A routine
"are any PRs behind?" check cost about as much as a conversation about
architecture. Attention and tokens were spent where a button press would do.

## What changed

Mechanical tasks are now started by systemd on the host. The
`infra/reglament/run.sh` wrapper enters the agent container, runs the command,
writes a log and leaves a debt line on a non-zero exit. Every run adds one line
to `runs.jsonl`, so "saved" can be counted instead of felt.

Since 15.12 the timers run: PR catch-up with auto-merge, morning and evening Plane
digests, audit digest, host pulse and the weekly "Circle" report. On 16.12 three
more joined: Plane-to-session reconciliation, monthly audit snapshot and the
weekly "Saved" report — by email and into a dedicated Telegram topic.

The task registry has 20 rows: 12 system jobs and 8 AI sessions where judgement
is needed. DSH still has 9 active schedules — the journal desk, GitHub loop,
Spiral, cross-test, analytics, portal pulse and loop, debt sweep and DMARC.

## Where to see it

The portal has a new page, "Engine and tasks": how the wrapper works, the task
registry with the last run, and the "Saved" block. The baseline is 14 days up to
16.12: a median day of 635.7M tokens and an average prompt of 345.8k tokens. The
savings figure is explicitly an estimate: one run without a model is roughly one
request with the average prompt and output; the median-day delta is noisy because
all sessions affect it.

Normal is silence: the timer runs, the log grows, nobody wakes up.
