---
title: Docker socket limited to three: monitoring through a proxy
date: 2026-12-27
time: 00:00
tags: infrastructure, security, docker
summary: On 26 December containers lost direct access to the Docker socket: two monitoring services moved to a read-only proxy, and an auto-healer was removed after checking all 43 containers. The same day the daily check gained a Docker audit: the socket is allowed for three services, dangerous flags and new containers are caught automatically.
---

On 26 December the server went through the R-28 window: container permissions were cut where they were wider than needed. The main subject was the Docker socket, through which a container can control the whole host.

## What was wrong

Two monitoring services — logs and resources — kept the Docker socket mounted directly. Whoever holds the socket can effectively do anything with the server, so monitoring does not need that access.

## What we did

Both services got a separate proxy that can only read: create, change and delete rights are closed through it, no port is published, and its network is internal. The logs service connects over the internal network; the event stream answers 200 and sees containers, while public access stays closed as before. The resources service moved to the same kind of proxy; its agent left the host network and reconnected — after fixing the forgotten external network in the config, the WebSocket connection came up and the panel answers 200.

In passing we checked all 43 containers for the auto-healer label: none had it, so the service was healing nothing. It was removed; the other services and proxies kept working.

## Audit instead of hope

The same day a Docker audit appeared, built into the existing daily check — no new timers. The audit:

- allows the socket only for the two read-only proxies and the management panel;
- forbids privileged mode, host network and mounting the root;
- compares container composition and images with yesterday's snapshot;
- catches new container create events;
- on any drift marks the check red and exits with code 1.

The first run after installation was clean: the socket is held only by the two proxies and the panel, no dangerous flags, the timer is active, and the restore check is 12 days old.

## What remains

The management panel still holds the socket as an administration tool. The remaining R-28 steps — an egress allowlist, a key-injecting proxy and privilege/workspace separation — will come in separate windows.
