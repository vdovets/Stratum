---
title: Check first, install second
date: 2026-12-05
tags: bot, security, plugins
summary: Version 1.7 is about care rather than features: vetting a plugin before install, honest context occupancy, delivery retries under rate limits, and a quieter reconciler. Fifty-five commands, 237 tests.
---

In one day the bot went through two versions, and neither was about new abilities —
both were about not doing the extra thing and not losing the needed one. Three
stories from that set.

## Vetting became a command

The rule is simple and written into the project instructions: no plugins without
strict review, security beats functionality. While that rule lived only in text, it
rested on memory. Now it has a button.

`/vet <package>` installs nothing. The bot hands the agent a task to run the review —
read-only, no changes to files or profile — and asks for a short verdict: risk
(safe, low, medium, high), whether it is flagged for manual review, what exactly was
found and what should be checked by hand before installing.

Two details matter more than the command itself. Garbage in the package name starts
no task: vetting must not become a way to ask the agent to "do something" with a
string that arrived from chat. And the viewer role cannot call the command at all —
otherwise the right to read turns into the right to initiate an install.

## How much is used

The second thing everyone guessed at and nobody could see was context occupancy.
`/usage` now shows not just tokens but the picture: how much is used, what the
model's window is, the percentage and what is left.

The window is known for the official models — 1,048,576 tokens; for third-party
models only tokens are shown, without percentages. That is deliberate: an honest
"do not know" beats a pretty number built on a guess.

Why this lives in the bot and not only in the web UI: the project has a rule that a
session lives up to sixty-five percent full, then it moves to a new one. Without a
counter the rule was followed by eye, and "by eye" always means yesterday.

## So that nothing is lost or noisy

The third part is about delivery and noise.

The mirror no longer drops a message when Telegram answers "too many requests": the
bot waits for the stated pause (no longer than thirty seconds) and retries delivery
up to two times. Before, such a message simply never arrived, and a person saw the
answer in the web but not in the topic.

Binding reconciliation stopped poking Telegram for no reason: topic names are
compared every five minutes, topic liveness every thirty, a network failure is
retried once, and the warning is written as one line per half hour instead of a line
per topic. The log is a place where a problem is visible again, not a place where it
is buried under noise.

## One conversation in two places

Separately, a small thing that saves time every day. The session list got row
numbers and link buttons: a tap opens the same session in the web interface, with the
same context and history. Not a copy, not a new session — the same conversation,
seen from the other side.

All in all: 55 commands, 237 tests, version 1.7.1 in service. None of the three
stories adds an ability — all three remove a way to get it wrong.
