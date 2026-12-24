---
topic: Диспетчерская 0.2.6 live — история, портал, плагины
branch: docs/dispatcher-026-live-96
worktree: .worktrees/dispatcher-026-live-96
pr: #1263
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — live 0.2.6 подтверждён verify-stratum-live; история/портал/плагины обновлены; откат записан
долгов заведено: 0 / в очереди: 98 (ledger, вне git)
---
# Диспетчерская 0.2.6 live — 2026-12-24
## Цель и контракт
Закрыть live-факты выкладки Диспетчерской 0.2.6 (PR #1258 merge 4662739e): записать установку/рестарт/проверку/откат в историю, портал и каталог плагинов.
## План
- [x] Установка `20261224-dispatcher-026` (бэкап 0.2.5 в `/opt/stacks/dsh/home/profile-backups/20261224-dispatcher-026/dsh-spiral-dispatcher`).
- [x] Отложенная обёртка `.cache/dispatcher-026-restart.sh`; DSH перезапущен, StartedAt `2026-12-24T18:44:34Z`; `var/deferred-live.json` ok 19:45:31+01:00 (18:45:31Z).
- [x] Проверка: `verify-stratum-live` — verify ok (spiral 0.22.0, plugin 0.2.6, state 0.22.0, dispatcherWorks 27, apiPlugins 7, apiPaths 15=expectedPaths 15, apiProxies 5, oldStatus 405).
- [x] Обновлены `docs/history/2026-12-24-folders-dispatcher.md`, `docs/portal/plugins.md`, `docs/dsh-plugins.md`; откат записан.
Портал: docs/portal/plugins.md (0.2.6 live, 3 строки) + docs/dsh-plugins.md; portal-sync — в проверках.
## Сделано
- История получила live-факты 0.2.6; портал и каталог плагинов больше не говорят «в PR, не выложено».
- Откат: `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback 20261224-dispatcher-026 dsh-spiral-dispatcher` + рестарт DSH с guard.
## Сомнения
- Каталог в live: `dispatcherWorks` 27 (было 30) — очередь живая, это не ошибка; `sessions` 1250.
## Проверки
- `verify-stratum-live` — verify ok; `sessions-index`, `inventory`, `check-session-card`, `check-secrets`, `portal-sync --check`.
## Публикация
fbe73e8c
## Дифф
docs/history/2026-12-24-folders-dispatcher.md; docs/portal/plugins.md; docs/dsh-plugins.md; карточка.
## Долги
- нет
проверено: 2026-12-24, live verify ok; портал/история обновлены
Простыми словами: Диспетчерская 0.2.6 теперь действительно работает на сервере, и я записал это в историю, на портал и в список плагинов с командой отката.
Без ИИ: verify-stratum-live, проверки репозитория и обновление доков — скриптами; ИИ — только тексты.
