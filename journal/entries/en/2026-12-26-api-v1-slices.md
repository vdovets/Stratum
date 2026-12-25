---
title: API v1 — a manifest only for a live plugin
date: 2026-12-26
time: 00:00
tags: infrastructure, api, plugins
summary: On 25 December read-only API v1 slices were added for seven more plugins — the catalog grew to 14 plugins, 22 paths and 12 proxies. A live check after restart found five slices for plugins absent from the working profile, and they were removed the same evening. The result is 9 plugins, 17 paths, 7 proxies and 9 of 9 tests.
---

On 25 December the unified Stratum API was meant to cover the remaining plugins. By the evening this work had a flip side: the catalog listed plugins that are not running on the server. A live check caught the mistake, and the same evening the catalog returned to an honest number.

## What was added

Seven more plugins received read-only API v1 slices: a manifest and an OpenAPI description next to each. The catalog grew to 14 plugins, OpenAPI to 22 paths, and the number of proxy manifests to 12.

The proxy check now takes paths from the manifest itself rather than a separate list, so a forgotten or extra path is visible at once. After the DSH restart the catalog rose to 14 plugins, 22 paths and 12 proxies; the portal page with the catalog was updated.

## The live check found extras

Five of the seven plugins were not active in the working profile: their separate wrappers had been removed on 21 December, their functions moved into Spiral UI, and one plugin was never installed. They had no live routes.

The catalog, however, was assembled from every manifest in the repository and never asked whether the plugin was running. The very first live check after restart failed with a 404.

## Fixed the same evening

The slices of the five inactive plugins were removed. Two remained, whose state really answers 200 — `token-tweaks` and `vision-guard`. The catalog now shows 9 plugins, 17 OpenAPI paths and 7 proxy manifests; a contract test requires exactly nine manifests.

The live check is green again: nine plugins, 17 paths matching the expected ones, seven proxies, and old routes still answer 405. The slice and check tests are 9 of 9, and Spiral Home tests are 132 of 132.

## What follows

The mistake was caught right after restart, by a check rather than by a user: no data or services were affected. The lesson is written down plainly: a manifest in the repository is allowed only for a plugin active in the working profile, or the catalog itself must filter by active plugins. The second option is not done yet — it is an open debt.
