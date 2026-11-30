# Стек `crypto` (коллектор рыночных данных)

План и обоснование — [../../docs/crypto-collector.md](../../docs/crypto-collector.md).
Здесь — только файлы развёртывания.

## Состав

| Файл | Что |
|---|---|
| `docker-compose.yml` | стек `crypto`: `db` (TimescaleDB), `migrate`, `collector`, `grafana` |
| `config.yml` | вселенная, каналы, пороги; монтируется в коллектор read-only |
| `grafana/provisioning/` | datasource Grafana (роль `grafana`, только SELECT) |
| `host/` | `pg_dump`-скрипт и systemd-юниты (03:00, до restic) |

Код коллектора — [../../projects/crypto-collector](../../projects/crypto-collector).

## Секреты

Лежат на сервере в `/opt/stacks/crypto/secrets/`, режим 600, в git не попадают:

| Файл | Кто читает |
|---|---|
| `postgres_password` | контейнеры `db` и `migrate` (суперпользователь `crypto`) |
| `collector_password` | `migrate` (создаёт роль), `collector` (рабочая роль) |
| `grafana_password` | `migrate` (создаёт роль), `grafana` (datasource) |
| `grafana_admin_password` | `grafana` (вход в UI) |

Скрипт деплоя создаёт недостающие файлы случайными значениями и никогда их не печатает.
Ротация: заменить файл, обновить стек, затем `ALTER ROLE` выполнится миграцией.

## Деплой

```sh
scripts/deploy-crypto.sh --check   # проверить доступ, ничего не менять
scripts/deploy-crypto.sh           # собрать образ и обновить стек в Portainer
```

Скрипт: создаёт каталоги и секреты, копирует исходники на сервер, собирает
`stratum/crypto-collector:<версия>` на хосте, обновляет стек через API Portainer.

## Проверка

```sh
docker exec crypto-collector wget -qO- http://127.0.0.1:8080/readyz
docker exec crypto-db psql -U crypto -d crypto -c 'select count(*) from klines_1m'
```

## Откат

1. Вернуть предыдущий тег образа в `docker-compose.yml` и обновить стек
   (`scripts/deploy-crypto.sh <версия>`), либо
2. остановить стек в Portainer — данные остаются в `/srv/crypto/pgdata`.
   Удаление стека с томом (`down -v`) уничтожит данные: только с подтверждением владельца.

## Восстановление из дампа

```sh
docker exec -i crypto-db pg_restore -U crypto -d crypto_restore --create < dump
```

Тест восстановления — в `docs/crypto-collector.md`, раздел приёмки.
