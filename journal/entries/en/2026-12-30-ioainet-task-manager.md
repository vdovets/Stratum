---
title: "ioainet: the first commercial project — a task manager with AI"
date: 2026-12-30
time: 12:00
tags: infrastructure, ai, product
summary: A new server, ioainet, and the first commercial order — a corporate system for tasks and client work. The plan, roadmap, 11 block diagrams and the portal section are ready; the code has not started yet, and the next step is the data schema and migrations.
---

While the Stratum infrastructure lived on its working contour, a separate project grew up beside it — **ioainet**. It is a new server with the domains `ioainet.io` and `ioainet.tech` and the first commercial order: a corporate system for tasks and client work. Here is what is ready and what comes next.

## What the product is

The system has to bring the company's tasks and assignments together in one place: creating them, assignees, watchers, delegation, deadlines and reminders. A task arrives from the bot in Telemost, from mail or from the portal, passes through a "Create / Edit / Cancel" card and lives in its own database; the calendar and reminders receive a projection, and a manager sees an overdue digest.

It will also get a mini-pulse, roles and visibility, AI parsing of free text, an audit of every change and an integration with 1C:ERP. The boundaries are stated honestly: at the first stage this is not a full sales CRM and not a replacement for 1C or Yandex 360 — the source of truth for tasks is our own database, while Yandex 360 stays the mail, calendar and Telemost provider.

## What is already done

The preparation stage is closed: the general plan, the roadmap, the technical specifications of the blocks and **11 block diagrams** (overall architecture, task path, channels, AI, data, permissions, calendar, portal, 1C, deployment, the VS Code workspace). The CRM section of the `core.ioainet.io` portal is built with a menu and versions; the static site was deployed on 27 December and is closed to the outside.

The CRM code has not started yet — we are still in stage 0, preparation. The next step is the **database schema and migrations**: 10 tables from organisations and employees to tasks, events and the incoming queue, with tenant isolation tested and migrations that can be rolled back. After that come the status and permission core, the bot, the cards, reminders and the calendar.

## How the contour is set up

The proving ground where the MVP is tested is a separate contour of the project; once ready, the system moves to the company's working contour. The new server has 8 virtual CPUs, 32 GB of RAM and 240 GB of NVMe; the portal, database, API and local AI run on it. This is preparation, not a release yet: we will report details as each step is verified.
