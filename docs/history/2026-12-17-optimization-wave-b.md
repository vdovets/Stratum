# Волна B — runtime-лимиты памяти и swap контейнеров (2026-12-17)

Скрипт: `scripts/tune-wave-b.mjs` (`--apply` / `--rollback` / `--status`).
Применено: 2026-12-17 05:34 UTC (08:34 MSK), через `docker update` (без перезапуска контейнеров).
Финальный отчёт: `.tmp/optimization/wave-b-wave-b-20261217T053438Z.json`.
Точка отката: `sudo sh /root/stratum-opt-backup/wave-b-20261217T053219Z/rollback.sh` (исходные лимиты 0/0) или `node scripts/tune-wave-b.mjs --rollback` (последний бэкап).

## Почему

- 40 из 42 running-контейнеров были без лимитов; swap хоста занят ~3.9 ГБ.
- По cgroup v2 на 05:31 UTC больше всего в swap ушло: stt — 670 МБ (resident 24 МБ), plane-worker — 477 МБ, tgbridge — 439 МБ, code — 370 МБ, counter — 347 МБ, plane-live — 142 МБ, plane-beat-worker — 126 МБ, search — 120 МБ, btc-db — 117 МБ, plane-mq — 92 МБ, npm — 43 МБ и др.
- DSH (6g/12g) и Ollama (3g/3g) уже имели лимиты и не трогались.

## Лимиты (memory / memory+swap; 40 контейнеров)

| Контейнер | memory | memory+swap | Контейнер | memory | memory+swap |
|---|---|---|---|---|---|
| tgbridge | 1536m | 2304m | stt | 1536m | 2560m |
| plane-worker-1 | 768m | 1536m | code | 768m | 1280m |
| counter | 512m | 1024m | plane-live-1 | 384m | 640m |
| plane-beat-worker-1 | 384m | 640m | search | 256m | 512m |
| btc-db | 768m | 1280m | plane-plane-mq-1 | 512m | 768m |
| npm | 1g | 1280m | plane-space-1 | 384m | 640m |
| kuma | 512m | 768m | plane-plane-db-1 | 768m | 1280m |
| plane-plane-minio-1 | 512m | 768m | stratum-mcp | 256m | 384m |
| spiral-gateway | 256m | 384m | tgbridge-test | 384m | 640m |
| btc-dashboard | 256m | 512m | btc-collector | 256m | 512m |
| plane-api-1 | 768m | 1024m | plane-hook | 256m | 384m |
| dsh-laptop-proxy-1 | 256m | 384m | search-mcp | 256m | 384m |
| beszel | 256m | 384m | dozzle | 256m | 384m |
| ingress | 256m | 384m | stub | 128m | 192m |
| portainer | 512m | 768m | plane-web-1 | 384m | 512m |
| plane-proxy-1 | 256m | 384m | plane-admin-1 | 384m | 512m |
| plane-plane-redis-1 | 256m | 384m | x-ui | 384m | 512m |
| spiral-site | 128m | 192m | beszel-agent | 128m | 256m |
| memory-index | 1g | 1536m | autoheal | 128m | 192m |
| school | 128m | 192m | portal | 128m | 192m |

`memory+swap` — это общий лимит RAM+swap (своп-допуск = разница). Предохранитель скрипта проверил перед применением, что текущее потребление каждой цели ниже 85% RAM-лимита и 90% суммарного лимита — все 40 прошли.

## Замеры до/после

| Метрика | До | После |
|---|---|---|
| MemAvailable | 4962 MiB | 4870 MiB |
| MemUsed | 6444 MiB | 6536 MiB |
| SwapUsed | 3892 MiB | 3891 MiB |
| Loadavg | 2.54 1.08 0.73 | 2.81 1.31 0.82 |
| Running / restarting / unhealthy | 42 / 0 / 0 | 42 / 0 / 0 |
| HTTP через NPM | 401, 33 мс | 401, 15 мс |
| SSE `/plugins/events` | 38 406 байт / 5 с | 38 406 байт / 5 с |

Вывод: лимиты применены без перезапусков и без деградации; они останавливают дальнейший рост swap/RAM одним сервисом, но **не освобождают уже занятые 3.9 ГБ swap** — для этого нужен отдельный безопасный шаг `swapoff/swapon` в тихое окно (и/или перезапуск контейнеров).

## Откат и проверки

- `node scripts/tune-wave-b.mjs --rollback` проверен: возвращает лимиты, снимая их. Нюанс Docker: обновление контейнера с `Memory=0` в API не сбрасывает уже установленный cgroup-лимит; поэтому откат исходных «без лимита» ставит практическое безлимитие **64g RAM / 128g memory+swap** (`docker update --memory 64g --memory-swap 128g`). После теста лимиты применены заново; все 40 целей проверены `docker inspect` (40/40 OK).
- В скрипте есть авто-откат при ошибке (trap EXIT → rollback.sh) и проверки: лимиты в `HostConfig`, все цели Running, restarting=0, HTTP через NPM, SSE.
- Тестовый контейнер `stub` (на котором проверялась семантика `docker update`) был полностью пересоздан из Portainer-стека и вновь без лимитов до начала волны B.

## ВАЖНО: персистентность (долг)

Лимиты применены **только в runtime** через `docker update` (Portainer/compose не менялись). При пересоздании контейнера (обновление стека, `docker compose up -d` с изменённым compose, перезагрузка с пересозданием) лимиты исчезнут. Чтобы закрепить:
1. Внести `mem_limit`/`memswap_limit` в `infra/<стек>/docker-compose.yml` и в стеки Portainer (потребуется пересоздание контейнеров; делать волнами, DSH/NPM — в окно обслуживания, DSH — последним).
2. Либо добавить хост-скрипт/systemd-таймер, который после старта Docker применяет лимиты из таблицы (проверив, что контейнер существует).

## Остальные рекомендации (следующие волны)

- **C (БД/очереди):** Postgres Plane (`shared_buffers=256MB` требует рестарта; reload-safe: `work_mem=16MB`, `effective_cache_size=1GB`, `random_page_cost=1.1`, `checkpoint_timeout=15min`, `max_wal_size=1GB`, `wal_compression=on`); TimescaleDB (`work_mem=16MB`, `effective_cache_size=512MB–1GB`, то же); Valkey `maxmemory 200–256MB` + политика; RabbitMQ `vm_memory_high_watermark.absolute` 512–600MB; Ollama `OLLAMA_KEEP_ALIVE=2m` (сейчас 10m), `FLASH_ATTENTION=1`.
- **D (операционка/боты):** tgbridge backoff на 429 (сейчас 133× за день), reconcile-пауза; Kuma retries/interval; `keepalive_requests`/upstream keepalive NPM; лог-гигиена сканеров; prune образов (45 шт.); `swapoff/swapon` в тихое окно; `vm.overcommit_memory=1` (Valkey); аудит-скрипт по таймеру; профилирование worker OOM DSH (`process.memoryUsage().external/arrayBuffers`, `resourceLimits`).
- **Перенос лимитов в compose/Portainer** (см. выше) и подписи стеков (см. `docs/reports/2026-12-17-stacks-commented.md`).
