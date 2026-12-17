# Волна A — сеть хоста и Nginx Proxy Manager (2026-12-17)

Скрипт: `scripts/tune-wave-a.mjs` (`--apply` / `--rollback` / `--status`).
Применено: 2026-12-17 04:40 UTC (07:40 MSK). Отчёт: `.tmp/optimization/wave-a-wave-a-20261217T044001Z.json` (сохранён в контейнере dsh).
Точка отката на хосте: `sudo sh /root/stratum-opt-backup/wave-a-20261217T044001Z/rollback.sh`
Откат из контейнера: `node scripts/tune-wave-a.mjs --rollback`.

## Что изменено

| Что | До | После |
|---|---|---|
| `net.core.netdev_max_backlog` | 1000 | 8192 |
| `net.ipv4.tcp_max_syn_backlog` | 1024 | 4096 |
| `net.ipv4.tcp_fastopen` | 1 | 3 |
| `net.ipv4.ip_local_port_range` | 32768 60999 | 10240 65000 |
| `net.ipv4.tcp_tw_reuse` | 2 | 1 |
| `vm.swappiness` | 60 | 10 |
| congestion control | cubic | bbr (модуль tcp_bbr загружен) |
| default qdisc | fq_codel | fq |
| THP | [madvise] | [never] (runtime + systemd `stratum-thp.service`) |
| NPM `worker_connections` | по умолчанию 512 | 4096 |
| NPM `worker_rlimit_nofile` | не задан | 65535 |

Файлы: `/etc/sysctl.d/99-stratum-tuning.conf`, `/etc/systemd/system/stratum-thp.service`,
`/opt/stacks/infra/npm/data/nginx/custom/events.conf`, `.../root_top.conf`.
`worker_processes auto` (6 воркеров), `multi_accept` не включали (второе мнение: выигрыша на 6 vCPU нет).

## Замеры до/после

| Метрика | До | После |
|---|---|---|
| MemAvailable | 5968 MiB | 6151 MiB |
| Swap used | 3897 MiB | 3897 MiB |
| Loadavg | 1.15 0.90 0.92 | 1.34 0.95 0.93 |
| TCP | 381 (estab 5, timewait 27) | 383 (estab 5, timewait 27) |
| Контейнеры | 42 running, 0 restarting, 0 unhealthy | то же |
| DSH `StartedAt` | 2026-12-16T22:00:37Z | не изменился |
| NPM `StartedAt` | 2026-11-27T22:16:35Z | не изменился |
| HTTP через NPM (`agents.offlinenet.io/`) | 401 (без авторизации — норма), 15 мс | 401, 18 мс |
| SSE `/plugins/events` | 38 406 байт за 5 с | 38 406 байт за 5 с |

## Проверка и откат

- `nginx -t` — OK, `nginx -s reload` — OK; `nginx -T` содержит `worker_connections 4096` и `worker_rlimit_nofile 65535`.
- Авто-откат при провале проверки встроен в скрипт (trap EXIT → `rollback.sh`) и был проверен: при ложном критерии HTTP (401 не входил в 2xx) откат сработал; после исправления критерия волна применена заново.
- Полный откат проверен: `node scripts/tune-wave-a.mjs --rollback` вернул sysctl, removed 99-stratum-tuning.conf, вернул THP=madvise и удалил NPM custom-файлы; статус после отката совпал с исходным. Затем волна A применена финально.
- Примечание: `/sys/kernel/mm/transparent_hugepage/enabled` — runtime + systemd-юнит; если ядро не поддерживает запись, юнит просто ничего не меняет (не влияет на сервисы).

## Остальные рекомендации (не входили в волну A)

- `keepalive_requests 10000` в NPM; `upstream keepalive 32` (требует кастомного upstream-конфига NPM).
- Сброс уже занятого swap (`swapoff -a && swapon -a`) — только в тихое окно с запасом RAM (сейчас занято ~3.9 ГБ, доступно ~4.9–6 ГБ; риск OOM); `vm.overcommit_memory=1` для Valkey — отдельным шагом.
- Лимиты контейнеров (волна B), тюнинг Postgres/Timescale/Valkey/RabbitMQ/Ollama (волна C), tgbridge backoff 429, Kuma retries, лог-гигиена, prune — см. `2026-12-17-optimization-wave-b.md` и research-отчёт §3–§6.
