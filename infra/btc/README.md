# Стек `btc`

BTC-дашборд + сбор данных: `https://btc.offlinenet.io`.

| Параметр | Значение |
|---|---|
| Portainer stack | `btc`, id 12, endpoint 3 |
| Контейнеры | `btc-dashboard`, `btc-db`, `btc-collector` |
| Образы | `stratum/btc-dashboard:0.2.1`, `timescale/timescaledb:2.31.2-pg17`, `stratum/btc-collector:0.1.2` |
| Сети | `proxy_net` (dashboard/collector), `btc_internal` (db/collector) |
| Данные | `/opt/stacks/btc/pgdata`, `/opt/stacks/btc/data` |
| Секреты | `/opt/stacks/btc/secrets/db_password` (999:999, 600), `collector_password` (1000:1000, 600) |
| NPM host | id 13, Access List `Stratum_admin`, certificate 13 |
| Kuma | `BTC dashboard` (15), `BTC collector` (16) |
| Бэкап | `btc-db-dump.timer`, 03:10, `/opt/stacks/btc/backup`, 7 дампов |
| Сборка collector | `sudo docker build -t stratum/btc-collector:0.1.2 /srv/stratum/volume/projects/crypto/btc-collector` |

## Данные

- 1m — 90 дней, 1h — 2 года, 1d — 10 лет;
- funding — 2 года, OI — доступно ~20 дней (лимит Binance), дальше live;
- live: WS 1m + REST-снимок funding/OI каждые 5 минут;
- схема применяется коллектором при старте (`sql/001_schema.sql`).

## Проверки

```bash
sudo docker exec btc-collector wget -qO- http://127.0.0.1:8080/readyz
sudo docker exec btc-db psql -U crypto -d crypto -c "select interval,count(*) from klines group by 1;"
sudo systemctl list-timers btc-db-dump.timer
```

## Обновление

1. Собрать образ с новым тегом.
2. Portainer → Stacks → `btc` → Update the stack (без Prune).
3. Проверить `/readyz`, Kuma, логи.

## Откат

- Дашборд: предыдущий тег `stratum/btc-dashboard`.
- Collector: предыдущий тег `stratum/btc-collector`.
- БД: не откатывать том; восстановить дамп в новую БД (см. `docs/runbook.md`).
