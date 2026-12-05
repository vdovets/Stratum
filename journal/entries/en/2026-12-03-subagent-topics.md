---
title: The topics that should never have existed
date: 2026-12-03
tags: bot, telegram
summary: The bot opened a Telegram topic for every session — including subagents, which have no address of their own to answer through. One such topic appeared in production; now the reconciler neither creates them nor keeps them.
---

The bot runs on a simple model: a Telegram topic is a conversation with the
agent. One topic, one session, one context. The model held while sessions were
only human ones. Then subagents arrived, and it turned out that not every
session is a conversation.

## How a topic became surplus

Auto-sync walked the live sessions and opened a new topic for every session that
had none. A subagent is a session too, but it has no address of its own to
receive a follow-up: it lives inside its parent task and answers through it. A
topic was created for it, looked perfectly normal, and could never work. The
watcher for such a topic failed with a busy error, and there was no one to
answer in it.

It was caught not by eye but by the test loop: the check "auto-sync opens a
topic for a subagent" failed on a live example, with the exact line and check
number. By then the working group had exactly one surplus topic; that one was
taken apart.

## What changed

Two fixes, both in version 1.6.4. The first is a filter: subagent sessions no
longer become topic candidates, neither in manual sync nor in automatic sync.
The second is the reconciler: at startup and on schedule it sees a binding to a
subagent session and unbinds it instead of trying to "repair" it. The old
surplus topic was removed by that same reconciler, with no manual cleanup.

The menu got a tidy-up as well. A command that was handled but missing from the
command list is now listed — 52 commands instead of 51. A duplicate alias is
gone: it pointed to the same place as another command and only confused things.

## Why this is not cosmetic

A topic is a promise: write here and you will get an answer. A surplus topic
promises something that does not exist: a person writes into it and gets
nothing, while the journal keeps a binding that will never come alive. The
failure is quiet — invisible in queue metrics or delivery stats. Only the person
who wrote into that topic sees it.

## What was verified

The full automated run: 92 of 92. After the deploy the reconciler removed the
subagent binding and no longer offers such sessions in sync. One lesson went
into the rules: an entity having a session does not mean it has a conversation —
so the check is not "was a topic created" but "can anyone answer in it".
