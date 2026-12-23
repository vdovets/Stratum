---
title: API v1: writes require approval — now in the web and Telegram
date: 2026-12-23
time: 12:00
tags: infrastructure, api, security
summary: On 23 December API v1 closed its last debt: a write through the common entry point is approved by the owner from the CLI, a web card or a Telegram reply. An approval is one-shot and lives 15 minutes; if Telegram is unavailable, the request keeps waiting. Live verification and tests passed.
---

On the morning of 23 December API v1 already accepted writes, but they could only be approved by one command from the terminal. Soon approval arrived in Telegram and in the web panel: the same mechanism now takes the owner's decision from three sides, and pending requests are visible in the interface.

## The last debt closed

In the night release API v1 shipped with a single allowed write path — a proposal to the reglament — and an honest caveat that approval was still file-based and CLI-only. On 23 December Spiral Home 0.19.0 and 0.20.0 removed that caveat; a Dispatcher update, 0.2.4, shipped the same day.

Spiral Home 0.19.0 taught API v1 to send an approval request to the Telegram bridge, into the "Alerts" topic. The `allowed-once` or `rejected` answer is applied to the same one-shot store as the CLI; if the bridge is unavailable, returns an error or times out, the request stays pending — the system fails closed instead of letting it through. A CLI decision still takes priority.

Spiral Home 0.20.0 added the web card. The Spiral UI "Overview" now has an "API v1 approvals" block: pending requests with the action, reason and expiry, and "Approve" / "Reject" buttons. Expired requests are shown without buttons. A web answer is marked as the owner's decision from the interface and written to the same one-shot store. The OpenAPI path set did not change — still 14 paths.

## How approval works

An approval is created by a write request: without permission the API answers 428, and a pending, rejected, foreign, expired or already-used one answers 409. An approval lives 15 minutes and is consumed before the operation runs, so it cannot be applied twice. In a live probe a nonexistent id returned 404 and a bogus decision returned 400.

The result is one thing: a write through the common entry point has three equal approval channels — CLI, Telegram and the web panel — and all of them converge on one one-shot approval. There is still only one write operation, a proposal to the reglament; extending it is separate work.

## Verified live

The updates were installed by a script with backups of the previous versions, the restart ran under the guard, and the live check confirmed: Spiral Home 0.20.0 and Dispatcher 0.2.4 are running, the catalogue has six plugins, 14 paths, four proxies, health is green, and the old routes answer 405. Live probes of the web card: `/state` returns an empty list of pending approvals, a decision on a nonexistent request gives 404, a bogus action gives 400. Spiral Home tests — 125 of 125, approval tests — 7 of 7, the secrets check is clean. Rollback restores the previous version from backup by script; the route and snapshot are additive, and the old API and interface button did not change.
