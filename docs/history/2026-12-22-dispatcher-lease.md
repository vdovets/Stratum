# 2026-12-22 — Диспетчерская 0.2.1: lease мутаций и rename активной сессии

- Что: P2-часть «гонки с DSH» — мутирующие методы `@stratum/spiral-dispatcher` (`session-history-archive/prune/purge/favorite-set`, `session-tombstone-forget`, `session-rename`, `session-move-workspace/batch`, `session-health-repair/source-migrate`, `settings-mutate`) идут через in-process lease в runtime: одновременно одна запись, повтор получает `ok:false, code:"busy"`; lease освобождается в `finally` (TTL 5 мин на зависший случай). `session-rename` проверяет `workspace/session-activity` и при активности возвращает `code:"session-busy"` без вызова хоста.
- Где видно: панель «Диспетчерская» / `POST /spiral-dispatcher/api/session-rename`; при параллельной записи — busy; версия 0.2.1 в `/api/stratum/v1/plugins`, манифест API v1 0.2.1.
- Как проверено: `node .cache/verify-spiral-0126.mjs` → verify ok ts 13:28:41Z pub 401: live state 0.13.0, plugin 0.2.1, i18n en nav 22, dispatcher works 6, sessions 1209, old API 405, apiPlugins 2, apiPaths 3, apiHealth true; live host содержит `withMutationLease`/`MUTATION_METHODS`/`session-busy`; тесты 124/124.
- Откат: `scripts/dsh-install-plugins.sh --rollback 20261222-dispatcher-lease-0126 dsh-spiral-dispatcher` + рестарт DSH с guard; бэкап профиля `profile-backups/20261222-dispatcher-lease-0126`, бэкап Spiral `.cache/backups/20261222-dispatcher-lease-0126/spiral-home`; lease аддитивен, старые методы работают.
- PR: https://github.com/vdovets/Stratum/pull/1193 (squash `97cb9c9e`).
- Остаток P2-долга: optimistic version и файловый fallback только при остановленном DSH — в ledger, строка 595.
Простыми словами: Диспетчерская теперь не выполняет две операции записи одновременно и не переименовывает сессию, пока она выполняется; всё проверено в live.
Без ИИ: установка плагина, рестарт, verify, проверка lease в live-хосте и тесты — скриптами; ИИ — только сопровождение.
