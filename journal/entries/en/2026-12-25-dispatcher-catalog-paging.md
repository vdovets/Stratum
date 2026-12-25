---
title: "A dispatcher for 1,250 sessions: the catalogue arrives in pages"
date: 2026-12-25
time: 00:00
tags: infrastructure, sessions, performance
summary: "On 24 December the dispatcher's 0.2.5 and 0.2.6 releases moved the session catalogue to server-side pages and filters. Instead of loading the whole queue at once, the interface fetches the first page and \"Show more\" loads the next one. The live check passed on 1,250 sessions."
---

On 24 December the dispatcher stopped pulling the entire session catalogue before the first render. The change came in two releases: 0.2.5 added server-side selection, 0.2.6 brought it to the interface. Both were deployed and checked live.

## What was wrong

By mid-December the project had more than a thousand sessions: the catalogue held 1,205 rows back on 22 December and 1,245 records by the evening of the 24th. The interface requested and rendered all of them before showing the list. Every time the panel opened, it began with the same pause, even when the reader needed only one or two records.

## What changed

A server request for the catalogue now accepts a query, domain, workspace, favourites flag, offset and limit (from 1 to 500), and returns the total count, offset and limit. Without the new parameters the response is unchanged — old callers do not break.

The first batch in the interface is 500 rows. The "Show more" button requests the next page, and if that page does not fill the window it adds 120 rows; the counter shows "Shown X of Y" from the server total. Rows outside the screen are rendered lazily with `content-visibility` — that is not virtualisation, and the documentation now says exactly that.

## Verification

The dispatcher's tests are 15 of 15, and the manifest version check is 1 of 1. Live probes on 24 December: `session-catalog` with limit 2 returned a total of 1,245 and two items; the API catalogue shows 7 plugins, 15 paths and 5 proxies; the working state held 27 jobs and 1,250 sessions. Version 0.2.5 went out during the day; 0.2.6 followed DSH's restart in the evening. A copy of the previous version was saved before the install, and rollback restores it and restarts DSH.
