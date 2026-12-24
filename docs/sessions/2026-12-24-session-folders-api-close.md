---
topic: Закрытие live-проверки session-folders 0.1.1 в Stratum API v1
branch: docs/session-folders-api-close-86
worktree: .worktrees/session-folders-api-close-86
pr: #1254
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — live: /api/stratum/v1/plugins → session-folders:0.1.1 + dispatcher:0.2.5 (7), proxy state 200 ok, verify ok 10:12:21Z; карточка/история/портал/ledger закрыты; кода нет
долгов заведено: 0 / в очереди: 1
---
# Закрытие live-проверки session-folders 0.1.1 в Stratum API v1 — 2026-12-24
## Цель и контракт
Зафиксировать live среза API v1 для session-folders (PR #1253, `1f83e448`), закрыть карточку/долг; кода не менять, только документация.
## План
- [x] Проверить live: verify-stratum-live, v1 /plugins, proxy /state, OpenAPI 15 путей.
- [x] Обновить карточку, историю, портал, dsh-plugins, ledger, sessions-index, inventory.
- [x] Портал: docs/portal/plugins.md live-статус обновлён в PR.
## Сделано
- Live 24.12: отложенная обёртка `.cache/session-folders-api-restart.sh` — `guard ok try 1` 10:11:35Z, `verify ok` 10:12:21Z (`var/deferred-live.json` → ok 11:12:21+01:00), `apiPlugins 7`, `apiPaths 15=expectedPaths 15`, `apiProxies 5`, `oldStatus 405`.
- Пробы: `GET /api/stratum/v1/plugins` → 200, count 7: `dispatcher:0.2.5`, `genui-session:0.1.0`, `registry:0.1.0`, `session-folders:0.1.1`, `session-handoff:0.2.7`, `spiral-home:0.22.0`, `tags:0.1.1`, errors []; `GET /api/stratum/v1/session-folders/state` → 200 `ok:true`, version 1/storeVersion 1, folders 2; OpenAPI 15 путей, включая `/api/stratum/v1/session-folders/state`.
- Карточка `2026-12-24-session-folders-api.md` → выложено/archived, публикация `1f83e448`; история, портал, dsh-plugins обновлены; ledger P3 закрыт; plugin live 0.1.1, код и версия не менялись (переустановка не требовалась).
## Сомнения
- `version` в ответе `/api/stratum/v1/session-folders/state` — версия хранилища (1), не версия плагина; версия плагина подтверждается `package.json` и `/api/stratum/v1/plugins`.
- Рабочее дерево `/workspace` содержит незакоммиченные файлы других сессий; к этому PR не относятся.
## Проверки
- verify-stratum-live ok; live-пробы выше; check-session-card, pr-ready --scope=own, portal-sync --check, check-secrets, links-check.
## Публикация
нет
## Дифф
docs/history/2026-12-24-folders-dispatcher.md; docs/portal/plugins.md; docs/dsh-plugins.md; docs/sessions/{2026-12-24-session-folders-api.md,2026-12-24-session-folders-api-close.md}; docs/recon/inventory*; docs/sessions/active.md.
## Долги
- нет
приёмка: 0 вопросов, до кода
проверено: 2026-12-24, verify-stratum-live и live-пробы
Простыми словами: session-folders теперь виден в общем каталоге API v1, его прокси-адрес отвечает 200, документы и долг закрыты.
