---
title: A key that lives by the calendar
date: 2026-12-09
tags: infrastructure, security, monitoring
summary: The data bridge now has a rotation window and a timer that does not forget it. A new key is issued in advance and lives next to the old one until the client is switched; the token file holds hashes only, and the audit holds only the client name.
---

A static access key is a convenient thing right up to the moment it leaks. As long as
it never changes, a screenshot, a chat export or someone else's access to the profile
gives a permanent way in, and there is no way to notice: in the logs everything looks
like ordinary work.

## What was built

Scheduled rotation — with a window. A new token is issued **in advance** and works
alongside the old one: the client is switched, the old key is still alive, no downtime.
The window closes with a separate confirmation command, and only then is the previous
key finally revoked.

The trick is that the key's lifetime is limited not when it is issued but when rotation
is confirmed. While the window is open the old token still works — and the timer writes
to the journal every day that rotation is not finished. That is not a "reminder for the
future" but a daily fact: until you confirm, rotation is not done.

## What the file holds

The token file contains no token in the clear — only hashes: the current one and the
previous one while the window is open. The values themselves live in separate files
readable only by the owner and are deleted after replacement. The audit shows the client
name and the request result, never the key value: a leaked log does not grant access.

The timer is already enabled: a check every day, the next one on December 9, and the
first planned rotation in March 2027. The date in the calendar matters no less than the
mechanism: without it rotation turns into "someday".

## What was verified

A load test against the bridge — read-only, without touching the data:

- the tool list — 10–23 ms at p95;
- the liveness check — 61 ms at p95;
- a limit of 60 requests per client per fixed window: exactly 60 answers "ok", and on
  the 61st — "too many requests".

And most importantly, every refusal landed in the audit as a "rate limited" line. So the
limit is visible not only to whoever hit it but also to whoever investigates later.

During the test the token came from a file readable only by the owner — not from the
command line: process arguments are visible in the process list to anyone with access
to the server.

## Where the limit is

Rotation does not make a key safe — it makes it **mortal**. If a token is stolen, it
lives until the next rotation confirmation instead of forever. While the window is
open the old key works: that is the price of no downtime, and it is a deliberate one.

The second limit is human: the timer writes that rotation is not done but does not
force it. That is why the rules say confirmation is a separate step, with a check that
the client has been switched and is already working with the new key.
