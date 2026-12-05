---
title: When the system locks its owner out
date: 2026-12-05
tags: infrastructure, access, incident
summary: Two cases in one day: a plugin took a single slot that was already taken and broke the whole web UI, and a role stored in state overrode the config, leaving the owner read-only. The bot survived both.
---

Both cases are about access, and both look absurd in hindsight: the system was not
locked by an intruder but by its own tidiness. Which makes it worth taking apart.

## The slot that could only be taken once

The approval card has one extension point — a single slot where a plugin can put its
own explanation of what will happen if you press "allow". We installed our plugin, and
the page stopped opening at all:
"Failed to load plugins: single slot … already has a registration at priority 0".

The cause is painfully simple. The built-in plugin takes that slot at priority zero.
Ours took it at priority zero too — because if a priority is not stated explicitly, it
is zero. The DSH rule: a smaller priority replaces the built-in one, and two plugins on
one slot must have different priorities. Equal ones are an error, and an error in a
mandatory plugin brings down not the card and not the explanation but the entire client
boot. A blank page instead of an interface.

The fix is one line: priority minus one. What matters more is what appeared around it:
a test for that slot so the conflict cannot come back, a row in the plugin audit table,
and a check that the bundle actually served to the browser carries the right priority,
not just the source file.

## Why the bot survived

The web interface was down completely — and the Telegram bot kept working, accepting
messages and answering. Not because we were clever, but because it has a different
door: the bridge talks to the process API, not to its page. The client broke, the
process did not.

That is the best argument for two paths to the same thing you can invent: when one
interface dies from someone else's mistake, the second stays a working channel. It was
also the channel of repair: the message "the web does not open" arrived through the bot.

## The role that overrode the config

The second case is quieter and nastier. The owner was testing roles and gave himself
"read only" — to see how it looks from the outside. The role was written to state. And
the code order was: role from state first, role from the owner list second. So the
"owner" setting stopped meaning anything, and the bot honestly answered: "Your role is
read-only."

Access came back without code: stop the bot, remove the role entry from state, start
it again. Verified: the bot is alive, the role comes from the config again. The bad
taste stayed, and it was the right taste — the right to demote the owner should not
work in one click and without confirmation.

The code fix is ready: the owner list is checked before state, the role command refuses
to demote the owner and explains why, and there are tests for it. It ships with the
next deploy — and the incident record will then be updated with the verification
result.

## What we took away

Three rules, all boring, all about money.

**A single slot is a shared resource.** A plugin that takes it changes the behaviour of
its neighbour, not of itself. The question is not "does my plugin work" but "what
happens to the rest if it takes the place".

**Different doors are not a luxury.** The interface and the API can fail
independently; while there are two paths, one failure does not take away control.

**The right to remove access is a separate right.** Demoting the owner must require a
deliberate action and an explanation, not be a side effect of testing roles.

No data was harmed in either case, and both incidents were closed the same day. But the
"days without incidents" counter on the front page starts from zero again — which is
more honest than pretending nothing happened.
