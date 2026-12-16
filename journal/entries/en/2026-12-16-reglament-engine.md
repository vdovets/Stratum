---
title: The engine that runs without AI
date: 2026-12-16
time: 01:56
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

## What was added during the day

By the evening of 16 December six more timers had joined the first six. The log
watcher (`log-watch`, hourly) reads the reglament run journal and logs, remembers
what it has seen in `state.json` and does not repeat the same signal; for a new
error it picks three similar cases from the local semantic search and briefly asks
a cheap model what to check. If OpenRouter fails it asks our direct DeepSeek key,
and if no AI is available at all the signal is still delivered — without the one
sentence of explanation. Normal is silence.

Then four more: the debt sweep (`debt-sweep`, Sunday) moves open queue lines to
the backlog as a separate PR without touching the queue itself; the portal pulse
(`portal-pulse`, daily) checks the live response, the build, links and the age of
the last deep run; analytics refresh (`analytics-refresh`, 09:00) bumps the portal
version and deploys it; the journal polygon (`journal-polygon`, 01:00 and 13:00)
runs the automated tests and brings statuses as a PR.

## The numbers

As of the morning of 16 December the task registry has 22 rows: 17 system jobs
and 5 AI sessions where judgement is needed. The host has 14 systemd timers
enabled; DSH has 5 active schedules left (GitHub loop, journal release, portal
loop, Spiral and DMARC). We count savings honestly: at the time of this note the
run journal has four first runs without a model — the baseline estimate gives
about 1.4M tokens (roughly one cent at the cache-read price). The real figure
will accumulate until the weekly report: the `savings-weekly` timer sends it by
email and into the "Saved" Telegram topic. The median daily spend is still above
the baseline — that is noise from all sessions, not a reglament effect; we do not
judge by it.
