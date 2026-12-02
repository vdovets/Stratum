---
title: The project in one day: from a set of services to a system
date: 2026-12-02
tags: milestones, infrastructure, bot
summary: Nine bot releases, a journal split from a command center, a manual, a map and a test loop: in one day the project came together into a system you can show and check.
---

A week ago this was a server with a set of services: something worked, something was connected, but the connections between the parts lived only in our heads. Over the past day the project took a step that usually takes weeks: the bot gained versions, tests, releases and a rollback, the public part found its own voice, and verification got a plan.

## What stands on the server

Twelve stacks and eighteen containers. From the outside the web has a single entry point: a reverse proxy with automatic certificates. Inside: monitoring with alerts to Telegram, logs, resource graphs, a code editor. Daily backups go to a disk in the cloud, and restoration was checked by actually unpacking one, not assumed. The agent runs around the clock: a web interface, tools, access to mail, calendar and Disk, three model providers.

That is the foundation, and it did not change in a day. What changed is everything on top of it.

## Three loops

**The agent.** One process, two windows: the browser and Telegram. A topic in the messenger is a session in the web, and the conversation is one. The agent's questions arrive as buttons, dangerous actions ask for confirmation, voice messages are transcribed on our own hardware.

**The public part.** The journal you are reading and a channel in Telegram. Internal maps, commands and panels moved to a separate closed portal: the world gets the story, the owner gets the command center. The split is fixed by a rule, not by "however it turns out".

**Quality.** The bot got a test loop: a plan, test topics, progress marks and rules for triaging errors. It has an entry of its own — what matters here is that verification stopped being "I looked at it".

## What changed in one day

- the bot went from a single working version to nine releases: bindings, mirroring, queue, metrics, attachments, a manual;
- fifty commands, eighty-four automated tests, a code page on the portal;
- the portal gained a manual for the bot and a map: a diagram, subsystems, test progress;
- the documentation gained decisions on the development process and on mirroring answers;
- the test loop: 113 checks across 14 sections, the first ones already marked;
- the crypto track got its foundation — a dashboard and a database of its own; it has an entry of its own.

## Why all this

Three things matter more than any particular command.

**Overview.** The owner must be able to see the project whole, not guess at it. That is why everything that can be shown in an interface lives in the interface, not in the terminal.

**Repeatability.** Every change is written up in the documentation and leaves a trail: a branch, a commit, a deploy record, a rollback plan. A month from now it can be repeated without reconstructing the conversation from memory.

**Honesty.** "It works" is not an argument. A run of checks, a green CI and a record of what exactly was checked — that is an argument.

## What's next

Finishing the test run, working through what it finds, fixing in separate branches. Then the third stage of the bot: installation in one stack, roles for the team, config without touching code. And the crypto track, which is waiting for its turn.

The day turned out long. But the project now has not just a server but a system: with boundaries, checks and history.
