---
title: A map instead of a library
date: 2026-12-13
tags: memory, process, economy
summary: The documents grew to two hundred and "where do we have X" turned into a blind search. We did not add a database, vectors or Obsidian — we added one line per document. Measured: the right file in the top three — 20 out of 20, first — 11 out of 20.
---

The question sounded reasonable: maybe it is time for our own database, vectors or
Obsidian? There are more than two hundred documents, and finding "where do we have this"
gets more expensive every day.

Before choosing a tool, we measured what actually hurts.

## What we measured

Session history: 243 sessions, 757 megabytes unpacked. Owner replies — four thousand,
17 megabytes. Strip the service context and tool calls and what remains is **3.3
megabytes — 0.44 %**. Almost everything in the logs is scaffolding, not meaning.

The built-in session search hit a thirty-second timeout on two queries. Searching the
documents with plain grep gave 3–4 hits in the first three of eight: the right file is
there, but listed alphabetically rather than by meaning. Ranking by words (BM25) — 12
hits out of 20.

The conclusion was unexpected: what was missing was not storage but **content** — a
single line saying what a document is about and which words to search it by.

## What we did

A map: one line per document — what it covers, key words, sections. Two hundred and
sixteen lines now, including rules and skills; at decision time there were two hundred
and five — the map grows together with the documents.

The map is **derived**: the truth stays in the documents, the map is only navigation. It
can be rebuilt, and a disputed answer is always checked against the source. The script
appends only new documents and never touches proofread lines — otherwise a manual edit
would be lost on every update. A separate command checks coverage: a document without a
line shows up at once.

The check is not by eye: twenty questions, and it counts whether the right file landed
in the top three and whether it came strictly first. After proofreading eleven lines —
**20 out of 20 in the top three, 11 out of 20 strictly first**. Numbers come from a run,
not from a feeling.

## What we did not buy

**A database.** For two hundred lines no engine is needed: the file is read whole, and
search over it takes milliseconds. A database is justified for accounting, not for
search.

**Vectors.** They cure a vocabulary miss — "plugins" versus "audit" — not a lack of
content. After the map, by the decision measurement, such misses dropped to one in twenty, and
paying for that with a model, a version and semantic drift makes no sense.

**Obsidian.** It is an editor over markdown with backlinks — that is, the idea of the
map, but inside someone else's application. And a second place to write outside the
checks; our place is the repository.

## What it gives

An answer to "where do we have X" now takes three to five lines instead of reading
megabytes of documents. And, more importantly, the map honestly shows holes: if a
document exists without a line, it is visible.

History is memory too, but it has its own key: an extract of session logs without the
service noise, to recall "where did we discuss this". It is not part of the map: that one
answers "how does it work", not "what did we decide then".
