# Changelog

## 0.1.1 (2026-12-24)

### Fixed
- «Новая сессия в папке» на актуальном DSH использует `uiWorkspace.openWorkspace(workspaceId, beforeOpen)` и точный `sessionId` из `beforeOpen`; pending других сессий этого workspace очищается, назначение повторяется до 2 раз при ошибке; таймер pending снимается при выгрузке плагина.
- Legacy-фолбэк (старый DSH без `openWorkspace`) ограничен 20 секундами вместо 30 минут; просроченные заявки удаляются.

## 0.1.0 (2026-12-14)

- Add virtual session folders stored on the host (`storages/session-folders.json`)
  and rendered as collapsible groups inside each workspace in the sidebar.
- Add session context-menu entry «В папку» with folder assignment, unassign and
  «Новая папка…».
- Add folder create/rename/delete dialogs and a «＋ Папка» row per workspace.
