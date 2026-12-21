---
title: One Home for the Panels: Spiral UI Gathers Rules, Skills and Checks
date: 2026-12-21
time: 12:00
tags: infrastructure, interface
summary: The DSH menu is back to the DeepSeek brand: panels are gathered in Spiral UI, and after the first live check the Session Manager button returned (0.10.1). Inside are the Rules, Skills, Tasks and Checks tabs, and the GenUI switch gained confirmation and an audit trail.
---

This morning the sidebar lost four buttons and the project home brought them back
as tabs. The DeepSeek brand returned to the sidebar, the panels gathered behind
one entry — Spiral UI — and everything else moved inside.

## A one-button menu

`@stratum/pwa-brand` 0.4.1 no longer replaces the logo and name in the sidebar,
so the stock DeepSeek brand is back. `@stratum/spiral-home` 0.9.6 hides the
panel buttons, leaving only Spiral UI (and "More"): Check/Gate, Handoff, Economy
and Plugins became tabs inside the home. Three new tabs joined them — Rules
(30), Skills (14) and Tasks (34) — all served by one state route, with no extra
requests.

After the first live look the owner asked to bring the Session Manager button
back — 0.10.1 makes a CSS exception for it: the menu keeps Spiral UI and that
button, the rest of the panels stay hidden. It also ships the
`session-cancel-one.mjs` script, which cancelled the stuck session this morning
before the restart.

## The GenUI switch

Version 0.9.5 adds a global GenUI switch to Tweaks — Off/Mini/Standard/Plus. A
change asks for confirmation, warns about the prefix-cache reset and is written
to the audit log; tier prices are shown honestly, with exact numbers coming from
token-report rather than a guess.

## Four wrappers, one tab

0.10.0 folds the console checks of four wrappers (one-gate, agent-diet,
spiral-guards, no-ai-window) into a single Checks tab: Gate, Red Window, AGENTS
Diet and Guard Facts run on the same cores with non-overlapping routes and 81
tests. The wrappers themselves stay in the live profile until a check and an
explicit "yes": the red-window hook moves in the same step.

## Where it is already visible

All versions are in main. 0.9.6 is deployed to the live tree with a backup, and
the morning DSH restart in a quiet window has happened — brand, menu and tabs
are live now; 0.10.1 will apply with the next guarded restart. Tests: Spiral
75/75 (0.9.6), 81 (0.10.0), 84 (0.10.1), pwa 13/13.
