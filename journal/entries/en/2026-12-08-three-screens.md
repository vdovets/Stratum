---
title: Three screens, one conversation
date: 2026-12-08
tags: bot, telegram, sessions
summary: The web, the phone app and a Telegram topic now show the same session. A photo sent in the web arrives in the topic as an image, approval cards reach both places, and an answer in one dismisses the card in the other.
---

The idea is simple and everything depends on it: one session, one journal, three
screens. The web and the phone app are the same client at different sizes; Telegram is
the second client. "Sync" here does not mean exchanging databases but that both clients
render one journal, input from either lands in it, and questions and approvals are
visible in both places and answered from either.

## What works now

**Text both ways.** A message from the web arrives in the topic, and so does the
agent's answer, exactly once: 16 delivered, zero failures, latency around 124 ms.

**Questions.** A question card appears both in the web and in the topic; answering in
the web continues the turn and dismisses the card in the topic. Three questions in one
call become three steps, "step 1 of 3" and so on, with one set of answers.

**Approvals.** An action card goes to the topic even with the tab open. Answering in
the web dismisses the card in the topic — in the run two cards closed within two
minutes and nine seconds.

**Photos.** A screenshot sent in the web arrives in the topic as an image:
`image/png`, 313,236 bytes, no duplicates and no delivery failures. The second check —
a photo from another session, 271,147 bytes — the same result.

**Plan and notifications.** A "Plan: …" line arrives in the topic; notifications after
a restart: 64 delivered, zero failures, 62 of them from events. For comparison, the
previous version had 10 failures out of 297: the retry on Telegram overload works.

**Catch-up.** After a restart the topic does not lose context: a cursor per active
topic, and "missed" drained from 17 to zero in about ninety seconds.

## What was fixed along the way

Repeating the "all topics" command in General silently edited the old pinned menu — the
person saw that nothing happened. Now the command sends a new message, pins it first
and only then unpins the previous one; buttons edit the message in place.

## What is still manual

Not everything is covered by automation, and the run notebook says so honestly: the
visual result card with a "download" button, pressing a button on an already dismissed
approval, and restarting the bridge mid-turn. The restart needs an agreed window — not
something to do on a working day with a live session.

Run result: nine scenarios and checks passed, three manual items and one window for the
dangerous check remain. Bot tests: 433, commands: 60.

## What it gives

You can start a conversation in the web, continue from the phone and finish in
Telegram — without moving context by hand or remembering where something was said.
Telegram stops being a notifier and becomes a full working window: the topic has files,
links, questions, approvals and the plan.

One detail remains that no test can check: the feeling that this is one conversation
rather than three. Judging by how cards are dismissed on both sides — it already looks
that way.
