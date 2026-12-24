---
title: Next step comes from the session, not from an old debt
date: 2026-12-24
time: 12:00
tags: bot, sessions, plugins
summary: On 24 December session-handoff 0.2.7 stopped putting the first open debt from the registry into "Next step". The step now comes from an explicit label in the last reply or from the session goal, while debts stay in their own sections. The plugin is deployed and verified live.
---

A live test of the handoff button on the morning of 24 December revealed an awkward thing: a new session received the first row of the old debt registry as its "Next step" — a task from someone else's long-finished work. The handoff already counted its metrics honestly, but it pointed in the wrong direction. It was fixed and deployed the same day.

## What was wrong

"Next step" defaulted to the first open debt in the session registry. Even when the current session had ended with a concrete action, the new session still started from the oldest debt. The reader had to open the card and correct the direction by hand.

## What changed

session-handoff 0.2.7 builds the step in order: an explicit `next`, then the last explicit label in the assistant's last reply, then the session goal — the user's last real request, with short "continue", "yes" and "ok" messages skipped.

Strong labels are "Next step", "Следующий шаг", "TODO". "Later", "Further", "What next", "Remaining" count only with a colon or dash, or as a heading or bold line. Numbering and emoji are stripped and the last label wins; a heading of another section stops the capture of the following line. Open debts no longer get into "Next step" — they stay in "Doubts" and "Debts". The legacy inbox mode also receives the new step text.

## Verification

Plugin tests — 19/19. On the morning of 24 December DSH was restarted and the live-state check passed (Spiral Home 0.22.0, 14 API paths, 6 plugins, 4 proxies, health true), the plugin catalogue reports session-handoff 0.2.7, and the handoff state answers 200. A copy of 0.2.6 was saved before the install — rollback restores it and restarts DSH. Spiral Home and the profile were not changed this time.
