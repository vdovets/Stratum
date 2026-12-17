# ops-runner: чтение состояния хоста

Обновлено: 2026-12-17.

## Зачем

Агенту и боту нужны реальные данные о сервере (жив ли таймер бэкапов, что с контейнерами),
но давать им Docker-сокет или SSH-доступ к хосту — опасно: это фактически root.

Решение: маленький локальный сервис с **белым списком действий**. Клиент не передаёт
команду — он называет действие, сервер сам решает, что выполнить.

## Как устроено

```
tgbridge ──HTTP+Bearer──► ops-runner (systemd на хосте)
dsh     ──┘                 ├─ backup_status  → restic snapshots, systemd, du, df
                            ├─ docker_ps      → docker ps (только чтение)
                            ├─ resources      → CPU, память, диск, аптайм
                            └─ backup_log     → хвост журнала ночного бэкапа
```

- Слушает `172.20.0.1:8099` — адрес docker-моста, снаружи недоступен.
- Токены: `/opt/ops-runner/token` (600, боевой) и необязательный
  `/opt/ops-runner/test-token` (600, отдельный read-only токен для тестового моста).
  Runner читает все существующие файлы; список можно переопределить
  `OPS_RUNNER_TOKEN_FILES` (пути через `:`). У моста — `/run/secrets/bridge.env`
  (`OPS_TOKEN`), у агента — `/run/secrets/ops-token` (добавлен 2026-12-12, чтобы
  ночной отчёт видел диск и код бэкапа и разбирал сбой без человека с терминалом).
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
| код | `infra/ops-runner/runner.py` в репозитории → `/opt/ops-runner/runner.py` на хосте |
| юнит | `infra/ops-runner/ops-runner.service` → `/etc/systemd/system/ops-runner.service` |
| токены | `/opt/ops-runner/token` (600) и `/opt/ops-runner/test-token` (600, тестовый мост); агенту — `/run/secrets/ops-token` |

Исходник с 2026-12-12 живёт в репозитории: до этого служба была единственным
файлом контура вне git. Выкладка одной строкой:

```sh
sudo cp -a /opt/ops-runner/runner.py /opt/ops-runner/runner.py.bak-$(date +%Y%m%d-%H%M%S) && sudo install -m 755 /srv/stratum/volume/infra/ops-runner/runner.py /opt/ops-runner/runner.py && sudo systemctl restart ops-runner
```

## Как добавить действие

1. Написать функцию без пользовательского ввода в `infra/ops-runner/runner.py`.
2. Добавить в `ACTIONS = {...}`.
3. `python3 -m py_compile` (на хосте, python3 в контейнере нет) → выложить строкой
   из `infra/ops-runner/README.md`, перезапустить службу.
4. Вызвать из моста `opsRun('<имя>')` или из `scripts/host-pulse.mjs`.

## Проверка

```sh
systemctl status ops-runner --no-pager
curl -s http://172.20.0.1:8099/health
TOKEN=$(cat /opt/ops-runner/token)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  http://172.20.0.1:8099/run/backup_status
```
