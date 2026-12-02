---
title: Day one: bringing Stratum up
date: 2026-11-29
tags: infrastructure, start
summary: A server, its hardening, Portainer, five services behind HTTPS, monitoring with alerts and backups — all in two days.
---

This journal is about how we build infrastructure. Not news, not reviews: only what we made with our own hands, mistakes and conclusions included.

## Where we started

We got a dedicated server in Germany: six cores, twelve gigabytes of RAM, one hundred and sixty gigabytes of disk. Ubuntu 26.04, minimal image. The first thing we did was shut off password login: key only, SSH on a non-standard port, a firewall and fail2ban.

## What grew in two days

- Nginx Proxy Manager as a single entry point with automatic certificates.
- Portainer — every service as a stack, not as a one-off command.
- Uptime Kuma with monitors and alerts to Telegram.
- Dozzle for logs, VS Code Server for edits.
- restic backups: local, plus a copy on Yandex Disk.

## The main lesson

A snapshot at the hosting provider shuts the machine down. Nothing in the interface says so, and after the first snapshot the server did not come back up on its own. Now we only take snapshots with the containers stopped, and we always check that the machine comes back.

## What's next

The agent moves onto the server to work around the clock. Backups get verified by restoring them, not by hoping.
