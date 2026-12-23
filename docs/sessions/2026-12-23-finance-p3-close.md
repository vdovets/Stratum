---
topic: Закрытие карточки finance-p3 (Spiral Home 0.21.0 live)
branch: docs/finance-p3-close-73
worktree: .worktrees/finance-p3-close-73
pr: #1237
status: handoff
state: waiting
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — PR #1235 (ad7fdc0b) + #1236 (18f32b29) влиты; Spiral Home 0.21.0 live verify ok 07:45:54Z; GET finance stale true → POST finance/refresh 200 ok (generatedAt 2026-12-23T07:46:44.081Z) → stale false; карточка finance-p3 закрыта (выложено, archived); кода в этом PR нет
долгов заведено: 0 / в очереди: 0
---
# Закрытие карточки finance-p3 — 2026-12-23
## Цель и контракт
Зафиксировать live-выкладку Spiral Home 0.21.0, живую пробу кнопки снимка и закрыть карточку finance-p3; только документация/индексы.
## Сделано
- PR #1235 (ad7fdc0b) + #1236 (18f32b29) влиты; live 0.21.0, verify ok 07:45:54Z; GET /finance stale true → POST /finance/refresh 200 ok (07:46:44Z) → GET stale false.
- `docs/history/2026-12-23-finance-p3-ui.md`, `docs/finance-plugin.md`, `docs/portal/plugins.md` (0.21.0 live), план: долг `finance-p3` → done; карточка → выложено/archived; индекс/инвентарь.
## Сомнения
Нет: live-проверка выполнена; бэкап/откат 063 записан. Первая попытка 062 откатилась из-за manifest/openapi 0.20.0 — исправлено #1236.
## Проверки
- `node scripts/verify-stratum-live.mjs` — verify ok; live GET/POST finance — 200/ok; `change-record --check`, `inventory --check`, `sessions-index --check`, `check-session-card --all`, `check-secrets.sh`, `links-check.mjs`.
## Публикация
нет
## Дифф
docs/{history/2026-12-23-finance-p3-ui.md,finance-plugin.md,portal/plugins.md,program/plan.json,sessions/2026-12-23-finance-p3-ui.md,sessions/2026-12-23-finance-p3-close.md,sessions/active.md,recon/inventory.json,recon/inventory-report.md}.
## Долги
- нет
проверено: 2026-12-23, `node scripts/verify-stratum-live.mjs` (verify ok 07:45:54Z) и live GET/POST finance (stale true→false).
Простыми словами: новая версия финансов уже работает на сервере, кнопка «Пересобрать снимок» проверена вживую, долг закрыт.
Без ИИ: verify, live-пробы, тесты и проверки — скриптами; ИИ — только тексты и закрытие карточки.
