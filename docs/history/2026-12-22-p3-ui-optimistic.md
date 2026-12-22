# 2026-12-22 — P3 UI языка контента (Spiral 0.15.0) и optimistic version настроек (Диспетчерская 0.2.3)

- Что:
  - Spiral Home 0.15.0 — в снимок памяти добавлен тип `content-lang` («Язык контента»): счётчики ru/en/zh/mixed/und из `.cache/content-lang.json`, число помеченных переводов и stale/missing из `.cache/content-translations.json`; тексты не отдаются, автоперевода нет. PR #1213 squash `69f5bbd5`.
  - Диспетчерская 0.2.3 — `settings-mutate` принимает `expectedRevision`; расхождение даёт `{ok:false, code:"version-conflict", revision}` без записи; клиент шлёт текущую ревизию и обновляет её при конфликте. PR #1212 squash `626489dd`.
- Где видно: `https://agents.offlinenet.io/api/stratum-spiral-home/memory` → `types` содержит `content-lang`; live Spiral 0.15.0 и Диспетчерская 0.2.3.
- Как проверено: установка `dsh-install-plugins.sh 20261222-p3-ui-optimistic-030 spiral-home dsh-spiral-dispatcher` (бэкап `profile-backups/20261222-p3-ui-optimistic-030`), рестарт DSH `StartedAt 18:48:41Z`; `restart.log` — verify ok ts 18:49:30Z: spiral 0.15.0, plugin 0.2.3, state 0.15.0, apiPaths 7=expectedPaths 7, dispatcherWorks 8, apiHealth true, old 405; повторный `node scripts/verify-stratum-live.mjs` — verify ok.
- Тесты: Spiral+Диспетчерская 126/126.
- Откат: `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback 20261222-p3-ui-optimistic-030 spiral-home dsh-spiral-dispatcher`, затем рестарт DSH с guard и verify. Новые поля аддитивны; 0.2.2/0.14.0 возвращаются как были.
- Остаётся: API v1 запись через approval и манифесты/OpenAPI остальных плагинов; optimistic version для rename/move.
Простыми словами: в памяти появился раздел «Язык контента», а настройки Диспетчерской больше не перезапишут чужие изменения; обе версии уже в live и проверены после рестарта.
Без ИИ: установка, рестарт, verify, тесты — скриптами; ИИ — только сопровождение и документация.
