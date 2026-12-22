---
topic: Закрытие Spiral 0.15.0 и Диспетчерской 0.2.3 (P3 UI языка + optimistic version настроек)
branch: docs/p3-ui-optimistic-close-51
worktree: .worktrees/p3-ui-optimistic-close-51
pr: #1214
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — live verify ok ts 18:49:30Z (spiral 0.15.0, plugin 0.2.3, apiPaths 7=expectedPaths 7); history/portal/plan/ledger обновлены
долгов заведено: 0 / в очереди: 0
---
# Закрытие Spiral 0.15.0 и Диспетчерской 0.2.3 — 2026-12-22
## Цель и контракт
Зафиксировать live-выкладку Spiral 0.15.0 (P3 UI «Язык контента») и Диспетчерской 0.2.3 (optimistic version настроек), закрыть карточки; API v1 запись/манифесты и optimistic rename/move остаются долгами.
## Сделано
- Live: PR #1213 squash 69f5bbd5, PR #1212 squash 626489dd; установка 20261222-p3-ui-optimistic-030, рестарт StartedAt 18:48:41Z; verify ok ts 18:49:30Z: spiral 0.15.0, plugin 0.2.3, state 0.15.0, apiPaths 7=expectedPaths 7, dispatcherWorks 8, old 405.
- Обновлены `docs/history/2026-12-22-p3-ui-optimistic.md`, `docs/portal/plugins.md`, `docs/program/plan.json`, ledger; карточки p3-ui-lang (выложено, 69f5bbd5) и dispatcher-optimistic (выложено, 626489dd) закрыты.
## Сомнения
P3 UI показывает счётчики/заметки, отдельного экрана переводов и словарной сегментации нет (осознанно отложено). Optimistic version покрывает настройки; rename/move защищены lease/session-activity/live/offline, но не сравнением ожидаемой версии.
## Проверки
- `node scripts/verify-stratum-live.mjs` — verify ok (spiral 0.15.0, plugin 0.2.3, apiPaths 7=expectedPaths 7); `restart.log` — VERIFY OK 18:49:30Z; тесты 126/126; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
69f5bbd5
## Дифф
docs/{history/2026-12-22-p3-ui-optimistic.md,portal/plugins.md,program/plan.json,sessions/*}; ledger вне git.
## Долги
- API v1 запись через approval/манифесты — перенесён в docs/sessions/2026-12-22-api-v1-write.md.
- optimistic version для rename/move — перенесён в docs/sessions/2026-12-22-dispatcher-optimistic.md.
Простыми словами: обе версии уже в live и проверены после рестарта, карточки закрыты; остаётся API v1 с approval и optimistic для rename/move.
Без ИИ: установка, рестарт, verify, тесты — скриптами; ИИ — только оформление.
