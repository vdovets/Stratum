---
title: A kingdom of scripts and math — part 2: MCP gateway, 51 thousand to 174 tokens
date: 2026-12-18
time: 12:00
tags: infrastructure, tokens, mcp
summary: One MCP client and three meta-tools replaced dozens of connection schemas: 51 thousand tokens in every request became 174, and the tool set became a session preset.
---

In part one we removed the model from mechanical routines. The second win is
about the context itself: every connected MCP server brings its own schema, and
before, just the tool descriptions of Yandex, search, Plane, the laptop and
Stratum took about 51,200 tokens in every request.

## One door instead of a dozen

Now the agent has a single MCP client — a gateway. It exposes just three
meta-tools: list servers, list tools and call. The needed description can be
read and the needed tool called through them, while full schemas no longer ride
at the start of every request. The outer schema is 697 characters, about 174
tokens instead of 51,200; inside the gateway there are nine upstream servers,
including Plane over stdio, the laptop through a proxy and the Stratum bridge.

## Presets instead of "everything at once"

To avoid paying even those 174 tokens where they are not needed, tools are
split into session presets: "Minimum" for routines, "Developer" for code and the
web, "Admin" and "Planner" with the MCP client for their tasks. The set is fixed
at session start: switching mid-work resets the provider cache, so only a new
session. An early live measurement of "Minimum" was 40 tools and about 7,320
tokens; after the deferred tweak (16.12) and the set restriction (17.12) it is
10 tools and about 2,942 tokens. That is against an early ≈12,000 for a regular
session — with deferred its live profile is smaller now, and the number stays a
measurement, not a constant.

About the diet of the main rules file — in the neighbouring post of this release.
