---
title: The agent token narrowed without reissuing it
date: 2026-12-27
time: 00:00
tags: infrastructure, security, mcp
summary: On 26 December the agent token was left with only two permitted tools — recent_signals and market_snapshot. A new allow command in the token script changes just the permission list and touches neither the token itself nor the rotation window. After applying it the hash is unchanged, the service answers, and rollback takes one command.
---

On 26 December the R-28 window narrowed the agent's access to the MCP service — the single point of tools for the agent. The token itself was not reissued: only the list of what this token may do changed.

## Why narrow rather than replace

Within stratum-mcp the btc module has exactly two tools — `recent_signals` and `market_snapshot` — while the agent token was issued with full access `*`. Narrowing the list to these two removed an unnecessary permission without losing work. An outside recommendation suggested exactly this staged plan: first drop the extra rights, then harden access further.

## What was added

The token script got an `allow` command: it changes only the permission list, keeping the token hash, the previous token and the rotation date, and never writes the token in plain text. The list is validated before writing: an empty or garbage list is rejected at once. Tests — 76 of 76; review comments were addressed.

## Applied and checked

The command ran against the live service: the agent client now has `allow: recent_signals,market_snapshot`. The client list shows the same hash and no rotation window — the token is unchanged, so nothing had to be replaced anywhere. The health check answers `ok`, service version 0.2.0; the client used for the second opinion has the same list.

## Rollback and what remains

Rollback is simple: restore `allow: *` with the same command or take the token file from the nightly snapshot — the token and client did not change and no restart was needed. The remaining R-28 steps — an egress allowlist, a key-injecting proxy, and privilege/workspace separation — will follow in separate windows. The management panel still holds the Docker socket, and that is a recognised exception.
