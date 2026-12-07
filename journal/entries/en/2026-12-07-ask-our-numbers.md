---
title: Asking our numbers from someone else's model
date: 2026-12-07
tags: crypto, data, mcp
summary: The project's data can now be attached to another client over the MCP standard — and asked "what about BTC" right there. Read-only: the bridge serves a market snapshot and the signals journal and can change nothing.
---

The project's data lived in its own panels: a dashboard, a database, a journal. To see
it you had to come to our interface. That is fine as long as a human asks the questions.
When another model asks, it needs not a screen but an address that returns numbers.

## What was opened

A bridge implementing the MCP standard: a client connects, sees two tools and can call
them.

**Market snapshot** — price, 24-hour change, funding, open interest, dominance. At the
moment of the check it returned BTC 48,583.19, up 10.48% in a day, annualised funding
−11.07%, open interest 5.45 billion, dominance 55.25%, data updated at 08:59 UTC.
Seven sources: exchanges, futures, on-chain, news, the fear and greed index.

**Signals journal** — direction, entry, targets, source and time, up to fifty recent
records. On the day of the check the journal was empty: the tool is ready, the data is
not there yet, and the answer says so plainly instead of hiding it.

## How it is built

The service is universal rather than "for BTC": it has a core and source adapters. The
BTC dashboard is the first; research and documents are added as adapters, and the tool
names and the core do not change.

The transport is plain HTTP with JSON and a streaming mode, and the protocol version is
negotiated on connect. Tokens are separate per client: access can be revoked for one
without breaking the others.

The key boundary: the bridge **only reads**. There is no write, no delete, no run in it
— not because "we have not built it yet", but because that is its role: whoever asks
must not be able to change the answer.

## One subtlety that is easy to forget

Tool descriptions end up in the context of the model that calls them. That means a
description is not a hint for a human but part of the prompt. Writing "do this and
that" in it means opening a door to injection: the other model will obediently follow
an instruction we accidentally placed next to the data.

So the descriptions are written as descriptions of data: what is returned, in what
units, over what period. No "call this first" and no "do not forget". Boring — and
correct.

## What it gives

Data stops being a hostage of one interface. An agent on the phone, an external client,
an automation — all ask the same source and get the same answer instead of three
different retellings.

And one small detail that pleases more than the rest: connecting took one standard
step. Not "we built our own API", but "we match what someone else's model already
knows how to use".
