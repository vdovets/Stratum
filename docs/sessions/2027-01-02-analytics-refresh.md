---
topic: Снимок аналитики и карт портала — автоматическое обновление (analytics-refresh)
branch: docs/analytics-refresh-2027-01-02
worktree: .worktrees/analytics-refresh-2027-01-02
date: 2027-01-02
guards: pending
state: archived
last-touched: 2027-01-02
status: готово
state: archived
долгов заведено: 0 / в очереди: 0
---
# Снимок аналитики и карт портала — 2027-01-02
## Цель и контракт
Контракт: обновить снимок аналитики и карты портала без модели; готово, когда изменённые файлы закоммичены и PR открыт.
## План
1. analytics.mjs и maps-sync — выполнено
2. проверки выполнены; версия портала не бампается (--allow-same-version)
3. Портал: docs/portal/analytics.json и карты обновлены — выполнено
## Сделано
- Обновлены docs/portal/analytics.json, карты tools/rules/admin-scripts; версия портала не бампается.
## Проверки
- analytics.mjs, maps-sync, links-check, check-secrets, sessions-index, inventory — выполнены скриптом.
## Сомнения
- Автоматический регламентный прогон; ИИ не участвовал.
## Публикация
нет
## Дифф
docs/portal/analytics.json, docs/portal/tools.md, docs/portal/rules.md, docs/sessions/2027-01-02-analytics-refresh.md, docs/recon/inventory*
## Долги
- нет
проверено: 2027-01-02, scripts/analytics-refresh-run.sh
приёмка: 0 вопросов, до кода
Простыми словами: портал получает свежий снимок аналитики и карт автоматически.
