---
title: Six days of silence
date: 2026-12-06
tags: infrastructure, monitoring, incident
summary: The alert channel could not deliver a single message for six days: one settings field was stored as an object while the provider expects a string. Eight alerts went nowhere — and the manual check missed them because it fixed the data before sending.
---

Monitoring is not charts. It is a promise: if something breaks, we learn before the
user does. Eight alerts in a row went nowhere, and nobody found out — because there
was nobody left to tell.

## What happened

One of the notification channels — a webhook into the bot that files alerts into the
Alerts topic — could not send a single message. Its settings kept the extra-headers
field as an object, while the provider calls `JSON.parse` when sending. The result was
the same every time: "Additional Headers is not a valid JSON", the message is not sent,
an error is written to the log.

From November 29 to December 5 the error repeated eight times. That is not "eight
alerts out of a thousand": it is exactly how many times monitoring tried to say
something was wrong, and exactly how many times it failed. Two other channels — native
Telegram and email — were unaffected, so the blindness was incomplete: some
notifications still arrived.

## Why the check did not catch it

The most unpleasant part is not the bug but that it survived a check.

The manual channel test on December 3 passed. The reason: the check script converted
the field to a string in memory before sending — it fixed precisely the defect that
broke the real path. The check was testing its own foresight, not the channel.

This is a whole class of traps: a test that prepares the data "the right way" instead
of sending it "the way it is". It stays green exactly until the real system does
things its own way.

## The cause is deeper

The field got into the settings from an old record — as an object instead of a string.
The key detail: when saving, Kuma serialises the whole settings object as-is without
validating field types. So "just re-save the channel" did not help: the defect survived
every edit, staying exactly in the shape it was once written in.

In other words, the channel could be edited endlessly — name, monitors, enabled
state — and every save preserved the same defect. No interface said the field had the
wrong type; only the log said it, at send time, where nobody looks during an alarm.

## The fix and the rule

The fix was not a re-save but a type check: the field was written again as a string
and immediately read back from the API to confirm a string came back, with still three
channels and no duplicates. Along the way a second cause of the timeouts surfaced: the
client sent one argument where two were needed.

Then it was verified with a real alert, not a test one: a ping said "down" — the event
arrived and the log had no channel errors; a ping said "up" — the second one arrived.
Before the fix, the same sequence produced "cannot send notification".

The rule for the future is simple and now written next to the incident: after any
channel change, do both a test send and one real alert, and watch the log for "cannot
send". A test send alone proves nothing; it proves only that the script can fix the
settings in memory.

Six days of silence is a fair price for that lesson. The good part is that nothing
actually broke during those days.
