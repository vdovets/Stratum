---
topic: Закрытие Диспетчерской 0.2.2 (fallback учёта только offline, live)
branch: docs/dispatcher-fallback-close-45
worktree: .worktrees/dispatcher-fallback-close-45
pr: #1208
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — live verify ok ts 18:26:33Z (plugin 0.2.2, apiPaths 7=expectedPaths 7); history/portal/plan/ledger обновлены
долгов заведено: 0 / в очереди: 0
---
# Закрытие Диспетчерской 0.2.2 — 2026-12-22
## Цель и контракт
Зафиксировать live-выкладку 0.2.2 и закрыть карточки fallback-гейта и verify installed-версий; optimistic version остаётся долгом.
## Сделано
- Live: PR #1206 squash 67a916a3, установка 20261222-dispatcher-fallback-0220, рестарт DSH StartedAt 18:25:45Z, verify ok ts 18:26:33Z (plugin 0.2.2, state 0.14.0, apiPaths 7=expectedPaths 7, apiHealth true, old 405), повторный verify-stratum-live — dispatcherWorks 8.
- Обновлены `docs/history/2026-12-22-dispatcher-lease.md`, `docs/portal/plugins.md`, `docs/program/plan.json`, ledger; карточки fallback (выложено, 67a916a3) и verify-installed (влито, f7a02147 — PR #1207) закрыты.
## Сомнения
Optimistic version мутаций не входил в 0.2.2; lease и session-activity есть, остаётся сравнение ожидаемой версии. Запись API v1 через approval и манифесты других плагинов — отдельные долги.
## Проверки
- `node scripts/verify-stratum-live.mjs` — verify ok (plugin 0.2.2, apiPaths 7=expectedPaths 7); `restart.log` — VERIFY OK 18:26:33Z; тесты Spiral+Диспетчерская 125/125; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
67a916a3
## Дифф
docs/{history/2026-12-22-dispatcher-lease.md,portal/plugins.md,program/plan.json,sessions/*}; ledger вне git.
## Долги
- optimistic version мутаций — перенесён в docs/sessions/2026-12-22-dispatcher-fallback.md.
Простыми словами: Диспетчерская 0.2.2 работает в live и проверена после рестарта; карточки закрыты, остался только optimistic version.
Без ИИ: установка, рестарт, verify, тесты — скриптами; ИИ — только оформление.
