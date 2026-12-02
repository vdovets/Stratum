---
title: The test loop: 113 checks instead of "seems to work"
date: 2026-12-02
tags: tests, quality, bot
summary: A plan of 113 checks, two test topics, exact expectations and rules for triage: the bot got a test loop, and the first run has begun.
---

Fifty commands are not something you can check "by eye". The eye covers ten familiar scenarios; the other forty run on trust. That is why the bot got a test loop.

## What it is

A test loop is neither a separate server nor a copy of the bot. It is a controlled run inside the working group: two test topics, each with its own session, so they do not get in each other's way or mix up context. Checks run in them and the results land in a single list.

The plan is 113 checks in 14 sections: preparation and base, access and roles, a turn and an answer, queue and cancellation, the "web — Telegram" mirror, bindings and topics, attachments, voice messages, AI commands, the server, files from the agent, Yandex 360, other, observability. Every check has a number, steps and an exact expectation — down to the line the bot has to send back. If the line differs, that is reason enough to investigate, even when the behavior looks normal.

## Why such strictness

Three reasons.

**Completeness.** The plan does not let you re-check whatever happens to be at hand. It walks from top to bottom and will not let you forget attachments, voice or a deleted topic.

**Repeatability.** The same run can be repeated after a big release and compared with the previous one. "It used to work" stops being a memory.

**Bug context.** An error comes with the check number, the topic, the time, metrics and logs. Not "the bot is acting up", but a specific scenario that can be reproduced.

## Rules so we do not go round in circles

Analysis first, code second: confirm the cause from logs, metrics and the journal, and only then fix it. One bug — one branch and one change. First a failing test, then the fix: the test must fail on the old code and pass on the new one. A minimal diff, no "while I'm in here anyway". After the fix, a full run of the automated tests. If the first fix does not help, stop and analyze instead of shipping a second guess. Dangerous checks that change server state or delete topics happen only by agreement. Do not touch the test topics: they are a working tool, not a sandbox for experiments.

## First results

The run has begun: the baseline is captured — state, metrics, bindings, the queue. One item is already closed: the health check returns a correct answer with the version and metrics. The rest are queued; progress is marked per item, not "overall".

## What this gives

An honest picture. Not "it seems to work", but "this much was checked, this much is broken, here is the evidence". And the habit without which a product does not grow: a run before every release, not hope.

Next comes working through the plan, fixing what it finds and closing the loop. Not because that is the done thing, but because a bot with fifty commands deserves more than one attentive look.
