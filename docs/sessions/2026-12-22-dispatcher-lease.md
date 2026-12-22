---
topic: Диспетчерская — lease мутаций и проверка активности при переименовании
branch: docs/dispatcher-lease-32-close
worktree: .worktrees/dispatcher-lease-32-close
pr: #1193
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — lease в runtime, busy для параллельной записи, rename не трогает активную сессию; тесты 124/124
долгов заведено: 0 / в очереди: 0
---
# Диспетчерская — lease мутаций (P2) — 2026-12-22
## Цель и контракт
Закрыть часть P2-долга «гонки с работающим DSH»: одновременно выполняется только одна мутирующая операция Диспетчерской; повторный вызов получает `ok:false, code:"busy"`; lease живёт в runtime и освобождается в `finally`; rename проверяет `workspace/session-activity` и не трогает активную сессию.
## Сделано
- `lib/index.js`: `MUTATION_METHODS` (архив/очистка/избранное/rename/move/repair/settings и др.), `withMutationLease` с TTL 5 мин для зависших, обёртка `handleMethod` (внутренняя логика — `handleMethodInner`); `renameSessionViaHost` вызывает `readActivity` и при активности возвращает `code:"session-busy"` без вызова хоста.
- Версия `@stratum/spiral-dispatcher` 0.2.1, манифест API v1 0.2.1, CHANGELOG.
- Тесты: busy/параллельный rename (первый держит gate, второй busy, после release третий ok), активная сессия не переименовывается; всего Spiral+Диспетчерская 124/124.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs` — 124/124; live verify ok ts 13:28:41Z pub 401: state 0.13.0, plugin 0.2.1, i18n en nav 22, dispatcher works 6, sessions 1209, old API 405, apiPlugins 2, apiPaths 3, apiHealth true; live host содержит withMutationLease/MUTATION_METHODS/session-busy; рестарт stamp 20261222-dispatcher-lease-0126, бэкап `profile-backups/20261222-dispatcher-lease-0126` и `.cache/backups/20261222-dispatcher-lease-0126/spiral-home`.
## Сомнения
Оптимистичная версия и файловый fallback только при остановленном DSH остаются в P2-долге; lease — in-process на один плагин, после рестарта сбрасывается (это безопасно: активных операций нет). Проверка rename блокирует и активную сессию — при необходимости переименование активной сессии отложить.
## Публикация
97cb9c9e
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,package.json,api/manifest.json,CHANGELOG.md,test/dispatcher.test.mjs}; docs/{portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,sessions/*}.
## Долги
- нет; проверено: агент 2026-12-22, тесты 124/124; остаток P2 (optimistic version/file fallback) — в строке 595 ledger.
Простыми словами: Диспетчерская больше не запускает две операции записи одновременно и не трогает сессию, пока она выполняется.
Без ИИ: lease/форматирование/тесты — скриптами; ИИ — только реализация и проверка.
