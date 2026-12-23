---
topic: E2.4.3 — автопроверка проекций change record
branch: feat/e2-guards-projections-63
worktree: .worktrees/e2-guards-projections-63
pr: #1227
status: влито
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — change-record --check/--sync сверяет проекции в карточке, плане, архитектурной карте и портале; --check включён в pr-ready; записи синхронизированы; тесты change-record 5/5
долгов заведено: 0 / в очереди: 0
---
# E2.4.3 — автопроверка проекций change record — 2026-12-23
## Цель и контракт
Закрыть автоматизируемую часть E2.4.3: одна каноническая JSON-запись change record даёт проекции в карточку, план, архитектурную карту и портал, а дрейф ловится автоматически; 10 реальных отметок пользы стражи не выдумываем.
## Сделано
- `scripts/change-record.mjs`: `--check` (валидация всех записей + сверка карточки `docs/sessions/<id>.md`, `plan.json` → `changes`, блоков `<!-- change-records:start/end -->` в `docs/architecture-map.md` и `docs/portal/plugins.md`) и `--sync` (пересобрать проекции из канонических записей); `projectRecord` карточки — компактная строка.
- `scripts/pr-ready.mjs`: шаг «проекции change record» (свой слой), дрейф блокирует PR.
- Записи синхронизированы: `2026-12-14-e2-guards` (branch feat/e2-guards-29, PR #1187, 22a059b3, doing; открыт только замер 10 отметок), `2026-12-22-dispatcher-risk-hardening` (done).
- Обновлены `docs/experiments/e2-guards.md`, `docs/architecture-map.md`, `docs/portal/plugins.md`, `docs/program/plan.json`, `docs/scripts/registry.json`, карточка.
## Сомнения
E2.4.3 остаётся `doing`: 10 реальных отметок владельца/стражей «полезно / ложная / вмешалось / цена» без наблюдений не выдумываем. Проекции в «карту» — это секция change records в `docs/architecture-map.md` (не архитектурные узлы).
## Проверки
- `node --test scripts/change-record.test.mjs` — 5/5; `node scripts/change-record.mjs --check`; `node scripts/check-session-card.mjs --all`, `pr-ready`, `check-secrets.sh`, `links-check.mjs` — чисто.
## Публикация
88c77dcf
## Дифф
scripts/{change-record.mjs,change-record.test.mjs,pr-ready.mjs}; docs/{changes/2026-12-14-e2-guards.json,experiments/e2-guards.md,architecture-map.md,portal/plugins.md,program/plan.json,scripts/registry.json,sessions/2026-12-14-e2-guards.md,sessions/2026-12-22-dispatcher-risk-hardening.md,sessions/2026-12-23-e2-guards-projections.md,sessions/active.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test scripts/change-record.test.mjs` (5/5) и `node scripts/change-record.mjs --check`.
Простыми словами: одна запись об изменении сама раскладывается в карточку, план, карту и портал, а скрипт следит, чтобы они не разъехались; десять оценок пользы стражей всё ещё ждём от реальных сессий.
Без ИИ: сверка проекций, синхронизация и тесты — скриптами; ИИ — только код проверки и формулировки.
