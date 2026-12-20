---
title: Local mini-AI — part 2: what qwen already handles
date: 2026-12-21
time: 01:00
tags: infrastructure, ai, tokens
summary: Five optional tasks — handoff draft, debts, facts, explanations and report — moved to local qwen2.5:1.5b; a disabled toggle, timeout or error returns a deterministic fallback.
---

Yesterday we put a small local model on the server. Today it already does part of
the draft work — but only where an error cannot break the process: every task is
disabled by default, and on failure the old deterministic result comes back.

## Five tasks behind toggles

The "AI offload" tab has a master switch and five toggles: a handoff draft for a
new session, classification and prioritisation of open debts, extraction of 3–5
facts from text, an explanation of an A/B measurement or a failed check, and a
short "done / left / risks" status draft. The master switch is on, the tasks are
off: the owner enables them one by one.

## How it works

The model is `qwen2.5:1.5b-instruct` on local Ollama, 0 cloud tokens. Requests
are short: temperature 0.2, up to 120 tokens for the answer, a 60-second timeout
by default (12 seconds for the handoff draft). The same set is callable from the
`scripts/local-ai-tasks.mjs` command line and from the plugin; for the A/B
measurement `token-tweaks-ab.mjs` uses the `localAiExplain` toggle, while the
`--local-ai` flag stays explicit.

## Why it is safe

Local AI is never on the critical path: a removed toggle, a timeout or an Ollama
error returns deterministic text and exits 0. Checks: `node --test` across seven
packages — 32/32, `infra/dsh-*` — 238, `one-gate` — 10/10, `local-ai-tasks` —
3/3. Rollback is a profile backup and removing the tab; the model stays on the
server, and the cloud for judgement is still a separate line item.

Math inside: first a script, then a small model, and only then a large one.
