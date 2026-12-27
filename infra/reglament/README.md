# Регламент без модели: systemd-таймеры для механических задач

Этап 1 решения [0019](../../docs/decisions/0019-token-economy.md): задачи, которые
просто запускают готовый скрипт, не поднимают сессию DSH (промпт ~130k токенов на
каждый запуск) — их запускает systemd на хосте и `run.sh` внутри контейнера `dsh`.

## Что здесь

| Файл | Задача | Расписание |
|---|---|---|
| `pr-behind.{service,timer}` | `node scripts/pr-update-all.mjs --apply` | каждый час, :15 |
| `plane-am.*` | `node scripts/plane-digest.mjs` | 08:00 |
| `plane-pm.*` | `node scripts/plane-digest.mjs evening` | 20:00 |
| `audit.*` | `node scripts/control-audit-report.mjs --days 1 --tg` | 09:00 |
| `host-pulse.*` | `node scripts/host-pulse.mjs --tg` | 07:30 |
| `circle.*` | `node scripts/circle-metric.mjs --tg` | Пн 09:00 |
| `plane-reconcile.*` | `node scripts/plane-reconcile.mjs --send` | 09:10 |
| `audit-snapshot.*` | `bash scripts/audit-snapshot-run.sh` | 1-е число 10:00 |
| `log-watch.*` | `node scripts/log-watch.mjs --tg --mail` | каждый час :25 |
| `debt-sweep.*` | `node scripts/debt-sweep.mjs` | вс 20:00 |
| `portal-pulse.*` | `node scripts/context-audit.mjs && node scripts/portal-pulse.mjs` (снимок «Аудит» + пульс) | ежедневно 09:45 |
| `analytics-refresh.*` | `bash scripts/analytics-refresh-run.sh` | ежедневно 09:00 |
| `journal-polygon.*` | `bash scripts/journal-polygon-run.sh` | 01:00 и 13:00 |
| `journal-slot-check.*` | `node scripts/journal-slot-check.mjs --apply --tg` | 01:15 и 13:15 |
| `first-runs-remind.*` | `node scripts/first-runs-remind.mjs` | одноразово 16.12 09:30 CET |
| `finance-prices.*` | `node scripts/finance-prices-update.mjs --apply` | ежедневно 08:10 МСК |
| `github-cycle.*` | `bash scripts/github-cycle-run.sh` | ежедневно 09:30 |
| `cross-test.*` | `bash scripts/cross-test-run.sh` | воскресенье 10:00 |
| `dmarc.*` | `bash scripts/dmarc-run.sh` | одноразово 26.12 10:00 МСК |
| `savings-weekly.*` | `node scripts/savings-report.mjs --tg --mail` | Пн 09:15 |
| `run.sh` | общий запуск: flock от наложения, лог `/var/log/reglament-<id>.log`, при коде ≠ 0 — строка в `inbox/duty/ledger.md` (повтор с тем же кодом не плодит дубли, пока открытый долг этой задачи не закрыт) |

`run.sh` дублирует логи в `inbox/reglament/logs/<id>.log` (их читает сторож) и пишет журнал запусков в `inbox/reglament/runs.jsonl` (для отчёта «Сэкономлено») и вызывает `docker exec -w /workspace dsh sh -c '<команда>'`: секреты
(Telegram, GitHub) и доступ к DSH API живут в контейнере, на хост их не копируем —
тот же довод, что у `infra/registry/registry-run.sh`. Пути в ExecStart — хостовые
(`/srv/stratum/volume` = том `/workspace`).

## Установка (на хосте, от root)

```sh
cp /srv/stratum/volume/infra/reglament/*.service /srv/stratum/volume/infra/reglament/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pr-behind.timer plane-am.timer plane-pm.timer audit.timer host-pulse.timer circle.timer savings-weekly.timer plane-reconcile.timer finance-prices.timer audit-snapshot.timer log-watch.timer debt-sweep.timer portal-pulse.timer analytics-refresh.timer journal-polygon.timer journal-slot-check.timer first-runs-remind.timer github-cycle.timer cross-test.timer dmarc.timer
systemctl list-timers 'pr-behind.timer' 'plane-*' 'audit.timer' 'host-pulse.timer' 'circle.timer' 'savings-weekly.timer' 'plane-reconcile.timer' 'finance-prices.timer' 'audit-snapshot.timer' 'log-watch.timer' 'debt-sweep.timer' 'portal-pulse.timer'
```

Проверка одного прогона без ожидания: `systemctl start pr-behind.service; tail -20 /var/log/reglament-pr-behind.log`.

Для `journal-slot-check` есть отдельный скрипт с бэкапом, smoke и откатом:
`bash scripts/install-journal-slot-timer.sh` (проверка), `--apply` (установить и включить), `--rollback <stamp>`. Он же кладёт live-скрипт в `/srv/stratum/volume/scripts/journal-slot-check.mjs`, а таймер читает `editorial-log` из `origin/main` (живой `/workspace` может отставать).

## После проверки — снять расписания DSH

В DSH (`schedule_list`) удалить задачи с теми же темами: «Догон behind PR с
авто-мержем», «Утренний дайджест Plane», «Вечерний дайджест Plane», «Ежедневная
сводка аудита DSH», «Ночной пульс хоста», «Недельный отчёт «Круг»». Пока оба
механизма включены — двойная отправка в Telegram.

## Откат

```sh
systemctl disable --now pr-behind.timer plane-am.timer plane-pm.timer audit.timer host-pulse.timer circle.timer savings-weekly.timer plane-reconcile.timer finance-prices.timer audit-snapshot.timer log-watch.timer debt-sweep.timer portal-pulse.timer analytics-refresh.timer journal-polygon.timer journal-slot-check.timer
rm /etc/systemd/system/{pr-behind,plane-am,plane-pm,audit,host-pulse,circle,savings-weekly,plane-reconcile,finance-prices,audit-snapshot,log-watch,debt-sweep,portal-pulse,analytics-refresh,journal-polygon,journal-slot-check}.{service,timer}
systemctl daemon-reload
```

и вернуть те же расписания в DSH (`schedule_create`). Запись в
`docs/tasks/registry.json` — `kind: "host"`, `unit` заменяет `sessionTitle`.

## Что дальше (другие волны)

`plane-reconcile`, `portal pulse`, `audit-snapshot`, `analytics refresh`,
`debt-sweep`, `journal polygon` — скрипты с git/PR; отдельными PR. Задачи,
где нужно суждение (журнал, GitHub-цикл, Спираль, кросс-тест, DMARC), остаются
сессиями.
