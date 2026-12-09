---
title: The connection comes back by itself
date: 2026-12-09
tags: interface, connection, web
summary: After a server restart the browser tab and the phone app no longer wait for a human to guess that a reload is needed: a watchdog notices the connection died in its sleep and subscribes again. Honestly though: if the conversation did not refresh, the journal still needs a reload.
---

The most annoying failure is not the visible one but the one that looks like "it is
stuck". The tab sleeps, the connection dies without a single event, and the screen still
shows the old state. The person sees a live interface, types — and nothing happens.

## What was established before fixing

First we checked what was actually wrong: maybe it is authentication?

No. The cookie survives a restart: the signing secret is a long-lived record, good for
30 days, and the state directory is mounted from the host. Automatic reconnection in the
client exists too: a half-second pause, doubling to ten seconds with jitter, infinite
retries, plus a manual button.

So what needed fixing was not login and not the retry, but **the scenarios in which the
client does not realise it should reconnect**.

## Three scenarios

**The tab or app slept.** The browser paused the page, the socket died without a close
event. The client listens only for online/offline, not for "the page is visible again",
and there is no ping in the protocol. Nothing wakes it.

**The retry got stuck.** Reconnection takes longer than a person is willing to wait: the
indicator spins, nothing changes, and a minute later it is unclear whether it is alive.

**The subscription closed terminally.** After a server restart the stream can die for
good: two consecutive drops while the generation is alive close it until the page is
reloaded, and a forced retry does not revive it.

## What the watchdog did

The plugin lives in the browser — small, with no server half. It shows a status chip
("reconnecting", "connection restored"), wakes the connection after tab sleep and
browser cache restore, and heals a stuck retry. It does not reload the page: that would
treat the symptom at the person's expense, losing whatever they were typing.

Verified live: the cookie survives the restart (the server answers) and the open tab
recovered without a reload. Thirteen tests. The code audit is simple: rendering and
console only — no network, no process spawning, no file reads.

## Where the limit is

The third scenario is not covered by the watchdog, and that is recorded honestly. If
after a restart the conversation did not refresh while the chip says "connection
restored", it is telling the truth about the transport — but the session journal has to
be reopened with a page reload. That is a debt of the engine itself, not an omission of
ours: the journal refresh is not reachable from outside the plugin.

Such honesty is worth more than a pretty button: a person knows when to trust the
indicator and when not to.
