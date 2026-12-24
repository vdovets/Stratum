---
topic: Папки сессий — handoff-сессия не уезжает в чужую папку (session-folders 0.1.1)
branch: fix/session-folders-handoff-81
worktree: .worktrees/session-folders-handoff-81
pr: #1248
status: выложено
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — «Новая сессия в папке» назначает точный sessionId из openWorkspace; чужие handoff-сессии в папку не попадают; legacy pending 20 с; тесты 14/14
долгов заведено: 0 / в очереди: 0
---
# Папки сессий — handoff-сессия не уезжает в чужую папку — 2026-12-24
## Цель и контракт
Новая сессия из кнопки перехода должна оставаться в том же рабочем пространстве, где закрывается старая, и не назначаться в чужую папку («Регламентные сессии»). Контракт: «Новая сессия в папке» назначает только ту сессию, которую открыл сам DSH; чужие новые сессии не захватываются.
## Сделано
- `client.js`: при наличии `uiWorkspace.openWorkspace(workspaceId, beforeOpen)` id сессии берётся точно из `beforeOpen` и назначается в папку; `startSession`-фолбэк с pending работает только на старом DSH.
- Legacy pending window сокращён с 30 минут до 20 секунд; просроченные заявки удаляются (больше не ловят сессии, созданные позже, включая handoff).
- Версия 0.1.1 (package/CHANGELOG/README), документация портала и dsh-plugins обновлены; тест в `slot.test.mjs` на точный id из openWorkspace и отсутствие 30-минутного окна.
## Сомнения
Если DSH-версия без `openWorkspace`, остаётся короткое окно 20 с: в этом окне чужая новая сессия в том же workspace ещё может попасть в папку — это осознанный фолбэк для старых сборок; на текущем live используется точный id.
## План
- [x] Исправить точное назначение сессии из папки (openWorkspace/beforeOpen) и короткое pending-окно.
- [x] Тесты, версия 0.1.1, документация портала/dsh-plugins.
- [x] Портал: docs/portal/plugins.md и docs/dsh-plugins.md обновлены в PR.
## Проверки
- `node --test infra/dsh-session-folders/test/*.test.mjs` — 14/14; `node --check client.js`, `node --check index.js`; `pr-ready --scope=own`, `check-secrets.sh`, `check-session-card`, `links-check`; live 24.12: установка `20261224-plugins-1300`, package `0.1.1`, `GET /api/stratum-folders/state` → 200 ok, verify ok (spiral 0.22.0/plugin 0.2.5/deferred-live 11:01:58+01:00).
## Публикация
57f8098e
## Дифф
infra/dsh-session-folders/{client.js,package.json,CHANGELOG.md,README.md,test/slot.test.mjs}; docs/{portal/plugins.md,dsh-plugins.md,sessions/2026-12-24-session-folders-fix.md}.
## Долги
- нет
проверено: 2026-12-24, `node --test infra/dsh-session-folders/test/*.test.mjs` (14/14).
Простыми словами: новая сессия из папки теперь назначается по своему точному id, а не «любая новая за 30 минут»; ручная сессия перехода остаётся в своём рабочем пространстве и в чужую папку не уезжает.
Без ИИ: тесты, синтаксис и проверки — скриптами; ИИ — только правки и тексты.
