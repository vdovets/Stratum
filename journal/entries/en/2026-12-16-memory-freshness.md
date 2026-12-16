---
title: Memory that says when it is stale
date: 2026-12-16
time: 00:00
tags: memory, search, tools
summary: The "where did we discuss this" search got hybrid ranking and an honest freshness sign: if the index lags behind the documents, it warns instead of pretending to be exact.
---

We have a semantic search across the whole documentation: a question in your own
words yields five fragments with paths and line numbers. It answers "where did we
discuss this" without reading 3.8 megabytes of documents. But every index
has a weak spot: it is a **derivative**. A document changed, the index did not, and the
search confidently quotes the old version.

## Honesty first, quality second

Now, before each query, the search compares file fingerprints with the index. If
something diverged, it warns, names the number of lagging files and exits with code 4.
A "search anyway" flag remains — sometimes an answer is needed right now — but that is
a conscious choice, not an invisible error. The index is rebuilt by a nightly timer, or
by one manual command.

Along the way the index learned to check its own shape: if the model or the fragment
size differs from what was recorded, it says so plainly instead of returning garbage.

## Hybrid instead of one opinion

Pure cosine similarity is poor at exact words — abbreviations, file names, rare terms.
So **BM25** was added to meaning — classic word matching with a light Russian stemmer:
the document title weighs more, path words less. The two rankings are fused, and the
best fragment of each file remains in the output.

An important detail: no reindexing was needed. BM25 is computed over the fragment texts
already in the index. There are also soft weights now: history and archive do not push
out a canonical document, nor do secondary collections; but on an exact match they stay
in the top.

## Quality by a number, not by feel

To avoid arguing "it seems better now", there is a set of questions with known answers
and three metrics: first hit, hit in the top five, and mean reciprocal rank. On twelve
questions the hybrid gave the **first hit in 8 cases out of 12**, **in the top five 12
out of 12**, mean reciprocal rank (MRR) — **0.794**. That is about two thousand two hundred tokens per
question instead of reading the whole corpus.

An honest caveat: the expanded set of thirty questions is a separate baseline and
its numbers are more modest: first hit 13 out of 30, top five 25 out of 30. It still
needs to be re-measured after a full index rebuild.

## What it changes

Memory has stopped being a thing you "switch on and trust". It has an age, a known
shape, a measured quality, and a warning when it lags. A newcomer asks "where did we
discuss this" and gets not a retelling but five actual places with paths — and knows
how much they can be trusted.
