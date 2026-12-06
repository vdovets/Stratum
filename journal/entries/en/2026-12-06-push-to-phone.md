---
title: A notification that does not ring for nothing
date: 2026-12-06
tags: bot, notifications, phone
summary: The agent now reaches the phone with system push — no messenger: end of a turn, a question, an approval, a finished background job. The channel is deliberately narrow: whatever does not need a human does not wake the phone.
---

Until now the only "agent to human" channel was Telegram. That works exactly as long
as the messenger works and you are in it. The second channel — a system notification
on the phone — appeared not as a backup but as a separate decision: a person needs to
know only what needs the person.

## What arrives and what does not

Five events arrive: the agent finished a turn (or the turn failed, or was cut by a
token limit), an action needs approval, the agent asked a question, a background job
settled that nobody was waiting for.

Everything else does not: turn start, cancellation (you pressed stop yourself), steps
inside a turn, individual tool errors — the agent handles those — and internal
sessions. That is not laziness but a principle: a channel that rings for everything
gets ignored within two days. Attention is a scarce resource, and "I started" must
not spend it.

Tapping the notification opens the app right on the session it refers to, not on the
home screen.

## Quiet by default

Three mechanisms matter more than the event list itself.

**Quiet while you are already watching.** If the app tab is open and focused, the
phone is not woken: you see the turn live, and a notification would be noise. Once the
app goes to the background, the channel is active again.

**Rate limiting.** One notification per session per twenty seconds: a fast exchange of
messages does not turn into a queue of vibrations.

**Dead subscription cleanup.** If the push service answers "no such device" or three
deliveries in a row fail, the record is removed. The device list does not grow into
garbage.

One note on honesty: the plugin does not answer for the person. It only announces an
approval request — the decision itself stays in the interface.

## How it was verified

The channel is not "sort of working"; it was checked step by step.

The phone is subscribed: one device, an iPhone. A test notification was delivered —
Apple's service answered "created". The quiet filter was checked separately: the event
did not wake the phone while the app was on screen, and that landed in the skipped
counter.

The implementation is ours: Web Push encryption to the standard, no third-party
packages, and the test vector from the RFC reproduces byte for byte. Thirty-four tests,
all green. Keys and subscriptions live outside the repository and never reach chat.

One practical detail for anyone repeating this: on iPhone the app must be opened from
the home screen; a browser tab gets no push. And "Stratum" shows up in the system
settings only after permission is granted inside the app — that is iOS behaviour, not
a fault.

## What it changes

The agent stops being something to keep checking on. It reports when it is done or
when it is stuck. Between messages you can do your own work — which, honestly, is the
whole point of notifications.
