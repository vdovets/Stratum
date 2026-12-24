# Changelog

## 0.1.1 (2026-12-24)

- «Новая сессия в папке» больше не ловит чужие новые сессии: на актуальном DSH используется `uiWorkspace.openWorkspace(workspaceId, beforeOpen)` и точный `sessionId` из `beforeOpen`; сессия остаётся в том же рабочем пространстве, где её открыли.
- Legacy-фолбэк pending (старый DSH без `openWorkspace`) ограничен 20 секундами вместо 30 минут; просроченные заявки удаляются.

## 0.1.0 (2026-12-14)

- Add virtual session folders stored on the host (`storages/session-folders.json`)
  and rendered as collapsible groups inside each workspace in the sidebar.
- Add session context-menu entry «В папку» with folder assignment, unassign and
  «Новая папка…».
- Add folder create/rename/delete dialogs and a «＋ Папка» row per workspace.
