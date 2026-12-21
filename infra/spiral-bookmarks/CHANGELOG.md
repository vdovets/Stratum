# Changelog

## 0.3.1 — 2026-12-21

- Синхронизация заголовка с package.json (проверка plugin-versions).

## 0.3.0 — 2026-12-15

- E6.7: opt-in auto-bookmark after a finished assistant answer; finds messages
  by DSH's real `data-chat-flow-key`/`data-chat-flow-kind` markers (with
  `data-chat-node-key`/`data-message-id` fallback); cleaned quote; dedupe only auto entries.

## 0.2.0 — 2026-12-15

- Renamed the UI layer from beacons to bookmarks (`@stratum/spiral-bookmarks`);
  the event-beacon journal (`docs/spiral/beacons.md`) keeps its name.
- E6.8: a bookmark saves goal (session projection), plan (session projection),
  explicit files and a selected quote; «Продолжить отсюда» shows the resume
  context; search covers the context too.

## 0.1.0 — 2026-12-14

- First small piece of E6.7: quick beacons, left timeline, jump, next/prev, rename, delete, types.
