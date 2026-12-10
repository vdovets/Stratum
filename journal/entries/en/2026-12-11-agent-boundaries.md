---
title: Boundaries for the agent
date: 2026-12-11
tags: security, agent, rules
summary: Two incidents in one day produced two boundaries. The first — do not restart the server from the session where work is running: the turn dies with the process. The second — do not parse a secret file in memory: the exception quotes the input.
---

The agent likes to think of itself as careful. The incidents of December 10 showed two
things where care did not help — because there was neither a rule nor a check.

## First boundary: do not restart yourself

A live run required a container restart, and the agent started it **from its own
session**. The result was the same every time: the turn was cut, and the steps promised
after the restart never happened. Twice in a day — at 13:23 and 16:45; the first time
other sessions were running nearby, and their turns could be lost too.

The most expensive part was a promise: "after the restart I will read the fresh link and
send it by email". That cannot work — the turn dies with the process, and a new turn is
started not by the agent but by an external event. The email did not go out; the owner
had to ask, and only then did the link arrive.

The rule is now simple: the restart is done by the owner from the panel or by a
**separate** operator session that has no work worth losing. Not in the middle of
someone else's work. And a promise that is fulfilled after a restart belongs to whoever
the restart will not kill.

## Second boundary: do not parse a secret in memory

Checking which script the page receives, the agent read a saved cookie with a Node
script. The file turned out to be a `name=value` string, not JSON, and the parse threw —
**printing the input in full**. The cookie landed in the session log, that is, on
screen.

The class is familiar: on December 9 a mask for output was written for JSON while the
file was `key=value`, and an application password went into chat. The rule "do not print
the value" covered `echo` and `cat` — but not interpreter exceptions that quote the
input. The rule was rewritten: a secret file is not parsed in memory at all. Need the
shape — there is a tool that prints size, permissions, key names and a pattern match,
but never the value. Need the value itself — it goes straight to where it is used,
bypassing output.

Rotating that cookie was postponed until the end of the live run — breaking the run for
formality would have been worse, and that is recorded as a separate decision.

## A check instead of a rule

Both boundaries got a cheap machine check.

Before a restart, a short script: it looks at whether the bridge has active or queued
turns and whether sessions are running; with someone else's work it refuses and says
what to wait for. Tested on itself: while a turn was running, the guard refused.

A separate lesson is about a blind guard. The first version said "you may" when data was
missing. Now it is the opposite: no access, sessions unreadable, bridge down — that is a
**refusal**, not a permission. It can be bypassed only deliberately, with a flag, and the
output carries a warning. A check that goes silent out of ignorance is more dangerous
than no check: it looks like an answer.

## What it gives

Two boundaries that cannot be bypassed "by being careful": the agent does not restart
what it lives in, and does not inspect a secret "just to understand the format". And both
are verified before an action, not after.

A small but important detail: instead of the promise "I will send the link after the
restart" there is now a tool that takes the fresh link and sends it by email without
printing it. A promise became a mechanism — as it should be.
