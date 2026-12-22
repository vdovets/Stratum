---
topic: Уточнение счётчика OpenAPI в портале (7 путей / 10 маршрутов v1)
branch: docs/openapi-count-fix-40
worktree: .worktrees/openapi-count-fix-40
pr: #1203
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — в portal/plugins.md указано OpenAPI 7 путей (всего 10 маршрутов v1)
долгов заведено: 0 / в очереди: 0
---
# Уточнение счётчика OpenAPI — 2026-12-22
## Цель и контракт
Исправить неточность в строке портала: живых путей OpenAPI 7 (state, i18n, dispatcher queue, guards, noai, reglament, models-health); 10 — общее число маршрутов v1 с openapi/plugins/health.
## Сделано
- `docs/portal/plugins.md`: «OpenAPI 7 путей (всего 10 маршрутов v1)» в строке Spiral 0.14.0.
## Сомнения
Нет: цифры взяты из verify 22.12 (`apiPaths 7`) и OpenAPI-файла.
## Проверки
- `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто; verify 0127 от 22.12 — apiPaths 7.
## Публикация
f8976940
## Дифф
docs/{portal/plugins.md,sessions/2026-12-22-openapi-count-fix.md}.
## Долги
- нет; проверено: агент 2026-12-22, verify 0127 (apiPaths 7).
Простыми словами: поправил в портале цифру: путей OpenAPI 7, а маршрутов v1 всего 10.
Без ИИ: правка и проверка счётчика — скриптами; ИИ — только формулировка.
