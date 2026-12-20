---
status: published 2026-12-19 /2026-12-19-token-practices
title: Token optimization practices: what worked and what else is possible
date: 2026-12-17
tags: infrastructure, tokens, process
summary: A token is like Bitcoin: what already saves (scripts instead of AI, MCP gateway, presets, rules diet, local embeddings) and a short list of what else can be done.
---

We stopped arguing "is it expensive" — 1 token is like 1 Bitcoin, and that became
the decision criterion. Script, math, cache or preset first; AI only where
judgement is needed.

## What already works

- **Scripts instead of sessions:** mechanical routines run on systemd timers; 35
  runs in a week without a model — an estimated ~10.4M tokens saved.
- **MCP gateway:** one client and 3 meta-tools (~174 tokens) instead of ~51,200
  tokens of MCP schemas; the Perplexity proxy exposes 4 tools (~0.3k) on demand.
- **Presets:** "Minimum" is 40 tools / ~7.3k tokens against ~12k for a regular
  session; the set is fixed at session start to keep the prefix cache alive.
- **Rules diet:** `AGENTS.md` slimmed from 55,127 to ~11,000 bytes; guards watch
  limits and send a weekly report.
- **Local AI:** `bge-m3` searches by meaning, `qwen2.5` handles short micro-tasks;
  the cloud stays where quality matters.
- **Context hygiene:** new topic — new session, handoff ≤40 lines, windowed reads,
  short replies, stable prefix.

## What else is possible

- `tool_search` and deferred tool loading on Flash;
- a cache of ready answers keyed by input hash;
- script-collected facts for the journal and cross-test before calling a model;
- periodic review of large rule sections and tool descriptions.

The key is measuring before and after: `token-report --schema`, `schema.total`,
the "Saved" report. Math inside.
