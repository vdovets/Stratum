---
title: What yesterday's session cost
date: 2026-12-16
time: 12:00
tags: infrastructure, money, plugins
summary: Spiral Home now has a Finance tab ready: tokens and money per session, a price list with a date, the schedule's and subagents' share. The live profile has not been restarted yet — the tab awaits activation.
---

We have counted tokens for a long time: how many requests, how much read from the cache,
how much written. What was missing was a simple question — **what did it cost and which
session was the most expensive**. The Finance tab in the Spiral Home panel answers it
from the logs, with no manual counting. It is ready in code, but the live profile has
not been restarted yet: it will be seen in production after a separate step.

## What the tab has now

A snapshot for thirty days, in Moscow time, a Refresh button and a note when the
snapshot is stale. Three rings: outer — budget (not set, neutral scale), middle — cost
by class of work, inner — what the load is made of. Next to them: sessions, requests,
tokens by class, cost, the shares of cache, schedule and subagents. Below — a ring
table, a list of models with requests, tokens and price, the top sessions with their sum
and model, **provider balances** (DeepSeek and OpenRouter are queried from the server,
the keys never reach the browser) and manual top-ups, if any are recorded.

Before, the spend of child sessions was simply lost in the shared logs — now it is
computed and visible as a separate share.

## Honesty over a pretty number

The tab's rule: no source — show **"no data"**, not an estimate passed off as a fact.
No price for a model — the model list carries a "some requests without a price" mark,
and the sum is marked partial. Savings from our plugins are shown only with an honest
before-and-after comparison; until there is one, there are none. The plugin is
read-only: it launches nothing and changes nothing.

A caveat: in the interface itself the rule "no data instead of zero" is not implemented
everywhere yet — in a couple of places an empty number is shown as zero. That will be
fixed; for now read the numbers together with the marks.

## What was checked already

The core computes a snapshot from session logs and the schedule registry; the catalogue
tests are ten out of ten. A trial run over live logs for one day gave **76 sessions,
2381 requests, 805 million tokens** and **58 subagent sessions**. At the time of the run
there was no price list yet, so all requests honestly stayed "without a price" — the
price table was added afterwards, together with the tab.

Budget with alerts, return on investment, anomalies and a period selector are the next
slices. The first question that can already be answered without guessing: what did last
night cost.
