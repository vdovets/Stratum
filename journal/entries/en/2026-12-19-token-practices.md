---
title: Token optimization practices: what worked and what else is possible
date: 2026-12-19
time: 12:00
tags: infrastructure, tokens, process
summary: In 7 days 209 mechanical runs without a model (199 successful) — an estimated ≈68.9 million tokens; the MCP gateway and presets already save, while the rules file grew from 12,996 to 14,465 bytes in a day.
---

We stopped arguing "is it expensive" — 1 token is like 1 Bitcoin. Script, math,
cache or preset first; AI only where judgement is needed.

## The week in numbers

The weekly "Saved" report for 7 days (window since 12.12): **209 runs without a
model** — 199 successful and 10 failed. Most often these are the PR lag check
(83) and the log watcher (83). The "if these were sessions" estimate is **≈68.9
million tokens** based on the 199 successful runs (≈$0.66 at Flash prices). The
16.12 report had 35 runs and ≈10.4 million — almost a sixfold growth.

## What already saves

- **MCP gateway** — one client and 3 meta-tools: the schema is 697 characters
  ≈174 tokens instead of ~51,200; inside there are 9 upstream servers.
- **Presets** — "Minimum" after the deferred tweak and the set restriction: 10
  tools and ≈2,942 tokens (17.12) instead of the early 40 and ≈7,320.
- **Perplexity proxy** — 4 tools and 345 tokens instead of 34 and 6,844.
- **Rules diet** — `AGENTS.md`: on 16.12 it slimmed from 55,127 to 11,960 bytes,
  by 18.12 it grew to 12,996, by 19.12 — **14,465 bytes** (≈3,807 tokens) against
  a 16,384 limit. A guard and a weekly report watch the limit.
- **Local AI** — `bge-m3` and `qwen2.5:1.5b-instruct`: `qwen` weighs ~986 MB,
  together ~1.32 GiB against a 3 GiB limit; 11 GiB RAM, 6 CPU; a CPU answer takes
  ≈21 s.
- **Context hygiene** — new topic — new session, handoff ≤40 lines, windowed
  reads, stable prefix.

## What else is possible

- An A/B measurement of tweaks on long sessions: at least 10 long sessions are
  needed; on 16.12 there were 5 sessions, 1 long out of 10.
- A cache of ready answers keyed by input hash — still an idea, no script yet.
- Extend script-collected facts for the journal and the cross-test before calling
  a model.
- Watch the rules growth: 14.5 KB out of 16.4 — review big sections before the
  guard turns red.
- Deferred loading works only on Flash; V4 Pro and OpenRouter get no effect.

## How to measure

`token-report --schema`, `schema.total`, the "Saved" report. The report honestly
warns: the daily median grew to 1.4 billion tokens (+119.6% against the 16.12
baseline) — that is noise from all sessions, not the effect of saving. The key
is measuring before and after; math inside.
