---
topic: Закрытие live-выкладки session-folders 0.1.2
branch: docs/session-folders-012-close-87
worktree: .worktrees/session-folders-012-close-87
pr: #1256
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — live 0.1.2: verify ok 15:57:08Z, /api/stratum/v1/plugins → session-folders:0.1.2, /state → version 0.1.2, storeVersion 1; карточка/история/портал/инвентарь обновлены; кода нет
долгов заведено: 0 / в очереди: 106 (ledger, вне git)
---
# Закрытие live-выкладки session-folders 0.1.2 — 2026-12-24
## Цель и контракт
Зафиксировать live-выкладку session-folders 0.1.2 (PR #1255 merge b827dc12), закрыть карточку; кода не менять, только документация.
## План
- [x] Проверить live: verify-stratum-live, /api/stratum/v1/plugins, /api/stratum/v1/session-folders/state.
- [x] Обновить историю, портал, dsh-plugins, карточку, inventory, sessions-index.
- [x] Проверки: check-session-card, pr-ready, portal-sync, check-secrets.
Портал: docs/portal/plugins.md обновлён (0.1.2 live).
## Сделано
- Live 24.12: установка `20261224-session-folders-012` (бэкап 0.1.1); первый рестарт (guard ok 15:53:52Z) показал 0.1.1 — профиль подключает плагин симлинком на `/workspace/infra/dsh-session-folders`, а main стоял на `d3bcdb36`; после `git merge --ff-only origin/main` → `b827dc12` и повторного рестарта (`.cache/session-folders-012b-restart.sh`, guard ok try 2 15:56:13Z, wrap done 15:57:12Z) verify ok 15:57:08Z.
- Пробы: `GET /api/stratum/v1/plugins` → 200, 7 плагинов, `session-folders:0.1.2`; `GET /api/stratum/v1/session-folders/state` → 200, `ok:true`, `version:0.1.2`, `storeVersion:1`, folders 2.
- Обновлены история `docs/history/2026-12-24-folders-dispatcher.md`, `docs/portal/plugins.md`, `docs/dsh-plugins.md`, карточка `2026-12-24-api-v1-version-next.md` → выложено/archived (публикация b827dc12), inventory, sessions-index.
## Сомнения
- Рабочее дерево `/workspace` содержит незакоммиченные файлы других сессий; при обновлении main сохранены, `docs/scripts/registry.json` перегенерирован скриптом (записи других скриптов остались).
## Проверки
- `node scripts/verify-stratum-live.mjs` — ok; live-пробы выше; `check-session-card`, `pr-ready --scope=own`, `portal-sync --check`, `check-secrets.sh`.
## Публикация
b827dc12
## Дифф
docs/{history/2026-12-24-folders-dispatcher.md,portal/plugins.md,dsh-plugins.md,sessions/2026-12-24-api-v1-version-next.md,sessions/2026-12-24-session-folders-012-close.md,active.md,recon/inventory*}; карточка.
## Долги
- нет
проверено: 2026-12-24, verify-stratum-live и live-пробы 15:57:08Z
Простыми словами: версия 0.1.2 реально работает на сервере; API отдаёт версию плагина 0.1.2 и версию хранилища 1; документы закрыты.
Без ИИ: live-пробы, verify, git и проверки — скриптами; ИИ — только тексты.
