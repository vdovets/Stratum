---
title: A bot in a day: nine releases, a prototype and the first production loop
date: 2026-12-02
tags: telegram, bot, release
summary: Bindings and mirroring, a queue and metrics, attachments and buttons, a manual and a rollback: in one day the bot shipped nine versions, completed a working prototype and entered its first production loop.
---

At the start of this day the bot could do the main thing: accept a message, hand it to the live agent and return the answer. By the end it had versions, tests, releases, a rollback and a manual. Between those two states lie nine releases and one long day.

## What we added

**Bindings.** A topic in Telegram and a session in the web are bound explicitly: binding state, reconciliation against the live session list every five minutes, automatic unbinding if a topic is deleted. Topics no longer come back to life once deleted, and a conversation can be rebound to another session with a command, without losing context.

**Duplex.** At first only the human's messages were mirrored. Now an answer the agent writes in the web arrives in the topic tagged "web" — and exactly once: deduplication by identifier, catch-up on whatever was missed after a dropped connection.

**Queue.** One turn per topic, no more than two at a time. Anything beyond that queues up with a position, a "starting" notice comes when it begins, and the stop command cancels both the current turn and the queued tasks. Before, two messages into one topic could start two parallel turns that overwrote each other.

**Metrics.** A metrics screen: delivery and mirroring latency, reconnects, stuck bindings, the queue. Plus a health check that reports the same numbers — that is what monitoring polls.

**Attachments.** Documents from Telegram are saved into the working folder and passed to the agent along with the caption. Type and size are checked before download: anything over twenty megabytes, and anything executable, is refused.

**Buttons and menu.** Bindings can be managed with buttons: verify, unbind, make an alias, move a topic. The command menu is grouped into blocks rather than listed in the order things were added.

**The manual.** A long-form page appeared on the portal: scenarios, every button, every command, the nuances and a glossary. Not a list for its own sake, but an answer to "how do I use this".

## Working prototype

A prototype is finished not when the bot answers, but when a full cycle runs from the phone: create a task, wait for the answer, answer the agent's question, get a file back, cancel a turn, see what the bot is doing right now. That cycle works. A voice message is transcribed locally and sent for confirmation — the text can be corrected before it goes out. Confirmations of dangerous actions arrive in Telegram.

## The first production loop

A production loop is not a demo on a laptop. It is round-the-clock work in a live group, with monitoring that notices when something falls over, backups before every deploy and a written rollback plan. A deploy does not pass if the health check does not respond after a restart. Every release leaves a record: what changed, where the backup is, how to roll back.

The bot already lives in this loop: version 1.6.2, fifty commands, eighty-four automated tests. The tests are not a box-ticking exercise: they catch what the eye misses — a broken binding, a duplicate in the mirror, a queue that lost its tasks.

## Rough edges

The first rollout of version 1.3.0 went into a restart loop: a file that one of the modules required never made it into the container. The bot was down for three minutes. We fixed not just the file but the process: a deploy now checks health and fails with a hint to roll back. Another lesson came from a deleted topic: the bot still thought it was alive and kept writing into the void. Now reconciliation catches that within five minutes.

## What's next

A test loop, and then a run. After that the third stage: installation in one stack, roles for the team, an audit of actions, config without touching code. The bot is no longer an experiment, but it becomes a product for others only at the next step.
