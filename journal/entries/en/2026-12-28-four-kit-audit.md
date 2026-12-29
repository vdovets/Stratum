---
title: Fewer tabs, an honest audit: what the four-kit review showed
date: 2026-12-28
time: 00:00
tags: infrastructure, interface, process
summary: On 27 December Spiral UI, the Dispatcher and the global plan were reviewed along four axes. The live check found two honest red spots — an empty Audit tab and failing Guard Facts; both were fixed. Extra tabs went too: 22 → 20 in Spiral UI and 5 → 4 in the Dispatcher.
---

On the evening of 27 December an audit ran against live versions with four questions: what counts as math, what is automated without new timers, what regulates itself, and what is actually needed. The check found two red spots — and both turned out to be real bugs fixed the same day. After the audit the interface got shorter and the plan got more honest.

## What the audit saw

At the time of the check, Spiral UI 0.22.1 and Dispatcher 0.2.7 were running: the API v1 catalog had 9 plugins, 17 paths and 7 proxies; the catalog held 1,288 sessions and 14 open debts. External portal pages were closed by the access list, internal ones answered 200.

Of 19 live endpoints, 18 were green and one was red: the Audit tab said "no data" because the context snapshot was never run. A second red block showed up in Guard Facts: the fact collector took the newest file in the sessions folder, which happened to be a service note without a header — so the check honestly failed on "no header". That is not an axis's opinion but a reading error.

## The two red spots — fixed

Guard Facts now skip files without a closed header and required fields: a service note no longer turns the block red. A test for this was added.

For the Audit tab there is now a thin wrapper: it runs the context snapshot and the portal snapshot in sequence, but checks each independently and returns a non-zero code if either step fails. The wrapper is called by the existing timer that already refreshes the portal snapshot — no new timer was introduced. The snapshot has been built manually: 61 sessions, cache health 98.5%, and the tab answers "ok".

## Fewer tabs

Spiral UI 0.23.0 removed two duplicate tabs: Portal (five static links — the portal remains a separate site) and Changelog (it repeated the portal journal; the old tab address opens Overview). Tweaks were renamed to Presets so they are not confused with Economy. Navigation went from 22 to 20 tabs.

In Dispatcher 0.2.8 Queue and Sessions were merged into one "Queue and Sessions" tab with a switcher; there are now 4 tabs instead of 5. "Boarding house" was never a separate tab and did not become one — the archive and history live inside Cleanup.

The changes are merged into the main branch, but at the time of the check the live server still showed 0.22.1 and 0.2.7: the new versions will come up after a DSH restart. That is a separate step, and we do not pretend it is done.

## Three things to the finish

The audit found that E3.1 and E3.2 were done while the E3 stage itself was still marked as not done. The status was synchronised; the program check gained a rule that catches this discrepancy automatically.

The first minimal commit of map E4.1 is closed by the release of map v0.1.0. Two distant items — map signature and offline mode E4.2, knowledge exchange E5 — are frozen with clear return conditions: signing will be needed when the map travels to another machine, exchange after two manual transfers with loss or error. What remains is the subagent sessions tab E6.24: the plan item exists, the product work is a separate debt.

The debt ledger held 14 items at the time of the audit; three more were filed and five closed: the remote access password, the first map commit and three audit findings. Twelve remain open. Tests: Spiral UI 132 of 132, Dispatcher 15 of 15, scripts 13 of 13.
