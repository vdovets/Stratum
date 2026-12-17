# Волна C — БД и очереди: Plane Postgres, TimescaleDB, Valkey, RabbitMQ (2026-12-17)

Скрипт: `scripts/tune-wave-c.mjs` (`--apply` / `--rollback` / `--status`).
Применено финально: 2026-12-17 05:38:55 UTC (08:38 MSK), без перезапуска контейнеров.
Отчёт: `.tmp/optimization/wave-c-wave-c-20261217T053855Z.json`.
Точка отката: `sudo bash /root/stratum-opt-backup/wave-c-20261217T053855Z/rollback.sh` или `node scripts/tune-wave-c.mjs --rollback`.
Предыдущий (проверочный) бэкап с исходными значениями: `/root/stratum-opt-backup/wave-c-20261217T053824Z/`.

## Что изменено

| Система | Параметр | До | После | Персистентность |
|---|---|---|---|---|
| Plane Postgres | `work_mem` | 4MB | 8MB | `ALTER SYSTEM` → `postgresql.auto.conf` (переживёт рестарт) |
| Plane Postgres | `effective_cache_size` | 4GB | 1GB | то же |
| Plane Postgres | `random_page_cost` | 4 | 1.1 | то же |
| Plane Postgres | `checkpoint_timeout` | 5min | 15min | то же |
| Plane Postgres | `wal_compression` | off | pglz (`on`) | то же |
| TimescaleDB (`btc-db`) | `wal_compression` | off | pglz (`on`) | то же |
| TimescaleDB (`btc-db`) | `checkpoint_timeout` | 5min | 15min | то же |
| Valkey (`plane-plane-redis-1`) | `maxmemory` | 0 (без лимита) | 200MB (209715200) | runtime (`CONFIG SET`), до рестарта контейнера |
| Valkey (`plane-plane-redis-1`) | `maxmemory-policy` | noeviction | allkeys-lru | runtime |
| RabbitMQ (`plane-plane-mq-1`) | memory watermark | 0.4 (relative) | absolute 600MiB (эффективно ~0.6291 gb) | runtime, до рестарта контейнера |

- Plane Postgres `max_connections=1000` (command line) и `shared_buffers=128MB`, Timescale `shared_buffers`/`work_mem`/`random_page_cost` уже были настроены — не трогались (изменение `shared_buffers` требует рестарта).
- TimescaleDB уже имел `work_mem≈15MB`, `random_page_cost=1.1`, `shared_buffers≈2.8GB` — добавили только `wal_compression` и `checkpoint_timeout`.
- Проверка RabbitMQ: `application:get_env(rabbit, vm_memory_high_watermark)` остаётся `{ok,0.4}` (это значение по умолчанию), фактический порог виден в `rabbitmqctl status`: `Memory high watermark setting: 0.6291 gb`; проверяется по этой строке.
- `wal_compression=on` PostgreSQL показывает как `pglz` (алгоритм по умолчанию), это норма.

## Замеры до/после

| Метрика | До | После |
|---|---|---|
| MemAvailable | 6222 MiB | 6183 MiB |
| MemUsed | 5184 MiB | 5224 MiB |
| Swap used | 3890 MiB | 3890 MiB |
| Loadavg | 1.15 1.27 0.96 | 1.21 1.28 0.97 |
| Running / restarting / unhealthy | 42 / 0 / 0 | 42 / 0 / 0 |
| DSH (agents) HTTP | 401, 15 мс | 401, 14 мс |
| Plane HTTP | 200, 16 мс | 200, 14 мс |
| SearXNG HTTP | 401, 10 мс | 401, 11 мс |
| Valkey used_memory | 1.15M | 1.15M |

Контейнеры БД/очередей **не перезапускались** (`StartedAt` совпал до/после): Plane DB 2026-12-12T23:29:28Z, Timescale 2026-11-30T20:30:09Z, Valkey/RabbitMQ 2026-12-12T23:29:28Z.

## Проверки и откат

- Все параметры проверены через `pg_settings`, `valkey-cli CONFIG GET`, `rabbitmqctl status`.
- Авто-откат сработал на первом прогоне: проверка ждала `on` вместо `pglz` и старый способ проверки RabbitMQ (`eval` показывал дефолт) — после исправления проверок волна применена заново.
- Полный откат проверен: `node scripts/tune-wave-c.mjs --rollback` вернул Plane Postgres к 4MB/4GB/4/5min/off, Timescale к off/5min, Valkey 0/noeviction, RabbitMQ 0.4 relative; после отката сервисы здоровы (HTTP 200/401). Затем волна C применена финально.
- В скрипте есть trap EXIT → `rollback.sh` при ошибке применения/проверок.

## Осталось (волна D и долги)

- **Ollama:** `OLLAMA_KEEP_ALIVE=2m` (сейчас 10m), `OLLAMA_FLASH_ATTENTION=1` — требует пересоздания контейнера (через Portainer-стек, с бэкапом); параллельность уже 1, max loaded 1.
- **tgbridge:** backoff на 429 Telegram и пауза reconcile — правка кода `infra/tgbridge`, тесты, PR/деплой (133× 429 за 16.12).
- **Kuma:** retries=3/interval=60s для DSH-монитора; пороги алертов.
- **NPM:** `keepalive_requests 10000` (в кастомный http_top.conf) — проверить `nginx -t`/reload; `upstream keepalive` — кастомный upstream.
- **Персистентность:** runtime-лимиты wave B (40 контейнеров), Valkey maxmemory/policy и RabbitMQ watermark — пока только runtime; внести в compose/Portainer (или хост-таймер), иначе потеряются при пересоздании/рестарте контейнеров.
- **swap 3.9 ГБ** всё ещё занят: `swapoff -a && swapon -a` — только в тихое окно с запасом RAM; `vm.overcommit_memory=1` — отдельным шагом.
- **Прочее:** лог-гигиена сканеров, prune образов (45 шт.), audit-скрипт по таймеру, профилирование worker OOM DSH, перенос комментариев/лимитов в `infra/*/docker-compose.yml` и Portainer, подписи стеков (`docs/reports/2026-12-17-stacks-commented.md`).
