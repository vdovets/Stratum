---
title: Folders that do not move sessions
date: 2026-12-15
tags: interface, sessions, plugins, bot
summary: There are many sessions now, and the left list has turned into a pile. The built-in move refuses live sessions, so a folder became an interface label: the session stays where it is, and the sidebar shows it in a collapsible group.
---

The left session tree grew together with the work: scheduled releases, reviews,
experiments. Finding yesterday's conversation in it is already a task. What you want
is simple: a folder to put sessions into by meaning.

## Why a regular folder does not fit

The interface has a "move to workspace" action. But it has a limitation, and it hits
exactly the sessions you need: an open session lives in the server's memory, and the move
refuses it — in code it is called "session is live". And it is precisely the open
sessions that need sorting: the schedule, the current conversation, the reviews.

Moreover, a move changes the working directory that files and logs depend on. Changing
it for the sake of order in a list is a bad trade.

## What we did instead

A folder became an **interface label**, not a place on disk. The session stays where it
was: same directory, same logs, nothing moves. Only its presentation in the left tree
changes: a collapsible group into which an open session can be placed too.

What you can do: create, rename and delete a folder; assign a session via the "…" menu →
"To folder"; collapse and expand a group; rename and delete are buttons on the folder itself.
The list of folders is stored in a separate file and survives a reload.

## What was checked before installing

The plugin is ours, so the audit is short but mandatory: it writes a single file in the
state directory, its routes answer only with the owner's cookie, and there is no
network, no process spawning and no dynamic code. Thirteen tests; without the cookie the
API refuses. A live check — a folder with a scheduled session, collapsing, the "New
folder" dialog.

A third-party plugin for the same purpose was found and considered: there is no version
in npm, its interface version requirements do not match ours, and it does not give a
sidebar tree. Taking "almost the same" to save an hour is not that case.

## What it gives

The session list has stopped being a chronology. The sidebar now has a work structure:
the schedule, reviews, experiments — and open sessions sit in it alongside closed ones.

A side benefit: a folder became visible outside the interface as well. In the planner
it turns into a project, and sessions move into it as tasks; in the topic registry the
folder became the top group of a row, so one order is visible in the web, Telegram and
the app. Order in a list turned out to be useful where work is counted too.
