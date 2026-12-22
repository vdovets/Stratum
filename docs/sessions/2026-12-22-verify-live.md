---
topic: Tracked live-verify Stratum — scripts/verify-stratum-live.mjs вместо .cache
branch: feat/verify-live-tracked-41
worktree: .worktrees/verify-live-41
pr: #1204
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — verify-stratum-live запускается из scripts и сверяет API v1 с манифестами; live verify ok (spiral 0.14.0, plugin 0.2.1, apiPaths 7, expectedPaths 7)
долгов заведено: 0 / в очереди: 0
---
# Tracked live-verify Stratum — 2026-12-22
## Цель и контракт
Убрать зависимость от .cache/verify-spiral-0127.mjs: один отслеживаемый скрипт читает версии из `infra/`, манифесты из `infra/*/api/manifest.json`, берёт cookie через `dsh-cookie-check.mjs --save` и проверяет live (state/i18n/dispatcher/catalog/favorites/health/old API/API v1).
## Сделано
- `scripts/verify-stratum-live.mjs`: `readManifests`, `expectedApiPaths`, `verifyLive`; ожидаемые пути OpenAPI строятся из манифестов (prefix + routes), проверяются версии плагинов в каталоге, наличие всех путей, `apiHealth`, state/i18n/queue фасад, старый `/manage-session` не 200.
- `scripts/verify-stratum-live.test.mjs`: 2 теста (пути из манифестов; битые манифесты пропускаются).
- Live-прогон 22.12: `verify ok` — spiral 0.14.0, plugin 0.2.1, state 0.14.0, nav 22, dispatcherWorks 6, sessions 1210, oldStatus 405, apiPlugins 2, apiPaths 7, expectedPaths 7, apiHealth true.
- `docs/portal/plugins.md`: раздел про tracked live-verify; план и ledger обновлены.
## Сомнения
Скрипт использует `/workspace/.tmp/dsh-cookie` (как и штатный `dsh-cookie-check.mjs`); при смене пути cookie — поправить константу. Для запуска из worktree нужен root репозитория main (cookie и live-профиль общие).
## Проверки
- `node --test scripts/verify-stratum-live.test.mjs` — 2/2; `node scripts/verify-stratum-live.mjs` — verify ok (apiPaths 7 = expectedPaths 7); `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
0cc55a24
## Дифф
scripts/{verify-stratum-live.mjs,verify-stratum-live.test.mjs}; docs/{sessions/2026-12-22-verify-live.md,portal/plugins.md,program/plan.json}; ledger вне git.
## Долги
- нет; проверено: агент 2026-12-22, live verify ok.
Простыми словами: проверка live теперь лежит в scripts и сама берёт версии/пути из манифестов, а не из временного файла .cache.
Без ИИ: проверка, тесты, live-прогон — скриптами; ИИ — только оформление.
