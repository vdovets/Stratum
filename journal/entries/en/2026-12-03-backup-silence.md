---
title: A timeout at 110 megabytes: two days without an offsite copy
date: 2026-12-03
tags: infrastructure, backups, monitoring
summary: The nightly run kept making the local snapshot, but uploading the archive to the external disk timed out and the heartbeat never reached the monitor. We took the whole chain apart and made it speak for itself.
---

A local backup is fast recovery. An offsite copy is the chance that the data
outlives the server. The second one is slower and more fragile by design, and
that is exactly where things broke quietly.

## What happened

The 03:30 nightly run does two things: takes a local snapshot and sends a
compressed archive of that repository to an external disk — about 110 megabytes
at the moment. Then it reports to the availability monitor: "the run happened".

The local snapshot was created every night and was fine. The archive upload kept
hitting the write timeout: ten minutes was not enough for that volume. The script
ran with `set -e`, so it exited on the very first failure — before the heartbeat.
The monitor therefore saw not "the upload failed" but "no heartbeat": it sat in a
failed state for about 51 hours while the offsite copy went two days without an
update.

## Why the signal was vague

A push monitor knows only what it is told. It can tell "a heartbeat arrived" from
"no heartbeat", but it does not know where the run stopped: an upload timeout, a
failed local snapshot and a dead disk all look the same to it. The cause was
written down — in the system log nobody reads during an alert, and in the script
itself, which simply exited.

An unpleasant combination: the alarm was formally there, but there was no answer
to "what do we fix". Worse, local snapshots kept coming, so nothing felt broken
at all.

## What changed

Three fixes, all in the nightly path.

**Timeout.** The archive write limit went from 600 to 1800 seconds. Ten minutes
was not strictness but a bad estimate: 110 megabytes did not fit through the
night channel in that window.

**Retries.** The upload now runs up to three times with a two-minute pause.
External disk timeouts are often transient, and the second attempt regularly gets
through where the first ran out of time.

**A heartbeat on any outcome.** The monitor is now updated on success and on
failure alike. Silence now means exactly one thing: the run did not start.
Everything else has a name — "passed" or "failed" — and it is visible in the
monitoring UI, not only in the log.

A manual run after the fix went through: the archive left, the monitor recorded
success. That is the first confirmation that the chain works end to end, not in
parts.

## What remains

The incident closes not on a green heartbeat but on a verified restore: download
the archive from the external disk and bring a snapshot back from it. So far we
have verified that the copy is made and arrives.

And the main takeaway is not about the timeout. A monitor that goes quiet for any
reason answers not "is everything fine" but "did a heartbeat arrive". The
difference shows up exactly when it matters most.
