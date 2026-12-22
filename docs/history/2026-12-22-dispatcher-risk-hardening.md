# Диспетчерская: P2-защита удаления, батчей, каталога и свежести (2026-12-22)

## Что сделано
- `@stratum/spiral-dispatcher` 0.1.3: `session-history-purge` теперь принимает
  `dryRun:true` (возвращает `eligible`/`blockers`), требует `confirm:true`, удаляет
  только архивные или pending-cleanup сессии, не открытые и без активной работы;
  лимит 100 id за раз; аудит пишется в `storages/spiral-dispatcher-audit.jsonl`.
- UI: перед удалением — предпросмотр и отчёт блокеров; удаление неархивных
  отключено (кнопка disabled + сообщение); лимит выбора 100; каталог рендерится
  порциями по 120 с кнопкой «Показать ещё»; очередь обновляется раз в минуту и
  показывает «обновлено»/«устарел» (`data-spiral-dispatcher-freshness/stale/updated`).
- Тесты: Spiral+Диспетчерская 119/119, включая host-тест blocked/dryRun/confirm/audit.
- Решения владельца: автопилот снят с планов; языконезависимость ядра (P2) и
  мультиязычный контент (P3) в ledger; риски Диспетчерской закрыты частично
  (lock/lease между процессами — отдельный долг).

## Где видно
- DSH → «Диспетчерская» → «Сессии»: удаление только архивных после предпросмотра,
  большие списки порциями; «Очередь» — время обновления и пометка «устарел».
- Кнопка удаления у неархивной сессии неактивна; при попытке — подсказка
  «Сначала архивируйте».

## Live
- 22.12 07:10:36Z рестарт DSH: verify ok, pub 401; state 0.12.2, plugin 0.1.3;
  dispatcher works 5; catalog 1205; favorites/health 200; старый API 405;
  live host содержит `collectPurgeBlockers`, `confirm !== true`, `dryRun`, аудит;
  live client — freshness/MAX_BATCH_SELECTION/previewPurge/«Показать ещё».
- PR #1185, squash `c780dc69`; Spiral UI не менялся; откат плагина 0.1.2 через
  `dsh-install-plugins.sh --rollback 20261222-dispatcher-risk-0124 dsh-spiral-dispatcher`.

## Как проверить / откатить
- Проверка: `node --test infra/spiral-home/test/*.test.mjs
  infra/dsh-spiral-dispatcher/test/*.test.mjs` (119/119);
  `node .cache/verify-spiral-0124.mjs`; live `GET /state` → 0.12.2.
- Откат: плагин 0.1.2 из `/opt/stacks/dsh/home/profile-backups/20261222-dispatcher-risk-0124`;
  Spiral UI не менялся (0.12.2, бэкап `.cache/backups/20261222-dispatcher-risk-0124/spiral-home`).
