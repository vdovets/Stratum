---
title: The Dispatcher: work queue and sessions in one place
date: 2026-12-22
time: 12:00
tags: infrastructure, interface, process
summary: On 18 December the inventory showed 20 ready sessions, 143 active and 7 open pull requests against a limit of 2. Today the Dispatcher became a separate panel: the work queue and session console in one place, a Russian interface and safer cleanup. In live 0.1.3: 1,205 sessions in the catalog, archived-only deletion with a preview, 119 tests.
---

On 22 December the work queue and the session console moved into one panel. Before that, the number of parallel sessions had grown so large that a person could no longer keep them in their head without a dedicated place.

## Why a queue was needed

On 18 December the inventory counted 266 cards: 99 archived, 143 active, 20 ready and 4 parked. There were 7 open pull requests against a limit of 2, and 116 open debts.

The answer was not another table but a rule. WIP quotas limit work to two open pull requests, three claims and five questions; every debt must end in an outcome, and every question gets a three-day term. An overdue question freezes the work that depends on it. The Dispatcher counts all this without AI: it shows where the jam is and what will unblock the rest.

## The queue next to the sessions

On 22 December a separate “Dispatcher” panel appeared. By default it opens the “Queue” tab: quotas, the work registry, pull requests, claims, questions and the session watchdog; next to it are “Sessions”, “Inspection” and “Cleanup”. There are filters, a refresh button and an “Open session” button.

The console still has active and archived sessions, search, favourites, archiving, bulk actions, moving, renaming, the bin and inspection. In the first live check the queue held 5 works and the catalog held 1,203 sessions; by the final check the catalog had grown to 1,205. The data is read-only; no model is called for it.

The old session manager was removed from the working profile after the new panel had answered in live; favourites, the bin and settings were preserved. The autopilot for launching sessions, pull requests and merges is off: the Dispatcher shows, and the decision stays with a human. Spiral UI and the “Dispatcher” now share one sidebar block.

## Russian and English without a second interface

Spiral UI 0.12.1 joined the two panels in one frame, and 0.12.2 added an RU/EN button to the header. It switches the language of Spiral UI, DSH and the Dispatcher; the choice is stored in the browser.

The Dispatcher client 0.1.1 was translated into Russian: 61 missing keys were filled in, the “Cleanup” tab was added and the Chinese fallbacks were removed. The server side 0.1.2 translated 192 runtime strings and a template; tests check the parity of the two client tables — 97 and 101 keys. At that step the suite passed 118/118, and after the deletion guards — 119/119. The core, algorithms and data do not depend on language; labels and messages do.

## Cleanup with a preview

Dispatcher 0.1.3 closed part of the deletion risks. Cleanup now accepts a preview and returns the eligible sessions and blockers, requires confirmation, and works only with archived or pending-cleanup sessions; it does not touch open sessions or sessions with active work. At most 100 identifiers can be selected at a time; actions go to an audit log.

Before deletion the interface shows a report, the button for a non-archived session is disabled, the catalog is rendered in chunks of 120 with a “Show more” button, and the queue refreshes once a minute and honestly marks itself as stale when the data lags.

The panel did not reach live on the first attempt: the verification script got the route wrong and took stale access, so the deployment rolled back automatically several times. After the fix — a green check, Spiral UI 0.12.2 and Dispatcher 0.1.3 in the working interface.

Some work remains: a lock between processes is a separate debt, incomplete locales for other languages still fall back to Russian and English, and multilingual content has been moved to a separate task. The Dispatcher does not start work for a human and does not paint things green where there is no data. It shows the queue, the sessions and the obstacles — enough to avoid holding everything in one’s head.
