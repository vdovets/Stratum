---
title: Choosing a task system from eight
date: 2026-12-09
tags: infrastructure, tasks, choices
summary: We compared eight open-source task systems against eight requirements. Plane CE won — 93% against 88% for Vikunja: not the interface decided it, but an official MCP server through which the agent works as a regular user.
---

We wanted a simple task system: projects and tasks, a board and statuses, discussion
on a card, a mobile app, free and self-hosted. And one requirement that changes
everything: the agent must not be an "integration" but a full participant — executor
and administrator.

## How it was compared

Eight candidates and eight requirements, each scored from zero to five and checked
rather than guessed: are there projects with subtasks, does a status change on the
board, can you comment on a card, does the agent work through an API or MCP, does the
app install on a phone, does it deploy on our own server.

The result: **Plane CE — 93%**, Vikunja — 88%, Nextcloud Deck+Talk and Taiga — 85%
each, Odoo CE and OpenProject CE — 83% each, Kaneo — 80%, Zulip (chat only) — 75%.
Huly dropped out immediately: its repository is frozen, and installing a system nobody
maintains is a bad idea even for free.

## What decided it

The gap between first and second place is three percent, and it is not about a prettier
board. Plane has an **official MCP server** — 33 tools, working with self-hosted
installations and acting as the logged-in user. The agent therefore connects the
standard way, without a layer of our own code.

Vikunja has a proper path too — a bot user with an API token — and that is why it is
second, deservedly. But Plane adds roles (workspace owner, project admin), official iOS
and Android apps with self-hosted sign-in, cycles, modules and a wiki. The downside is
recorded honestly: discussion means comments and card activity, there is no separate
chat. That is enough for us.

Resources were counted too: the stack needs about four gigabytes of RAM, we have 11.6 —
it fits with room to spare.

## What is already done

Both candidates were deployed to a stand in Portainer so that the same scenario could
be run, instead of choosing from a description. After the run the choice settled on
Plane CE, and Vikunja was removed from the stand — keeping a second system "just in
case" costs more than installing it again.

Next comes the Telegram link, and it needs no paid integrations: a message in the bot's
topic becomes a task in Plane through the API, while status changes and comments come
back into the topic through a webhook. Plus a daily summary from the agent — in case a
webhook got lost somewhere.

## What follows

Choosing a tool is not about "which interface I like". It is the answer to whether the
agent can work in the system the way a human does: create tasks, change statuses,
comment, be an admin. When the answer is yes, all that remains is to verify it on a
stand and remove the loser.

A little is left from the plan: connect MCP to the agent, link topics to projects, and
agree on what counts as a "task" and what is just a message in chat.
