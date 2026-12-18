---
status: published 2026-12-17 /2026-12-17-local-ai
title: Local AI on the server: Ollama, qwen2.5 and bge-m3
date: 2026-12-17
tags: infrastructure, ai, tokens
summary: Alongside cloud models the server now has its own: bge-m3 embeddings for memory search and a small qwen2.5 for micro-tasks — no external bills and no data sent out.
---

Our analytical and engineering unit is on fire today: the server already ran the
`bge-m3` embedding model for semantic search, and now a small generative
`qwen2.5:1.5b-instruct` sits next to it. Everything is local, through Ollama.

## What it can do and what it costs

The model takes about 986 MB; with both models loaded they hold roughly 1.3 GiB
of memory against the container limit of 3 GiB; the server has 11 GiB RAM and 6
CPUs. A Russian answer about memory took 21.3 seconds on CPU — fine for
micro-tasks (a short diagnosis, a summary, a draft from facts), but not for
interactive work. For interactive work the cloud is still cheaper.

## Where it is already used

Semantic search builds its fragment index with `bge-m3`: the corpus is about
2.6–2.9 megabytes, roughly a million tokens, while the answer is five fragments
of a couple thousand tokens — hundreds of times less than reading the whole
corpus. A helper `local-ai.mjs` appeared, and the log watcher can call the local
model as the last fallback when cloud keys are unavailable: the signal still
reaches a human even without AI.

## When the cloud is still cheaper

A local model is not a replacement for a big one: it is slower and weaker at
complex reasoning. Its place is where a short answer from already collected
facts is needed and an external call is unwanted. Everything that requires
judgement and quality stays with the big model; the "script and math first, AI
where judgement is needed" rule has not changed.
