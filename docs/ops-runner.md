# ops-runner: чтение состояния хоста

Обновлено: 2026-12-03.

## Зачем

Агенту и боту нужны реальные данные о сервере (жив ли таймер бэкапов, что с контейнерами),
но давать им Docker-сокет или SSH-доступ к хосту — опасно: это фактически root.

Решение: маленький локальный сервис с **белым списком действий**. Клиент не передаёт
команду — он называет действие, сервер сам решает, что выполнить.

## Как устроено

```
tgbridge ──HTTP+Bearer──► ops-runner (systemd на хосте)
                            ├─ backup_status  → restic snapshots, systemd, du, df
                            └─ docker_ps      → docker ps (только чтение)
```

- Слушает `172.20.0.1:8099` — адрес docker-моста, снаружи недоступен.
- Токен: `/opt/ops-runner/token` (600). В контейнере — `/run/secrets/bridge.env` (`OPS_TOKEN`).
- Файрвол: разрешён только `172.20.0.0/16 → 172.20.0.1:8099`.
- Все команды — read-only. Ни `rm`, ни `docker run`, ни `systemctl restart`.

## Это осознанное исключение

Правило проекта — «всё видно в Portainer». Здесь сервис живёт на хосте, потому что
ему нужен доступ к `restic` и `systemd`, а проброс Docker-сокета в контейнер мы
сознательно не делаем. Компромисс: код и конфиг в репозитории и на сервере,
поведение ограничено белым списком, всё остальное — в Portainer.

## Файлы

| Что | Где |
|---|---|
| код | `/opt/ops-runner/runner.py` |
| токен | `/opt/ops-runner/token` (600) |
| юнит | `/etc/systemd/system/ops-runner.service` |

## Как добавить действие

1. Написать функцию без пользовательского ввода.
2. Добавить в `ACTIONS = {...}`.
3. `systemctl restart ops-runner`.
4. Вызвать в мосте: `opsRun('<имя>')`.

## Проверка

```sh
systemctl status ops-runner --no-pager
curl -s http://172.20.0.1:8099/health
TOKEN=$(cat /opt/ops-runner/token)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  http://172.20.0.1:8099/run/backup_status
```
