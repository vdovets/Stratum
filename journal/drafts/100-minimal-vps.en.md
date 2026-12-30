---
title: A minimal VPS is not about being poor
date: 2026-12-27
tags: infrastructure, server, economy
status: опубликовано 2026-12-30 /2026-12-30-minimal-vps
summary: Our working server is a modest machine, and we chose it not for lack of money: we have strong hardware of our own and a whole server rack. A small machine makes us think instead of burning resources.
---

Our working server is a modest machine. Let us be clear: it is not because we have no money. We have strong hardware of our own and a whole server rack — we will tell you about it separately. The small VPS is a deliberate choice.

## Why a small server when a big one exists

A small machine is a training ground. Everything on it has to be not merely
started, but launched, exercised and verified so that it runs in the most
optimised and thoughtful way. Every extra process, every heavy dependency and
every careless request shows up immediately.

Resource limits force us to solve interesting problems and to think instead of
burning resources: measure first, add, then measure again. It is not asceticism
for its own sake; it is how we understand a system before it moves to bigger
hardware.

## What already runs on the small server

The modest VPS runs web projects, the bot, the portal, the journal counter, the
agent and monitoring. It is not idle: the AI agent, backups, checks and builds
run beside them, and keeping one service from eating everyone else's memory is
a discipline of its own.

Our engineers, by the way, already proposed doing all the counting on a
calculator. The idea was rejected: a calculator has no letters — you cannot
label a server or read an article on it.

## What is next

We will keep testing the contour on the minimal configuration and finding out
where the limit is. We will tell about our own hardware and the rack separately
— there is a lot to talk about there. For now the rule is simple: if a task can
be done neatly on a small server, we have understood it.
