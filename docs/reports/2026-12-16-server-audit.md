# Аудит логов и ресурсов сервера stratum — 2026-12-16

Собрано: 2026-12-16 21:45–21:55 UTC (00:45–00:55 МСК 17.12) через Portainer Docker API.
Логи: с 2026-12-15 21:00 UTC (00:00 МСК 16.12) по момент сбора; 44 контейнера (42 running, 2 stopped), 65 618 строк логов, 26,2 МБ; NPM access/error-логи отдельно.

## 1. Главное

**P0 — DSH (Node.js v24.22.3) в цикле падал по heap OOM.** С 20:21:23 по 21:32:24 UTC — **45 падений** `FATAL ERROR: Reached heap limit / JavaScript heap out of memory`; `RestartCount` контейнера `dsh` = **46** (все — этот цикл). V8 heap ограничен ~2048 МБ (лог: `Mark-Compact 2046.5 (2054.4) -> 2045.4 (2050.4) MB`); `NODE_OPTIONS` не задан; лимит памяти контейнера `Memory: 0` (без лимита). Падение происходит внутри расшифровки сообщений worker_threads (`v8::ValueDeserializer::ReadValue` → `node::worker::Message::Deserialize`) — то есть память добивают крупные сообщения воркеров на фоне больших сессий и множества вкладок (~50–80 WS-переподключений/час). После старта 21:32:25 RSS снова ~2,07 ГБ — процесс опять у предела.
**Это и есть причина текущих частых разрывов**: каждые ~90 с DSH падал, все WebSocket рвались, клиенты переподключались; NPM в эти минуты писал `connect() failed`/`502`, Kuma — `DSH Pending 502`.
**Исправление (применено 16.12 22:00 UTC)**: в live-стеке `dsh` (Portainer id 4, `/data/compose/4/docker-compose.yml`) сервису `dsh` заданы `NODE_OPTIONS: --max-old-space-size=4096` и `mem_limit: 6g` (бэкап compose — `.tmp/stack-dsh-backup/compose.yml`, новый — `.tmp/stack-dsh-backup/compose-heap.yml`), стек пересоздан через `scripts/portainer-stack.mjs deploy dsh ...`; проверка 17.12 03:55 UTC: RestartCount 0, 0 FATAL за 6 ч, RSS 1.90 ГБ. Остаётся профилировать возможную утечку (heap snapshot, меньше вкладок/архив огромных сессий, проверить воркеры).

**P1 — NPM резал SSE `/plugins/events` каждые ~60–90 с.** До правки: 166 ошибок `upstream timed out` за сутки (1 584 с 13.12). Применено (20:16 UTC, хост 6 `agents.offlinenet.io`, `advanced_config`): `proxy_read_timeout/proxy_send_timeout 3600s` + отдельный `location = /plugins/events` с `proxy_buffering off`, `proxy_cache off`, `proxy_http_version 1.1`. Бэкап: `/data/npm-agents-sse-fix.backup.json` внутри контейнера `npm`. Проверка: `curl -N` SSE через NPM держится 75 с (таймаут curl по `-m`), последний таймаут в логе — 20:17:37 UTC, новых нет. Откат: `node /tmp/npm-agents-sse-fix.cjs --rollback` внутри `npm`.

**P1 — 11 штатных рестартов DSH за день при обновлениях плагинов** (12:04–17:17 UTC, `restart.log` в `/root/.dsh/profile-backups/*`): 12:04, 12:08, 12:20, 13:02, 13:26, 13:53, 15:13, 15:49, 15:51, 15:57, 17:17. Два обновления сорвались на проверке → откат → повторный рестарт (по 3 рестарта: 12:04–12:20 и 15:49–15:57). Каждый — обрыв всех WS и у всех вкладок/iPhone PWA, затем `connect() failed`/`502` в NPM и `fetch failed` в tgbridge. Рекомендация: батчить обновления в один рестарт в тихое окно; в `dsh-restart-dsh.sh` добавить очередь/дедупликацию рестартов и не делать каскад «verify fail → restart → повторная установка».
**Применено**: в `/root/.dsh/profiles/web/cordis.patch.yml` добавлен `typert-gateway: { websocketHeartbeatIntervalMs: 10000 }` (было 2000 мс, 2 пропуска = разрыв через ~4–6 с); бэкап `cordis.patch.yml.bak-20261216-heartbeat`; синтаксис проверен загрузкой (DSH стартовал). Действует после рестарта; в 20:21–21:32 рестарты были, конфиг должен был подхватиться.

**P2 — сетевой флаппинг 19:15–20:15 UTC** (до OOM-цикла): NPM видел `send() failed (104/32) while proxying upgraded connection` на `/api/remote.mux` с IP 109.252.218.141 (МГТС); сервер и прокси были живы (контрольный WS через NPM жил 100 с, 49 ping/pong; HTTP p50 7 мс). Причина на стороне клиента/сети (Wi-Fi/ВПН/маршрутизатор) — проверить на месте; серверных следов нет.

**P2 — Telegram-бот**: tgbridge — 396 `fetch failed` + 158 `reconcile: список сессий недоступен` (следствие падений/рестартов DSH) и 133 `sendMessage failed: Too Many Requests: retry after` (429 Telegram). Нужно уважать `retry_after`/экспоненциальный backoff и не ретраить веером.

**P2 — прочее по логам** (наш regex по словам error/fail/timeout даёт шум, поэтому ниже — суть):
- `stub` (1752) и `spiral-site` (583) — в основном сканеры (`wp-login.php`, `.svn/wc.db`, `xmlrpc.php`, `robots.txt`) → 404/`open() failed`; не авария, но засоряют логи/диск — отключить access-лог для сканеров или закрыть на уровне NPM/rate limit.
- `plane-web/admin/space` — тысячи строк INFO access-логов, фатальных ошибок не найдено; `plane-plane-db`, `btc-db` — обычные checkpoint-логи.
- `ollama` — 20 798 строк (llama-server slot/prompt_clear INFO), ошибок мало; лимит 3 ГБ, CPU limit есть.
- `kuma` — 36× `Monitor 'DSH': Pending: status code 50x` (эхо падений DSH).
- `search` (SearXNG) — 7 ошибок: 2× таймаут wikidata, 2× `add_unresponsive_engine after close`; мелочь.
- `x-ui` — 1 warning про syslog; `school` — 4 строки; `npm` — 97 (в т.ч. наши exec-команды).
- `autoheal` — 73 exec-события (проверки); `btc-db` — ~10% CPU на checkpoint, `btc-collector` ~8%.

## 2. Характеристики сервера и софта

| Что | Значение |
|---|---|
| Хост | `stratum`, Ubuntu 26.04.1 LTS, kernel `7.0.0-44-generic` x86_64 |
| CPU | 6 vCPU (NCPU=6); loadavg на момент сбора 0.72/0.87/1.63, днём до 7.5 |
| RAM / swap | 11,4 GiB (11 961 561 088 B), MemAvailable ~5,8 GB; swap 8 GiB, занято ~3,3 GiB |
| Uptime | 1 639 848 с (~19 суток) |
| Docker | 29.10.1, driver overlayfs, cgroup v2 + systemd, LiveRestore on, SAFE=apparmor+seccomp+userns? `no-new-privileges` у ряда |
| Контейнеры | 44 (42 running, 2 stopped), образов 45, логовые драйверы json-file с ротацией 10m×3 у всех |
| Сеть | Docker networks: `proxy_net`, `x-ui_xui_net`, `bridge`, `ollama_default`, `plane_default`, `btc_btc_internal`, `host` |
| Nginx Proxy Manager | 2.17.1, OpenResty/NGINX **openresty/1.31.8.1**, Node v26.13.1 в контейнере; worker_processes auto, sendfile on, tcp_nopush on, keepalive_timeout 90s, proxy_read_timeout 90s (глобально), gzip on, client_max_body_size 2000m, HTTP/2 on; `worker_connections` не задан → дефолт **512** на worker; per-host правка — см. P1 |
| DSH | `stratum/dsh:0.2.2-rc.5-pwm2` (DSH 0.2.2-rc.5), Node **v24.22.3**; профиль web, ~20 плагинов; с 16.12 22:00 UTC: `mem_limit 6g`, `NODE_OPTIONS=--max-old-space-size=4096` |

### Образы (по стекам)
- **DSH-стек**: `stratum/dsh:0.2.2-rc.5-pwm2` (dsh, memory-index, spiral-gateway), `stratum/dsh:0.2.2-rc.5-pwm` (tgbridge, tgbridge-test), `node:22-alpine` ×4 (laptop-proxy, ingress, plane-hook, …).
- **Proxy**: `jc21/nginx-proxy-manager:2.17.1`, `nginx:1.27-alpine` ×4 (portal, school, spiral-site, stub).
- **Plane**: `makeplane/plane-backend:stable` ×4 (api/worker/beat/migrator), frontend, admin, space, live, proxy; `postgres:15.7-alpine`, `rabbitmq:3.13.6-management-alpine`, `valkey/valkey:7.2.11-alpine`, MinIO (`pgsty/silo`).
- **Другое**: `timescale/timescaledb:2.31.2-pg17`, `ollama/ollama:latest`, `searxng/searxng`, `louislam/uptime-kuma:2.5.12`, `amir20/dozzle:8.14.12`, `portainer/portainer-ce:2.45.5`, `henrygd/beszel:0.21.2`, `codercom/code-server:4.146.0`, `onerahmet/openai-whisper-asr-webservice`, `python:3.13-slim`, `ghcr.io/mhsanaei/3x-ui:v3.12.0`, `stratum/btc-*`, `willfarrell/autoheal:1.2.0`.

### Топ по памяти (момент сбора)
| Контейнер | RSS | CPU (снимок) | RestartCount |
|---|---|---|---|
| dsh | 2023.8 MiB | 1.05% | **46** |
| tgbridge | 687 MiB | 0.19% | 0 |
| ollama | 550 MiB (лимит 3072) | 0% | 0 |
| npm | 540 MiB | 0.08% | 0 |
| plane-api-1 | 251 MiB | 0.49% | 0 |
| plane-worker-1 | 208 MiB | 0.22% | 0 |
| kuma | 203 MiB | 1.19% | 0 |

Лимиты: **memory limit есть только у ollama (3 ГБ) и CPU limit только у ollama**; 41 из 44 контейнеров без memory limit, 43 без CPU limit. Healthcheck — у 13 из 44. Порты наружу: x-ui 8443 (0.0.0.0), 2053 только 127.0.0.1; ollama 11434 только 172.20.0.1; остальные — через Docker-сети/NPM.

## 3. Рекомендации (по приоритету, с ожидаемым эффектом)

1. **P0 — heap-фикс DSH + лимит памяти контейнера** (`NODE_OPTIONS=--max-old-space-size=4096`, `mem_limit: 6g`): убирает crash-loop и разрывы; без него DSH падает каждые ~90 с. Подготовлено: `.tmp/stack-dsh-backup/compose-heap.yml`; применение — через `portainer-stack.mjs deploy dsh` (бэкап уже снят). При повторном росте до 4 ГБ — снять heap snapshot (`--heapsnapshot-near-heap-limit`) и искать источник worker-сообщений; временно закрыть лишние вкладки/крупные сессии.
2. **P1 — рестарты только батчем** (одно окно, один рестарт на пачку обновлений; проверка не должна запускать каскад из 3 рестартов; не ставить обновления в активные часы).
3. **P1 — сеть/Nginx**: глобально уже `worker_processes auto` (6), gzip, HTTP/2; поднять `worker_connections` с дефолтных **512** до 4096 (файл `/data/nginx/custom/events.conf` внутри NPM: `worker_connections 4096; multi_accept on;`) и `worker_rlimit_nofile 16384` (там же или в root_top), `keepalive_timeout 65`, для WS/SSE — `proxy_http_version 1.1` (есть), `proxy_buffering off` только для SSE (сделан), таймауты 3600 с (сделан). На хосте (нужен доступ/скрипт; из контейнера `/proc/sys` не читается): `net.core.somaxconn=4096`, `net.ipv4.tcp_max_syn_backlog=4096`, `net.ipv4.tcp_tw_reuse=1`, `net.ipv4.tcp_fastopen=3`, `net.core.netdev_max_backlog=8192`, `net.netfilter.nf_conntrack_max` ≥262144, `fs.file-max` ≥1M, `net.core.default_qdisc=fq` + `net.ipv4.tcp_congestion_control=bbr` (если есть в `tcp_available_congestion_control`), `vm.swappiness=10` — даёт запас на всплесках WS/HTTP/2, меньше ретрансмиссий и свопа.
4. **P1 — Docker-гигиена 44 контейнеров на 12 ГБ**: задать memory limits для крупных (tgbridge ~1 ГБ, npm ~1 ГБ, plane-api ~0.5 ГБ, worker ~0.5 ГБ, kuma ~256 МБ), `pids_limit` для Node-сервисов, `cpu_shares` или лимиты для фоновых (btc, ollama, plane); 2 остановленных контейнера удалить (`tg-web-login`, `plane-migrator`), образы 45 → prune раз в неделю (место/скорость pull), следить за swap (~3.3 ГБ занято — признак нехватки памяти).
5. **P2 — Telegram-бот**: обрабатывать `429 retry_after` (backoff), не ретраить `fetch failed` в цикле при недоступном DSH, уменьшить polling-частоту reconcile.
6. **P2 — Kuma**: увеличить retries/interval для DSH-монитора, чтобы 502 при рестартах не поднимали шум; добавить мониторинг RSS/heap DSH (алерт при >80% heap) и OOM-событий.
7. **P2 — логи**: stub/spiral-site — отключить access-log для бот-сканеров или rate-limit; логи контейнеров уже ротированы 10m×3; `dsh` — возможно поднять max-size до 50m (много строк better-edit vacuum-шума).
8. **P3 — сетевой клиент**: флаппинг с 109.252.218.141 — проверить Wi-Fi/роутер/ВПН; на сервере следа нет (контрольный WS стабилен). Для PWA/мобильных сетей оставить heartbeat 10 с (сделано).

## 4. Что ещё стоит включить в повторяемый чек-ап (без ИИ, скриптом)
- `docker system df -v` (размеры образов/контейнеров/volumes), рост `/var/lib/docker`, `journalctl --disk-usage`.
- `df -h`, `df -i` (inode), `vmstat 1 5`, `iostat -xz 1 3`, `ss -s`, `conntrack -S`, `sar`/Beszel-история за сутки.
- `sysctl -a` снимок (сверить tcp_*, vm.swappiness, somaxconn, conntrack), `ethtool -S`/`ip -s link` (дропы/ошибки NIC), `ss -lntp` (слушатели).
- Проверка healthcheck-ов, автохеала, сроков TLS-сертификатов, свежести бэкапов, systemd-таймеров/регламента.
- Профилирование DSH: heap snapshot near limit, `process.memoryUsage()` по сессиям/плагинам, размер `session_projcache` и сессий (71M токенов в одной сессии — кандидат на компакцию/архив).

## 5. Второе мнение
Через поднятый мост вызвать Perplexity не удалось: `laptop-proxy:8412` отвечает на `tools/list` (4 инструмента), но `sensor_usage`/`sensor_ask` повисают (30–180 с), прямой `172.20.0.1:8410/mcp` не отвечает, SSH 8411 таймаутит — похоже, на ноутбуке не запущен `pwm serve-mcp` или туннель/сон. Подготовлен санитизированный вопрос: `inbox/second-opinion-fcd6a5.md` (отправляет владелец; ответ — через `scripts/inbox-note.mjs`).

## 6. Применяемые/применённые правки и откат
| Правка | Где | Бэкап/откат | Статус |
|---|---|---|---|
| SSE `/plugins/events` 3600 с + no buffering | NPM proxy-host 6 advanced_config | `/data/npm-agents-sse-fix.backup.json`; скрипт `/tmp/npm-agents-sse-fix.cjs --rollback` в `npm` | применено 20:16 UTC, проверено |
| `typert-gateway.websocketHeartbeatIntervalMs=10000` | `/root/.dsh/profiles/web/cordis.patch.yml` | `cordis.patch.yml.bak-20261216-heartbeat` | применено, подхвачено рестартами DSH |
| `NODE_OPTIONS --max-old-space-size=4096`, `mem_limit: 6g` для dsh | Portainer stack `dsh` (id 4) | `/workspace/.tmp/stack-dsh-backup/compose.yml` (откат — deploy из бэкапа) | применено 16.12 22:00:37 UTC; проверено 17.12 03:55 UTC (RestartCount=0, heap OOM нет 6 ч, RSS 1.9 ГБ, лимит 6 ГиБ) |

## 7. Практики и источники (внешние, проверять при применении)
- [Nginx reverse proxy & WebSocket: proxy_read_timeout, proxy_buffering, heartbeat](https://bbs.huaweicloud.com/blogs/525439) — дефолтный `proxy_read_timeout` 60 s режет молчащее соединение; длинный таймаут + собственный heartbeat у backend; `proxy_buffering off` для потока; HTTP/1.1 + Upgrade.
- [Nginx WebSocket 60 s disconnect: три настройки и порядок диагностики](https://bbs.huaweicloud.com/blogs/505092) — таймаут 3600 s не заменяет heartbeat (30 s ping).
- [Nginx reverse proxy WebSocket tuning](https://bbs.huaweicloud.com/blogs/534961) — keepalive/HTTP1.1, отключение буферизации для stream, heartbeat 25–30 s.
- [Docker resource constraints](https://docs.docker.com.tw/engine/containers/resource_constraints/) — memory/CPU limits контейнера, поведение OOME; ставить лимиты на все крупные сервисы, иначе один контейнер съедает хост.
- [Node.js memory optimization](https://www.yisu.com/ask/67534762.html) — лимит heap (`--max-old-space-size`) согласовать с лимитом контейнера (обычно heap ≈ 60–75% memory limit + запас на native/worker), worker threads для тяжёлых задач, следить за RSS.
- [Практика: много контейнеров на 16 GB — лимиты памяти каждому сервису](https://github.com/oneuptime/oneuptime) — на сервере <16 GB задавать memory limits всем сервисам.

*Второе мнение Perplexity через мост не получено (MCP на ноутбуке не отвечает, см. §5); вопрос подготовлен в `inbox/second-opinion-fcd6a5.md`.*

## 8. Проверка после применения heap-фикса (17.12 03:55 UTC)
- `docker inspect dsh`: `StartedAt 2026-12-16T22:00:37Z`, `RestartCount 0` (после падений было 46), `HostConfig.Memory 6144 MiB`, `NODE_OPTIONS=--max-old-space-size=4096`, status running, OOMKilled false.
- Логи DSH с 21:55 UTC: 3 строки, 0 `FATAL ERROR`, 1 старт (22:00:51) — за 6 часов ни одного падения/перезапуска.
- NPM error-лог: 0 `upstream timed out` на `/plugins/events` и 0 ошибок `proxying upgraded` после 22:00 UTC; последний SSE-таймаут — 20:17:37 UTC, последний WS reset — 20:43:13 UTC.
- RSS DSH через 6 часов — 1,90 ГБ (ниже нового лимита heap 4 ГБ), loadavg 0.47.
- Прочие сервисы стека dsh (`memory-index`, `laptop-proxy`/`spiral-gateway`) не пересоздавались; `tgbridge` Up 8 часов, `npm` healthy.

## 9. Глубокое онлайн-исследование (17.12)
Отдельный файл: [server-optimization-research.md](/workspace/docs/reports/2026-12-17-server-optimization-research.md) — уточнённые версии (DSH Node v24.22.3, NPM OpenResty 1.31.8.1, worker_connections дефолт 512), конкретные параметры и значения по Nginx/сети/sysctl/Docker/Postgres/Valkey/RabbitMQ/Ollama, план внедрения волнами и список источников.
