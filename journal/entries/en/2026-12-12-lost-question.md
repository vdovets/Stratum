---
title: The question that never arrived
date: 2026-12-12
tags: connection, incident, agent
summary: The agent asked a question — a card appeared in the web, the owner answered, and in the Telegram topic there was nothing at all. The incident stays open rather than closed: the cause is not established, and that is the honest status.
---

The nastiest failure is not the one that breaks loudly but the one that quietly drops a
single message. Everything works, everyone is used to it, and then one question does not
arrive.

## What happened

In the night session the agent asked the owner a question: where to start with the phone
as a resource. A card appeared in the web, the owner answered it — and the work went on.

In the Telegram topic there was no card. The owner noticed only in the morning and
confirmed: he had not seen it there.

Why that matters more than it looks: had he been looking only at the phone, the turn
would have waited for an answer for up to an hour — and then the question would simply
have expired. Silently.

## What was established

The facts are collected by the clock, not from memory.

The session started at 02:10:15. The question request reached the bridge 82 seconds
later — the plugin log holds the request line. After that, nothing in the trace: no "no
answer", no "answered in the web", no "answered in Telegram". The code writes an outcome
in every branch, so a broken trace is a second symptom rather than proof.

Topic auto-binding runs every 120 seconds. The question arrived inside that window: the
binding might not have existed yet — then the bridge would have refused and no card
would be created. But there is no timeout line in the trace either: the wait did not
live to an hour.

The bridge was healthy at the time: zero open questions, zero delivery failures. The
server was not restarted — the process has been alive since the previous day. There are
no plugin errors in the web log.

## Three hypotheses

**The binding window.** The question fell into the gap before the topic was bound, the
bridge refused, no card was created.

**The wrong topic.** A card was created but in another topic or went unnoticed; after
the web answer the bridge edits it to "answered in the web".

**A lost wait.** The plugin lost the wait without recording an outcome — then there was
no card at all, and the empty trace makes sense.

This cannot be checked from inside the circuit: the bridge logs for the narrow window
around 02:11 are needed. The owner reads them — that is the only way to tell the
hypotheses apart instead of guessing.

## Why the incident is open

The temptation is strong: restart, reinstall, "fix it just in case". But a restart would
destroy the only evidence, and "just in case" here would mean losing the cause.

So the incident is recorded as open: facts, three versions, what exactly to check and
where. That is more honest than a green check mark.

There is already a lesson, and it is not about this case: a channel that usually works
breaks in the least visible way. A message that never arrived leaves no trace on the
receiving side — so the outcome must be written on the sending side, and a missing line
must be as much of a signal as an error.
