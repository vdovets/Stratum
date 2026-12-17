# ops-runner — чтение состояния хоста по белому списку

Маленькая служба systemd на хосте `stratum`: клиент называет **действие**, а не
команду, и получает текст. Ни одного изменения хоста — только чтение.
Зачем и почему не Docker-сокет — [docs/ops-runner.md](../../docs/ops-runner.md).

## Действия

| Действие | Что возвращает |
|---|---|
| `backup_status` | снапшоты restic, следующий запуск таймера, код последнего прогона, размер репозитория, `df` по `/` |
| `docker_ps` | число контейнеров, «проблемные» (unhealthy/Restarting/Exited) |
| `resources` | нагрузка CPU, память, диск, аптайм |
| `backup_log` | хвост журнала `stratum-backup.service`/`.timer` (60 строк) с маской токенов |

`backup_log` добавлен 2026-12-12: когда ночной бэкап выходит с ошибкой, причина
видна без человека с терминалом (первый же разбор показал `HTTP 401: UNAUTHORIZED`
на выгрузке архива).

## Файлы и установка

| Что | В репозитории | На хосте |
|---|---|---|
| код | `infra/ops-runner/runner.py` | `/opt/ops-runner/runner.py` |
| юнит | `infra/ops-runner/ops-runner.service` | `/etc/systemd/system/ops-runner.service` |
| токены | — (вне git) | `/opt/ops-runner/token` (600) и `/opt/ops-runner/test-token` (600, только для тестового моста) |

Установка и перезапуск — одной строкой с хоста (с бэкапом текущего файла):

```sh
sudo cp -a /opt/ops-runner/runner.py /opt/ops-runner/runner.py.bak-$(date +%Y%m%d-%H%M%S) && sudo install -m 755 /srv/stratum/volume/infra/ops-runner/runner.py /opt/ops-runner/runner.py && sudo systemctl restart ops-runner
```

Runner читает токены из `/opt/ops-runner/token` и (если есть)
`/opt/ops-runner/test-token`; список переопределяется `OPS_RUNNER_TOKEN_FILES`
(пути через `:`). Тестовый токен создаётся отдельно и в git не попадает.

Токен агенту: `sudo install -m 600 /opt/ops-runner/token /opt/stacks/dsh/secrets/ops-token`
(в контейнере — `/run/secrets/ops-token`). Пока файла нет, `scripts/host-pulse.mjs`
строит отчёт без диска и кода бэкапа и пишет «нет данных».

## Проверка

```sh
curl -s http://172.20.0.1:8099/health
curl -s -X POST -H "Authorization: Bearer $(cat /run/secrets/ops-token)" \
  http://172.20.0.1:8099/run/resources
```

Синтаксис перед выкладкой: `python3 -m py_compile infra/ops-runner/runner.py`
(в контейнере `dsh` python3 нет — компиляцию гоняем на хосте во временном каталоге).

## Откат

Вернуть прошлый `runner.py` из истории git и перезапустить службу. Само по себе
действие `backup_log` ничего не меняет; удаление строки из `ACTIONS` достаточно.
