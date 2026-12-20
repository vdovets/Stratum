---
title: Guards on math: how three reviewers moved to scripts
date: 2026-12-21
status: опубликовано 2026-12-21 /2026-12-21-guards-math
tags: infrastructure, tokens, process
summary: Logic, Navigator and Methodist review a session; most facts are now collected by a script, and the model judges only what code cannot check.
---

Three guards work at the end of a session: Logic checks coherence, Navigator
checks alignment with the owner's request, Methodist checks process and repeats.
Before, each one re-ran commands and retold facts; now `node scripts/guard-facts.mjs`
collects the facts.

## What moved into a script

One brief contains the session card and its check, `portal-sync`, links, claims of
neighbour sessions, the diff, changed file names and the "In plain words" count.
The script exits with code 1 if the card, portal, links or the "Portal" plan item
is wrong. Guards get one file and judge only what is not deterministic:
contradictions, owner expectations, process lessons.

## Rules diet is a guard too

`agents-diet.mjs` runs weekly, measures `AGENTS.md`, shows the largest sections
and the trend, sends a full report by email and a short line to Telegram; when it
is bloated, it exits 1 and records a debt. The rule "only a short mandatory rule
and a link go into the main file" is backed by limits.

## What stays with a human and the model

A script does not decide whether the work matches the request or which lesson
becomes a new rule. That is judgement — but now cheaper: the model no longer pays
for arithmetic and repeated fact collection. Math inside.
