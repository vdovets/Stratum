# Глубокое онлайн-исследование: оптимизации сервера stratum (2026-12-17)

Повод: аудит 16.12.2026 (`2026-12-16-server-audit.md`) и просьба найти практики/твики, дающие +10–15% к скорости/устойчивости, с фокусом на сеть. Второе мнение Perplexity через мост сейчас недоступно (MCP ноутбука не отвечает); вопрос подготовлен в `inbox/second-opinion-fcd6a5.md`. Ниже — только исследование и рекомендации; новых изменений в прод в этот заход не вносилось (кроме уже применённых 16.12: SSE-таймаут NPM, heartbeat 10 с, heap DSH 4 ГБ/6 ГиБ — см. отчёт и `docs/history/2026-12-16-connection-fixes.md`).

## 0. Уточнения фактов, собранных 17.12 04:05 UTC
- DSH: Node **v24.22.3** (не 22); heap после фикса 4096 МБ, лимит контейнера 6 ГиБ; за 6 часов после фикса — RestartCount 0, FATAL нет, RSS 1.90 ГБ, loadavg 0.20–0.54.
- NPM: `nginx version: openresty/1.31.8.1`, Node в контейнере v26.13.1. В `/etc/nginx/nginx.conf` нет `worker_connections`/`worker_rlimit_nofile`/`multi_accept` → действуют дефолты: **worker_connections 512 на worker**, `worker_processes auto` = 6 воркеров; `/data/nginx/custom/events.conf` пуст (NPM включает его в блок `events`).
- `/proc/sys` внутри контейнера не читается (маска), поэтому значения хостовых sysctl надо снимать на хосте; из контейнера видно `ulimit -n = 524288`, RAM 11 683 212 kB, available ~6.34 ГБ, swap 8 ГБ (свободно 4.34 ГБ → занято ~3.8 ГБ).
- Целевые показатели: сейчас соединений десятки, так что 512 соединений/worker не является узким местом прямо сейчас, но запас на всплески reconnect-шторма и HTTP/2-мультиплексирование поднять дёшево и безопасно.

## 1. Сеть / nginx / прокси (главный запрос)

### Nginx Proxy Manager
| Что | Сейчас / рекомендация | Зачем / ожидаемый эффект | Риск |
|---|---|---|---|
| `worker_connections` | дефолт **512** на worker → предлагаю **4096** в `/data/nginx/custom/events.conf` внутри `npm`: `worker_connections 4096; multi_accept on;` | до ~24k соединений (6 воркеров), запас на шторм WS-переподключений и HTTP/2 | почти нулевой; проверить `nginx -t` и reload |
| `worker_rlimit_nofile` | не задан; предлагаю **16384** при `worker_connections 4096` (помнить: одна проксируемая клиентская сессия занимает 2 fd) | часть соединений упирается в лимит fd | нужен доступ к root_top конфигу NPM; проверить `ulimit -n` в контейнере |
| `multi_accept` | предложено `on` (в events.conf) | быстрее принимает пачку входящих SYN после пауз | нет |
| `keepalive_timeout` | сейчас 90 s (уже ок); можно 65 s | быстрее освобождает простаивающие keepalive | нет |
| `keepalive_requests` | дефолт 1000; можно 10000 в location/host advanced или http custom | меньше пересозданий соединений под HTTP/2-нагрузкой | нет |
| SSE `/plugins/events` | сделано: таймауты 3600 s + `proxy_buffering off` + `proxy_http_version 1.1` | потоки не рвутся каждые 60–90 с (проверено: 0 таймаутов после 20:17 UTC) | откат через `/data/npm-agents-sse-fix.backup.json` |
| WS `/api/remote.mux` | HTTP/1.1 + Upgrade/Connection уже включены; heartbeat 10 с в DSH | разрывы теперь не серверные; при проблемах клиента смотреть код закрытия 1006 | нет |
| HTTP/2 | включён (443) | мультиплексирование HTTP API; WS остаётся HTTP/1.1 | HTTP/2 + SSE совместимы, подтверждено работой SSE 75+ с |
| `upstream keepalive` | NPM не даёт просто задать named upstream (proxy_pass через переменные `$forward_scheme://$server:$port`); можно только кастомным конфигом | экономия на handshake backend; текущий профиль мелкий, не критично | выше сложность/откат; не в первую волну |
| gzip | уже on; `client_max_body_size 2000m` большой, но нужен загрузкам DSH | — | не менять |

### Хост: sysctl (применять только скриптом с бэкапом `sysctl -a` и проверкой)
| Параметр | Значение | Обоснование | Осторожно |
|---|---|---|---|
| `net.core.somaxconn` | 4096 (можно 8192) | очередь LISTEN; дефолт мал при всплесках переподключений | согласовать с `worker_connections` |
| `net.core.netdev_max_backlog` | 8192 | пакетная очередь приёма NIC при пиках | мало эффекта на VPS с виртуальным NIC, но безопасно |
| `net.ipv4.tcp_max_syn_backlog` | 4096 | полуоткрытые соединения (SYN) при лавине reconnect | согласовать с `somaxconn`; каждый SYN_RECV ~304 байта |
| `net.ipv4.tcp_fastopen` | 3 (клиент+сервер) | ускоряет повторные соединения (в т.ч. боты/агенты) | помогает только если обе стороны поддерживают; проверить, что клиент/прокси не ломаются |
| `net.ipv4.ip_local_port_range` | `10240 65000` | запас эфемерных портов для исходящих (Telegram-бот, агенты, MCP) | по умолчанию 32768–60999 (28k) — обычно хватает, менять только по факту `TIME_WAIT`/ошибок портов |
| `net.ipv4.tcp_tw_reuse` | 1 (или оставить дефолт 2) | переиспользование TIME_WAIT для исходящих | в новых ядрах дефолт 2 (только loopback); без наблюдённых проблем не трогать; `tcp_tw_recycle` удалён из ядра — не использовать |
| `net.netfilter.nf_conntrack_max` | ≥262144 (проверить `nf_conntrack_count` и `dmesg` на table full) | Docker NAT + много контейнеров/соединений | сначала посмотреть текущее значение; сильно завышать память коннтрака не бесплатно |
| `fs.file-max` | 1048576 | файловые дескрипторы хоста | проверить `ulimit -n` контейнеров (у dsh уже 524288) |
| `net.core.default_qdisc` + `net.ipv4.tcp_congestion_control` | `fq` + `bbr` (если `bbr` есть в `/proc/sys/net/ipv4/tcp_available_congestion_control`) | BBR заметно лучше CUBIC на потерях/дальних каналах (VPN, мобильные клиенты, VPN out) | проверить на хосте доступность; BBR хорошо документирован Google/Cloudflare; на локальном стенде мерить latency/retransmits |
| `net.ipv4.tcp_mtu_probing` | 1 | помогает при MTU-дырах на пути VPN/провайдера | может чуть увеличить задержку при black-hole; включать после наблюдения проблем |
| `net.ipv4.tcp_notsent_lowat` | 16384 (опционально) | меньше bufferbloat для HTTP/2/WS (данные не копятся в буфере сокета) | не трогать, пока нет жалоб на latency больших ответов |
| `vm.swappiness` | 10–20 (сейчас дефолт 60, swap занят ~3.8 ГБ) | активные приложения не должны свопиться, когда есть кэш | после введения memory limits; `vm.swappiness` не освобождает уже занятый swap; следить за `MemAvailable` |
| `vm.dirty_ratio` / `vm.dirty_background_ratio` | 20 / 5 (сейчас дефолты 20/10, проверить) | предсказуемая запись на диск, меньше пиков I/O | на SSD обычно умолчания ок; менять только по `iostat` |

Важно: `/proc/sys` из контейнеров недоступен, поэтому предложенный чек-ап нужно запускать на хосте (скрипт/SSH-хост-агент); параметры — откатываемый `/etc/sysctl.d/99-stratum.conf` + `sysctl --system`, с предварительным сохранением `sysctl -a`.

## 2. Docker / контейнеры (42 на 12 ГБ)
- Сейчас memory limit только у Ollama (3 ГБ), CPU limit только у Ollama; 41/44 без лимитов. Swap занят ~3.8 ГБ — хост уже разменян. На 12 ГБ без лимитов один контейнер (как DSH с OOM-циклом) может утянуть всё.
- Стартовая таблица limits (подгонять по замерам; не применять всё разом):
  - критично: `dsh` — 6g (уже), `tgbridge` — 1g, `tgbridge-test` — 512m, `npm` — 1g, `ollama` — 3g (уже), `plane-api-1` — 768m, `plane-worker-1` — 768m.
  - plane остальные: `plane-web/admin/space/live/proxy` — 256–384m каждый, `plane-hook` — 128m, `plane-plane-db-1` — 1g, `plane-plane-mq-1` — 512m, `plane-plane-minio-1` — 512m, `valkey` — 256–384m.
  - базы/фон: `btc-db` — 1g, `btc-collector` — 512m, `btc-dashboard` — 256m, `timescale` — 1g.
  - прочее: `portainer` 512m, `kuma` 512m, `dozzle` 256m, `code` 512m, `search` 512m, `stt` 2g (если включён), `search-mcp/stratum-mcp/laptop-proxy/ingress/portal/school/spiral-gateway` — 256m, `autoheal` 128m, `beszel`/`beszel-agent` 256m, `x-ui` 256m.
  - `pids_limit: 256–512` для Node-сервисов; `memswap_limit`: для latency-критичных = равный memory (без swap), для остальных можно 1.5–2×; `oom_score_adj` критичным отрицательный, некритичным положительный.
- Включить healthcheck-и (сейчас 13/44) для Node/API-сервисов и Kuma-мониторы с `retries=3, interval=60s, timeout=5s` — падения при рестартах перестанут шуметь и будут ловиться по-настоящему.
- `docker system df -v` и prune образов/контейнеров раз в неделю (45 образов, 2 stopped); не удалять volumes без проверки.
- Logging: json-file 10m×3 уже у всех — оставить; в `daemon.json` можно задать эти опции по умолчанию на будущее (проверить наличие файла на хосте).
- Docker networking: `default-address-pools`/`com.docker.network.bridge.enable_ip_masquerade` не трогать без нужды; `userland-proxy=false` — небольшой плюс, но не без проверки QUIC/публикаций портов.

## 3. Node/DSH (heap OOM и воркеры)
- Уже сделано: `NODE_OPTIONS=--max-old-space-size=4096`, `mem_limit 6g`; за 6 ч после фикса — 0 падений, RSS 1.9 ГБ.
- Правило: heap ≈ 60–75% memory limit, остальное — native-память, стеки потоков, буферы и worker-потоки. При RSS >3 ГБ за короткое время — поднимать до 6144 или искать утечку; не ставить heap равным лимиту контейнера.
- Stack trace падения: `v8::ValueDeserializer::ReadValue` / `worker::Message::Deserialize` — копать большие `postMessage` между main и worker (structured clone), ArrayBuffer/transferList, `resourceLimits` у Worker, `process.memoryUsage().external`/`arrayBuffers` (в heap snapshot внешняя память видна плохо). В DSH 0.2.2 — кандидаты: проекции сессий, фоновые воркеры zstd/сжатия, massive session stream. Гипотезы проверять: `--heapsnapshot-near-heap-limit=1` (осторожно: файл на ~2–4 ГБ, нужен диск) или снятие `v8.writeHeapSnapshot()` по сигналу; уменьшить число открытых вкладок и размер крупных сессий (в одной было 71M токенов).
- Node сам определяет дефолт heap от доступной памяти; в контейнере без явного лимита это нестабильно — держать явные и heap, и container limit.
- Прочее: Node 22/24 в остальных контейнерах; следить за `NODE_OPTIONS` только у dsh; не включать тяжёлые GC-флаги без замеров.

## 4. Базы, очереди, Ollama
- **Postgres (Plane, `postgres:15.7`)**: сейчас дефолты; для 12 ГБ общего хоста старт: `shared_buffers=512MB`, `effective_cache_size=3GB`, `work_mem=16MB`, `maintenance_work_mem=256MB`, `random_page_cost=1.1`, `wal_compression=on`, `checkpoint_timeout=15min`, `max_wal_size=1GB`; `work_mem` — на операцию сортировки/хеша, не на соединение; увеличение только после `pg_stat_statements`/логов медленных запросов.
- **TimescaleDB (`btc-db`)**: аналогично `shared_buffers=256–512MB`, `effective_cache_size=1–2GB`; CPU ~10% на checkpoint — это может быть норма (проверить `pg_stat_activity`/checkpoint-лог, не трогать без нужды).
- **Valkey**: `maxmemory` по умолчанию нет; для кэша задать `maxmemory 256–384MB` + `maxmemory-policy allkeys-lru` (для очередей/данных без потери — осторожно: политика noeviction); мониторить `INFO memory` → `used_memory`.
- **RabbitMQ**: `vm_memory_high_watermark` по умолчанию relative 0.4 от RAM; в контейнере с лимитом задать `absolute` (например, 384–512MB) или `relative 0.6` осознанно; `disk_free_limit` проверить; при памяти ниже лимита — resource alarm, что лучше явного OOM.
- **MinIO**: малый объём — зафиксировать `mem_limit 512m`; проверить `MINIO_API_REQUESTS_MAX` не нужен.
- **Ollama**: `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_KEEP_ALIVE=5m` (или 0, если модель не нужна постоянно), `OLLAMA_FLASH_ATTENTION=1`, при поддержке `OLLAMA_KV_CACHE_TYPE=q8_0` — снижает KV-cache; память уже лимитирована 3 ГБ. Каждый параллельный слот умножает KV-кэш.
- **SearXNG/STT/Code**: ограничить memory, следить за использованием; если STT/Code редко используются — выключать/стартовать по требованию (экономия RAM/CPU).

## 5. Бот, мониторинг, логи, диск, бэкапы
- **tgbridge**: 133× 429 Telegram → уважать `retry_after` (экспоненциальный backoff, лимит одновременных отправок); 396 `fetch failed` — ретраи только после восстановления DSH; уменьшить reconcile-частоту. Иначе лишние запросы и задержки.
- **Kuma**: DSH-монитор — интервал 60 с, retries 3, timeout 5 с; добавить монитор на RSS/heap DSH (>80% heap = warning) и OOM-события; `autoheal` уже лечит unhealthy.
- **Логи**: у `stub` и `spiral-site` много сканеров; в nginx отключить access-log для 404-сканеров (map по $request_uri или sample) или rate limit; `dsh` max-size 50m (много better-edit vacuum-строк); `journald` ограничить (`SystemMaxUse=500M`).
- **Диск**: `docker system df`, `du -sh /var/lib/docker/*`, `df -h`; еженедельный prune образов (45 → меньше), чистка старых `profile-backups`/`backups` по retention; проверять inode (`df -i`).
- **Бэкапы**: проверить свежесть/целостность; регламент «бэкап → проверка → откат» уже есть.
- **TLS/сертификаты**: NPM certbot, проверить автопродление (монитор Kuma).

## 6. Что ещё включить в повторяемый чек-ап (0 токенов, скриптом)
Предлагается один скрипт-снимок (например `scripts/server-audit-snapshot.mjs` по Portainer API + host-скрипт), который раз в час/сутки пишет JSON/CSV и короткий отчёт:
1. Host: `sysctl -a` (или ключевые ключи), `ss -s`, `ss -tan state time-wait | wc -l`, `ss -tan state syn-recv | wc -l`, `conntrack -S`, `/proc/net/dev` ошибки, `vmstat 1 5`, `iostat -xz 1 3`, `free -m`, `df -h`, `df -i`, `nproc`, `/proc/loadavg`, `/proc/pressure/{cpu,mem,io}`, `journalctl --disk-usage`, `systemctl --failed`.
2. Docker: `docker info`/`system df`, контейнеры без лимитов, restart count >0 за сутки, OOMKilled, unhealthy, stats топ-10 по памяти/CPU, события `die/oom/kill/health_status`.
3. Приложения: DSH `FATAL ERROR`/RSS/heap, NPM `upstream timed out` и WS-ошибки по часам, tgbridge 429/fetch failed, Kuma pending, размеры логов/сессий.
4. Пороговые алерты: MemAvailable <1.5 ГБ, swap used >50%, load1 >6, DSH RSS >3 ГБ или >80% heap, OOM/рестарт любого контейнера, NPM 5xx > N/мин, tgbridge 429 >10/мин, диск >80%, TLS <14 дней, бэкап старше 26 ч.
5. Скрипт запускать systemd-таймером (0 токенов), отчёт — в `var/state/audit/` и на портал/в Telegram только алерты при пороге.

## 7. План внедрения (по шагам, с замером до/после)
1. **Уже сделано и проверено**: heap DSH (4096/6g), SSE NPM, heartbeat 10 с. Зафиксировать baseline метрик (RSS, load, WS-reset, SSE-timeout) — есть в отчёте §8.
2. **Волна 1 (безопасно, низкий риск)**: NPM `events.conf` (`worker_connections 4096; multi_accept on;`) + `worker_rlimit_nofile 16384`; `keepalive_requests 10000`; memory limits для топ-контейнеров (tgbridge 1g, npm 1g, plane-api/worker 768m, kuma 512m, portainer 512m, dozzle 256m, code 512m, search 512m, x-ui 256m); `pids_limit 512` для Node; Valkey maxmemory + policy; Ollama env; проверка через `nginx -t`, `docker inspect`, 24-часовое наблюдение.
3. **Волна 2 (хост, отдельный скрипт + бэкап)**: sysctl (`somaxconn`, `netdev_max_backlog`, `tcp_max_syn_backlog`, `tcp_fastopen=3`, `ip_local_port_range`, `conntrack_max` по факту, `fs.file-max`, `bbr+fq` если доступен, `vm.swappiness=10–20`, `dirty_*` по iostat); `sysctl --system`; замер latency/retransmits/дропов до/после.
4. **Волна 3 (БД/очереди)**: Postgres/Plane, TimescaleDB, RabbitMQ absolute watermark; делать в окно обслуживания с бэкапом и планом отката; проверить `pg_stat_statements`.
5. **Волна 4 (операционка)**: tgbridge backoff 429, Kuma retries/алерты, лог-гигиена сканеров, prune образов, лимиты журнала, скрипт-чек-ап по таймеру; профилирование DSH heap snapshot при повторе OOM.
6. **Критерии успеха**: за 7 суток — 0 OOM/рестартов (кроме плановых), 0 SSE-таймаутов, медиана/95p HTTP latency без роста, MemAvailable ≥1.5 ГБ в пике, swap не растёт, load1 < 4–6, размер RSS DSH < 3 ГБ. Ожидаемый эффект от волны 1–2 — в основном устойчивость и отсутствие деградации под пиками; «+10–15%» по скорости измеримо только на конкретных метриках (latency API, WS reconnect time, throughput), поэтому каждую волну мерить до/после и откатывать при регрессе.

## 8. Источники (открытый веб, проверено 17.12.2026)
- Nginx `proxy_read_timeout` default 60s, таймаут между двумя чтениями: https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout
- Nginx `worker_connections` default 512, учитываются все соединения (включая проксируемые), лимит fd через `worker_rlimit_nofile`: https://nginx.org/en/docs/ngx_core_module.html#worker_connections
- Nginx WebSocket/SSE-практики (HTTP/1.1 + Upgrade, буферизация off, heartbeat): https://bbs.huaweicloud.com/blogs/525439 , https://bbs.huaweicloud.com/blogs/505092 , https://bbs.huaweicloud.com/blogs/534961
- Linux IP sysctl (somaxconn, tcp_max_syn_backlog, tcp_fastopen, tcp_tw_reuse, keepalive): https://docs.kernel.org/networking/ip-sysctl.html ; sysctl net default_qdisc: https://www.kernel.org/doc/html/latest/admin-guide/sysctl/net.html
- BBR: https://cloud.google.com/blog/products/networking/tcp-bbr-congestion-control-comes-to-gcp-your-internet-just-got-faster и https://docs.kernel.org/networking/ip-sysctl.html ; пример настройки fq+bbr: https://github.com/OneUptime/blog/commit/e8ed62143b2ce2de73074d951dc3bf05126f244f
- Docker resource constraints (memory/CPU limits, OOME): https://docs.docker.com/engine/containers/resource_constraints/
- Docker Engine API (logging json-file max-size/max-file): https://docs.docker.com/reference/api/engine/version/v1.57/operations/ServiceCreate/
- Node.js CLI `--max-old-space-size`, heap snapshot near limit: https://nodejs.org/api/cli.html#--max-old-space-sizen , https://nodejs.org/api/v8.html#v8setheapsnapshotnearheaplimitlimit
- Node worker_threads/ArrayBuffer память: https://cloud.tencent.com/developer/article/2785979 , https://cloud.tencent.cn/developer/article/2785292
- PostgreSQL настройка ресурсов (shared_buffers 25%, work_mem, effective_cache_size): https://www.postgresql.org/docs/current/runtime-config-resource.html , https://www.postgresql.org/message-id/flat/CAJuN1jhVJF9GHne3kRrx%2BeWarok1tMB-QggwyWmvqav_TiSf2g%40mail.gmail.com
- Valkey key eviction/maxmemory: https://valkey.io/topics/lru-cache/
- RabbitMQ memory threshold/watermark: https://www.rabbitmq.com/docs/4.3/memory , https://www.rabbitmq.com/docs/3.13/configure
- Ollama переменные (NUM_PARALLEL, MAX_LOADED_MODELS, KEEP_ALIVE, FLASH_ATTENTION, KV cache): https://wiki.archlinux.org/title/Ollama

Второе мнение: после поднятия туннеля 17.12 ~04:34 UTC получено через Perplexity MCP (`sensor_ask`, 5218 символов); полный текст — `inbox/second-opinion-answer-2026-12-17.md`.

## 9. Второе мнение Perplexity — сверка с нашим планом
**Совпадает:** приоритет — память и лимиты (41/44 без лимитов), а не сеть; heap Node ниже лимита контейнера (~70–80%), диагностика `process.memoryUsage()` по `heapUsed`/`external`/`arrayBuffers`, `resourceLimits` воркеров, `--heapsnapshot-near-heap-limit=2` для поиска утечки; лимиты Postgres/Timescale/RabbitMQ/Valkey/MinIO; sysctl `somaxconn 4096`, `tcp_max_syn_backlog 4096`, `tcp_fastopen 3`, `tcp_tw_reuse 1`, `ip_local_port_range 10240 65000`, `conntrack_max 262144`, `fq+bbr`; Nginx `worker_processes auto`, `worker_rlimit_nofile 65535`, `worker_connections` 4096–8192, `proxy_buffering off`, `proxy_read_timeout 3600s`, `tcp_nodelay on`, `keepalive_timeout 65`; Telegram 429 — очередь ~1 msg/s на чат + соблюдать `retry_after`; чек-ап (docker stats, free, vmstat, ss -s, conntrack -S, OOMKilled, dmesg oom, p95 SSE).
**Расхождения/уточнения:**
- По DSH они предлагают `mem_limit 4g` + `--max-old-space-size=3072`; у нас уже 6g/4096 и 6 ч стабильности при RSS 1.9 ГБ. Оставляем 6g/4096, вернуться к 4g/3072 только после недели наблюдения/профилирования (ужимать без данных не нужно).
- `multi_accept` в §1: второе мнение — оставить `off` (на 6 vCPU выигрыша нет). Рекомендация: не включать `multi_accept on`, только `worker_connections`/`worker_rlimit_nofile`.
- Лимиты БД они дают консервативнее (Plane Postgres `shared_buffers=256MB`, `effective_cache_size=1GB`, `work_mem=8MB`, `max_connections=50`; Timescale `shared_buffers=512MB`, `work_mem=16MB`; Valkey `maxmemory 200mb` allkeys-lru; RabbitMQ watermark absolute 600MB; Ollama keep_alive 2m, parallel 1, max_loaded 1). Для общего 12-ГБ хоста это разумнее наших верхних значений — при внедрении брать их, а наши числа считать максимумом.
- `vm.swappiness=10` — да; `swapoff -a && swapon -a` для сброса 3.8 ГБ — только после лимитов/в тихое окно и с запасом RAM (риск OOM); `vm.overcommit_memory=1` (Valkey) и отключение THP (`echo never > .../transparent_hugepage/enabled`) — добавить в волну 2 с проверкой; `vm.overcommit_memory=2` не ставить.
- `Connection ""` для SSE/WS и `X-Accel-Buffering: no` — проверить нашим стендом; в NPM уже есть `proxy_http_version 1.1` + Upgrade/Connection для WS, буферизация off для SSE сделана.
- `add upstream keepalive 32; keepalive_timeout 60s` — в NPM требует кастомного upstream-конфига; не в первую волну.

Итог сверки: наш план подтверждён; приоритет №1 — лимиты памяти/swap, №2 — sysctl, №3 — Nginx worker_connections/nofile, №4 — тюнинг БД, №5 — профилирование утечки DSH. Ожидаемый эффект +10–15% — в основном за счёт устранения свопа и снижения OOM-рисков, а не сетевых процентов.
