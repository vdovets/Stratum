# Второй раунд: общие настройки памяти/swap/CPU/сети — исследование и план (17.12.2026)

Статус: **обновлено 17.12 09:55 МСК** — второе мнение получено и сверено; план выполнен и внедрён волнами E/F/G (см. `docs/history/2026-12-17-optimization-wave-e.md`, `-f.md`, `-g.md`). Первоначальный черновик ниже сохранён для контекста.
Ответ второго мнения: `inbox/second-opinion-answer-round2-2026-12-17.md` (Perplexity sensor_ask, 17.12 09:13–09:30 МСК; туннель поднят владельцем). Концепция диспетчерской — `docs/reports/2026-12-17-server-dispatcher-concept.md` (реализация — следующий шаг).

## 1. Что уже сделано по каждому стеку и что показали логи/замеры

Да, **индивидуальные лимиты считались от фактического потребления**: 17.12 05:31 UTC сняли `memory.current` и `memory.swap.current` по cgroup v2 для всех 42 running-контейнеров; 40 контейнерам (кроме уже ограниченных DSH 6g/12g и Ollama 3g/3g) выданы **свои** RAM/swap-лимиты с запасом (текущее потребление < 85% RAM-лимита и < 90% суммарного лимита). Полная таблица — `docs/history/2026-12-17-optimization-wave-b.md`.
Крупнейшие «потребители swap» до лимитов: stt 670 МБ (resident 24 МБ), plane-worker 477 МБ, tgbridge 439 МБ, code 370 МБ, counter 347 МБ, plane-live 142 МБ, plane-beat 126 МБ, search 120 МБ, btc-db 117 МБ, plane-mq 92 МБ, npm 43 МБ.

Специальный тюнинг по стекам делался только там, где были прямые улики в логах/метриках:
- **DSH** — 45 падений heap OOM 16.12 (`Reached heap limit ~2048MB`, worker `Message::Deserialize`) → heap 4096 + mem_limit 6g; 0 FATAL после фикса, RSS ~1.9 ГБ;
- **NPM** — 166 `upstream timed out` на SSE `/plugins/events` за сутки (1584 с 13.12) → таймауты 3600s + `proxy_buffering off`; SSE держится (>38 406 байт за 5 с), таймаутов нет;
- **Plane Postgres/Timescale/Valkey/RabbitMQ** — по рекомендациям и профилю (см. wave C);
- **Ollama** — `keep_alive 10m→2m`, уже были `cpus:4`, `mem 3g/3g`, `parallel=1`;
- **tgbridge** — 133× 429 Telegram и 396 `fetch failed` при падениях DSH; в коде уже есть `deliverWithRetry`/`retryAfterSeconds` и защита reconcile/notifications/alerts;
- **Kuma** — 502 при рестартах DSH (следствие OOM), сейчас 0 unhealthy;
- свежая проверка за 24 ч: dsh/npm/kuma — 0 совпадений `error|exception|fatal|timeout|429`; tgbridge — 206 строк (нужен нормализованный разбор, в основном 429/таймауты); plane-worker — 140 совпадений (regex может ловить обычные тексты, не вывод); OOM-kill в journal за 24 ч — **0**.

Итог: per-stack лимиты и точечные тюнинги есть, но **не каждый стек получил уникальные CPU/IO-настройки** — это кандидат на следующий раунд, после сбора фактов ниже.

## 2. Свежие факты о железе и нагрузке (17.12 ~09:00 МСК)

| Параметр | Значение |
|---|---|
| Виртуализация | KVM VM, Intel Xeon E5-2680 v2, 6 vCPU @ 2.8 ГГц; cpufreq governor в госте **n/a** |
| RAM / swap | 11 407 MiB RAM; **available 6110**, used 5297, cache 5842; swap 8191, **used 3781** (2×4 ГиБ: /dev/dm-0 + /swapfile, по 1.8 ГиБ заняты) |
| Load / CPU | loadavg 1.29 1.25 1.08 (днём ранее до 7.5 при сборке индекса/обновлениях); vmstat us=2 sy=2 id=95 wa=0 **steal=1%** |
| PSI | CPU some avg10=0.18 avg60=1.41 avg300=1.85; **MEM some/full=0.00**; IO some avg60=0.03, full 0.03 |
| OOM / диск / TCP | OOM 0 за 24 ч; диск 151G, занято 56G (39%), свободно 88G; TCP ~393 (estab 5) |
| THP | enabled=`never`, defrag=`madvise` |
| sysctl | swappiness=10, overcommit=0, somaxconn=4096, netdev_max_backlog=8192, tcp_max_syn_backlog=4096, tcp_fastopen=3, port_range=10240–65000, tcp_tw_reuse=1, default_qdisc=fq, cc=bbr |
| **Обнаружено** | `tc qdisc show dev enp6s0`: root **mq**, дочерние **fq_codel** — `net.core.default_qdisc=fq` применился к sysctl, но **не заменил уже существующий qdisc**; BBR работает, но без fq-пейсинга на этом интерфейсе |
| CPU-лимиты | только Ollama `cpus: 4`; у остальных CPU-лимитов нет |

## 3. Что говорит интернет-практика (ссылки — внизу)

**Память/swap**
- Swap 3.78 ГиБ при PSI MEM=0 и available 6.1 ГиБ — это **не активная нехватка памяти**, а «залежавшиеся» вытесненные страницы преимущественно простаивающих контейнеров (stt/code/counter/worker и др.). Активной деградации нет: PSI MEM/IO почти нулевые, wa=0. Но 3.8 ГиБ анонимной памяти на диске — это риск при будущем давлении и лишний I/O при обращении; полезно освободить в спокойное окно.
- `swapoff -a && swapon -a` требует одновременно поднять все swap-страницы в RAM; при available 6.1 ГиБ и занятом swap 3.8 ГиБ запас всего ~2.3 ГиБ — делать только в тихое окно, под мониторингом PSI/OOM, с готовностью прервать. Более мягкая альтернатива: перезапустить простаивающие контейнеры-держатели swap (stt, code, counter, search, plane-live/beat и т.п.) — их swap освободится без массового swapin.
- Zram/zswap: zstd/lz4 сжатие даёт ~2–2.5× в RAM, но тратит CPU (у нас 6 vCPU, steal 1%) и не заменяет диск для несжимаемых/редко используемых страниц; вводить **только как эксперимент** (например, 2 ГиБ zram zstd с приоритетом выше swapfile) и мерить PSI/CPU/latency. Сейчас данных, что это нужно, мало.
- swappiness=10 уже разумно; менять `page-cluster` (default 3), `vfs_cache_pressure` (100), `dirty_ratio/background_ratio` (20/10) **без признаков** (wa=0, PSI IO ~0.03) не нужно — эффект недоказан, риск роста I/O. `vm.overcommit_memory=1` — официальная рекомендация для Redis/Valkey (fork на bgsave/AOF), для Valkey 7.2 применимо; на общем Docker-хосте безопасно в паре с лимитами, но менять отдельным шагом с проверкой.
- THP выключен (never) — для PostgreSQL/Redis это рекомендуемая практика; дефраг madvise оставить.
- `vm.min_free_kbytes` не трогать (дефолт Linux обычно достаточен; повышение ест память). `vm.dirty_bytes` — только по факту I/O latency.

**CPU/KVM**
- В госте нет cpufreq governor — **менять governor/C-states нельзя**, это зона гипервизора/провайдера. Steal=1% сейчас низкий; устойчивые >3–5% — сигнал писать провайдеру (шумный сосед), а не крутить sysctl; в новейших ядрах есть steal-governor (документация kernel.org), но в 7.0.0-44 наличие/применимость не проверялось.
- Что реально в госте: cgroup v2 CPU-контроль (`cpu.max`/`--cpus` — жёсткая квота, `cpu.weight` — доля при конкуренции). Для 6 vCPU разумно ограничить **фоновые/пакетные** сервисы, а не интерактивный DSH: memory-index (сборка индекса) — 2 CPU, STT — 2, code-server — 2, plane-worker — 2, migrator — 1; Ollama уже 4. DSH: оставить без жёсткого CPU-лимита (или 4 CPU) до замеров — иначе интерактивные ответы замедлятся; в пике он может занять все ядра. Тонкая настройка — `cpu.weight` (например, DSH 1024, фоновые 256) как компромисс.
- PSI-алерты: CPU some avg60 > 10–15% или full > 5%; MEM some avg60 > 5–10% или full > 0; IO some avg60 > 10% — пороги-эвристики, уточнять по истории. `loadavg` на 6 vCPU > 6–8 без CPU PSI — это может быть очередь, а не реальная загрузка.
- Nice/I/O: ночной бэкап уже Nice=10, IOScheduling best-effort 7 — хорошо; остальным фоновым можно `nice`/`ionice` в compose/systemd.

**Сеть**
- BBR требует (рекомендация Red Hat/практика) **fq** на интерфейсе; `net.core.default_qdisc=fq` влияет на новые qdisc, существующий `mq` с `fq_codel` не меняет. Значит, единственный реальный пробел — `tc qdisc replace dev enp6s0 root fq` (или per-queue, если мног очередей), затем проверить `tc qdisc show dev enp6s0`; откат — вернуть `mq`/`fq_codel` (точную команду проверить на стенде/хосте до применения, это единственный риск — кратковременный разрыв сети на интерфейсе). Persist — systemd-юнит после `network-online.target` (или networkd-dispatcher); после перезагрузки проверить.
- sysctl: уже сделано основное (somaxconn, backlog, syn, fastopen, port_range, tw_reuse, BBR). Доп. полезное:
  - `net.ipv4.tcp_slow_start_after_idle=0` — не сбрасывать cwnd после простоя (для долгих WS/TCP); низкий риск.
  - `net.ipv4.tcp_notsent_lowat=16384` — меньше bufferbloat для больших ответов; опционально, по факту latency.
  - `net.ipv4.tcp_mtu_probing=1` — только при реальных MTU black-hole (VPN); сейчас данных нет — не включать «на всякий».
  - `net.ipv4.tcp_tw_recycle` — **не использовать** (удалён из ядра), `tcp_tw_reuse=1` уже; `rmem/wmem` — не трогать (трафик мал, авто-тюнинг работает); conntrack 262144 при 238 записях — достаточно.
- NPM upstream keepalive: NPM использует переменный `proxy_pass`; для named upstream нужен кастомный конфиг; внутренние RTT малы (HTTP 14–16 мс), выгода мала — **не в первую очередь**.

**Docker/общий уровень**
- Лимиты памяти/swap работают через cgroup v2 (`docker update` подхватывает сразу; `--cpus` — это квота, не «скорость»). Runtime-лимиты у нас уже персистятся таймером, но **в compose/Portainer их по-прежнему нет** — при плановом обновлении таймер вернёт их через ≤5 мин; правильно — внести в compose и убрать строки из таймера.
- `--pids-limit 256–512` для Node/PostgreSQL/Plane; `ulimits nofile` проверить по контейнерам (у NPM 65535, у dsh 524288; у остальных может быть 1024 — проверить и поднять, если нужно).
- Логи уже 10m×3/5m×2; полезно почистить dangling images (`docker image prune -f`, 45 образов — проверить, сколько dangling), ограничить journald (`SystemMaxUse=500M`), отфильтровать 404-сканеры в nginx.
- Аудит-скрипт: PSI/steal/swap/free/OOM/restart/timer status → алерты; пороги выше.

**Анти-паттерны (не делать):** `tcp_tw_recycle` (удалён); `vm.overcommit_memory=2` на общем Docker-хосте; `--oom-kill-disable` и снятие лимитов; отключение swap без мониторинга; `swappiness=0`; THP=always; «большие» rmem/wmem/backlog без роста нагрузки; правка governor в KVM; `swapoff` под давлением памяти/при PSI MEM>0; массовое `docker system prune -a` без проверки образов.

## 4. Второе мнение — статус

- Попытка отправки через `laptop-proxy:8412` → MCP `sensor_ask` (бриф `docs/sessions/2026-12-17-tuning-round2.md`): порты `8410/8411` открыты, но `sensor_usage`/`sensor_ask` обрываются по таймауту (`This operation was aborted`); значит, MCP-сервис на ноутбуке/в туннеле не отвечает, а не порт закрыт.
- Подготовлен санитизированный файл для отправки владельцем/через восстановленный мост: **`inbox/second-opinion-97adf3.md`**. После ответа: сравнить с этим планом, зафиксировать расхождения и обновить приоритеты (файл-ответ добавить в `inbox/`).
- Диагностика 17.12 ~09:20 МСК (повтор): `ss -ltnp` на хосте — порты 8410/8411 держит `sshd-session` (обратный туннель жив), но `curl http://172.20.0.1:8410/mcp` за 12 с получает **0 байт** (таймаут); `probe sensor_usage` через прокси 8412 — `This operation was aborted`. Значит, проблема не в порту/туннеле, а в MCP-сервисе на ноутбуке (`pwm serve-mcp`): он не отвечает. Нужно перезапустить его на ноутбуке (обследование ноутбука владелец отложил на 2-й этап).

## 5. План действий (по приоритетам, после согласования/восстановления моста)

**P0 — низкий риск, делать первыми (следующая волна E):**
1. **Сеть/fq:** скрипт `tune-wave-e` — бэкап `tc qdisc show`, `tc qdisc replace dev enp6s0 root fq` (если multi-queue требует иной формы — проверить), systemd-юнит persist, `nginx -t` не нужен; тесты: `tc qdisc show` = fq, HTTP/SSE, `ss -ti` (retrans/rtt), 0 рестартов; откат: вернуть `mq`/`fq_codel` (команду проверить до apply). Ожидаемый эффект: корректный BBR-пейсинг на внешнем интерфейсе (сотни мс/снижение ретрансмитов на дальних клиентах), малый вклад в локальной сети.
2. **Swap:** в спокойное окно (ночь, после проверки `MemAvailable > swap_used + 1.5 GiB` и PSI MEM=0): сначала перезапустить простаивающие контейнеры-держатели swap (stt/code/counter/search/plane-live/beat) с бэкапом/проверкой; если swap всё ещё большой — `swapoff -a && swapon -a` под наблюдением (`vmstat 1`, `free`, PSI, OOM); откат — `swapon` если swapoff прерван; ожидаемо освобождение ~3–3.8 ГиБ swap; **zram** — только отдельным экспериментом (2 ГиБ zstd), не в этот шаг.
3. **CPU для фоновых:** добавить `cpus` (cgroup v2) в compose: memory-index 2, stt 2, code 2, plane-worker 2, migrator 1; DSH — на усмотрение (пока без жёсткого лимита или 4); замер CPU PSI/load до/после; откат — убрать `cpus` из compose/пересоздать или `docker update --cpus 0` (runtime). Добавить алерты PSI/steal.
4. **overcommit_memory=1** отдельным sysctl-скриптом (Valkey/RabbitMQ; с бэкапом/rollback) — после проверки отсутствия OOM; ожидаемый эффект — устойчивость fork/AOF, не скорость.

**P1 — полезно после P0:**
5. `tcp_slow_start_after_idle=0`, `tcp_notsent_lowat=16384` (замерить p95 и ретрансмиты); `tcp_mtu_probing=1` только при жалобах на VPN/MTU; не трогать rmem/wmem/conntrack.
6. Перенести 40 лимитов + CPU-лимиты + `pids_limit` в compose/Portainer, убрать дубли из таймера; `docker image prune -f`, журналd лимит, 404-фильтр в nginx.
7. Аудит-таймер (PSI, steal, swap, available, OOM, restart, SSE-ошибки NPM, 429 tgbridge) с порогами; отчёт в Telegram/почту по правилам.
8. Optional: NPM named upstream keepalive (если появятся latency-жалобы), zram-эксперимент, DSH worker heap profiling (`--heapsnapshot-near-heap-limit=2` или `v8.setHeapSnapshotNearHeapLimit`) — отдельно.

**P2 — не сейчас / только с данными:**
- `vfs_cache_pressure`, `dirty_ratio`, `page-cluster`, `min_free_kbytes`, `rmem/wmem` — не менять без доказательств (PSI/wa низкие); governor/KVM — не в нашей зоне; `tcp_tw_recycle` — нельзя; массовые prune — осторожно.

**Критерии приёмки следующей волны E:** `tc qdisc show enp6s0` = fq (или осознанно оставленный fq_codel с записью причины); swap used < 500 MiB после окна (или зафиксированная причина отказа); 42 running / 0 restarting / 0 unhealthy; HTTP agents 401 / Plane 200 / SSE ~38406 B; `nginx -t` OK; PSI MEM/IO не выросли; `rolling back` проверен для каждого изменения; отчёты/журналы обновлены, состояние таймера/бэкапов проверено.

## 6. Источники
- tc(8), iproute2 (qdisc replace, fq, mq): https://manpages.debian.org/unstable/iproute2/tc.8.en.html ; Ubuntu manpage tc: https://manpages.ubuntu.com/manpages/resolute/man8/tc.8.html
- ESnet/NLANR: Linux TCP tuning, buffers, BBR and fq qdisc: https://www.nlanr.net/Software/TCPtune/linux.html (tc replace root fq, настройки не переживают reboot без network config)

- Linux kernel: IP sysctl (somaxconn, tw_reuse, fastopen, keepalive, etc.): https://docs.kernel.org/networking/ip-sysctl.html
- Linux kernel: steal governor (CPU overcommit/noisy neighbour, новое ядро): https://docs.kernel.org/driver-api/steal-governor.html ; патч/документация: https://lkml.iu.edu/hypermail/linux/kernel/2607.0/01483.html#1
- PSI (pressure stall information) и пороги: https://www.manageengine.com/it-operations-management/tech-topics/linux-server-monitoring-metrics-alerts-best-practices.html (также /proc/pressure в ядре)
- BBR и необходимость fq: https://lore.kernel.org/all/CA+icZUUxHFDqfEj+DitFFH6P9+P5kOfMLoQpnK1qW+EZ6PmPKQ@mail.gmail.com/t.atom#2 ; Red Hat-рекомендация fq (сводка): https://raw.githubusercontent.com/OneUptime/blog/refs/heads/master/posts/2026-03-04-configure-tcp-bbr-congestion-control-algorithm-rhel/validation-summary.md
- Docker resource constraints (memory/CPU, cgroup v2, OOME): https://docs.docker.com/engine/containers/resource_constraints/ ; cgroup v2 cpu.max/memory.max практика: https://cloud.tencent.com.cn/developer/article/2745854?policyId=1004 и онлайн-обновление лимитов: https://github.com/Thneoly/sre-learning-hub/blob/main/03-docker/01-container-fundamentals.md
- zram vs disk swap (практика/бенчмарк): https://bbs.huaweicloud.com/blogs/503975
- Ubuntu swap tuning (обзор): https://m.yisu.com/ask/96772005.html
- THP/defrag для БД (PostgreSQL/Redis): https://github.com/OneUptime/blog/commit/163e530e0e0a0f8e93bb08c4bf31844bd18e295c
- Redis/Valkey overcommit_memory=1: https://www.yisu.com/ask/94326768.html (и документация Valkey по maxmemory/eviction: https://valkey.io/topics/lru-cache/)
- KVM CPU/overcommit (что делает гость, что хост): http://www.yisu.com/ask/84338688.html (обзор; хост-часть — у провайдера)
- Docker ulimits/pids/logging: https://cloud.tencent.com.cn/developer/article/2480979 (обзор)
- PostgreSQL tuning (work_mem/effective_cache_size для общего хоста): https://www.cybertec-postgresql.com/en/effective_cache_size-a-practical-example/ ; https://www.postgresql.org/docs/current/runtime-config-resource.html
- Предыдущий отчёт и источники волн A–C: `docs/reports/2026-12-17-server-optimization-research.md`, `docs/history/2026-12-17-optimization-wave-*.md`
- Второе мнение (раунд 1): `inbox/second-opinion-answer-2026-12-17.md`; раунд 2: бриф `inbox/second-opinion-97adf3.md`, ответ `inbox/second-opinion-answer-round2-2026-12-17.md`.

## 8. Сверка со вторым мнением и итог внедрения (17.12 09:55)

- **Второе мнение** (Perplexity, раунд 2): «систему сейчас менять почти не нужно; MEM PSI=0, OOM нет, wa=0, steal=1%; реальный выигрыш — zswap, смена qdisc на `fq` и PSI-мониторинг». Подтверждён приоритет памятu/лимитам, а не сети.
- **Swap 3.8 ГиБ — холодные страницы**, не активная нехватка; `swapoff/swapon` решили **не делать** (в отличие от черновика P0.2): это дало бы лишний I/O и подъём холодных страниц. Вместо этого включён **zswap** (`zstd`, `max_pool_percent=20`, `shrinker_enabled=Y`) + `vm.page-cluster=0`; zram не вводился.
- **Сеть**: `enp6s0` (4 combined-очереди, root `mq` + 4×`fq_codel`) переведён на root `fq`; `stratum-qdisc-fq.service` (After=network-online.target) — persistence; применение отложено через systemd-run, чтобы SSH не оборвался. Откат протестирован (возврат `mq`+`fq_codel`).
- **Sysctl**: применены `vfs_cache_pressure=50`, `dirty_background_ratio=5`, `dirty_ratio=15`, `min_free_kbytes=114688` (<1% RAM), `tcp_slow_start_after_idle=0`, `tcp_notsent_lowat=131072`, `tcp_mtu_probing=1`. Оставлены без изменений: `swappiness=10`, `overcommit_memory=0` (Valkey без ошибок BGSAVE, OOM=0), `rmem/wmem`, `conntrack`, THP `never`, `drop_caches` не используется; swap не сбрасывался.
- **CPU**: жёстких лимитов для DSH/Ollama/интерактива нет; в compose добавлены `cpus` только фоновым: memory-index 3, stt 2, code 2, plane/worker 2, plane/beat-worker 1. Ollama `cpus=4` оставлен (снизить до 3, если инференс начнёт мешать DSH).
- **Волна F**: 39 контейнеров в 21 стеке получили `mem_limit`/`memswap_limit` (+cpus) в live-compose Portainer — 83 поля; DSH-контейнер не перезапускался; откат на stub протестирован. Бэкап compose: `inbox/backups/2026-12-17T0648-persist/`. `portainer` standalone остаётся на таймере.
- **Волна G**: таймер `stratum-opt-runtime` упрощён до `portainer` + Valkey/RabbitMQ runtime-настроек (после пересоздания plane они сбросились и сразу восстановлены; таймер возвращает их ≤5 мин; `ALTER SYSTEM` persistent).
- **Проверки после**: 42 running / 0 restarting / 0 unhealthy; agents 401, Plane 200, NPM `nginx -t` OK; DSH `StartedAt` не изменился; qdisc `fq`; zswap `Y/zstd`; Valkey `maxmemory 209715200/allkeys-lru`; RabbitMQ `0.6291 gb`; таймер active; все 40 целей (вкл. portainer) сверены по Memory/MemorySwap — 0 расхождений. Пересоздание стеков в волне F освободило swap: used **633 552 kB (~0.62 ГиБ)** вместо 3.87 ГиБ, без `swapoff`; MEM available ~4.6 ГиБ, PSI MEM avg60 0.02.
- **Сделано после (17.12 10:12)**: диспетчерская v1 — host-сборщик 60 с + `status.json`/`history.ndjson` + алерты на портале/в JSON + **Telegram-алерты** (таймер 120 с, дедупликация/кулдаун/снятие, тест отправлен) + live-страница `dispatcher.html` на портале (`docs/history/2026-12-17-dispatcher-v1.md`); волна H — `pids_limit` для Node/сервисов (`tgbridge` 512, `npm` 1024, `memory-index` 1024 и др.), DSH 2048 runtime; лог-гигиена проверена (dangling 0, daemon.json уже 10m×3, live-restore=true, журнал 275 МБ); открыт draft **PR #955** https://github.com/vdovets/Stratum/pull/955 (ветка `chore/server-tuning-dispatcher-1`, `--no-auto`, мерж — владелец). **Осталось**: ежедневный дайджест, NPM upstream keepalive (22/23 прокси с динамическим `proxy_pass` — отдельная волна), CPUWeight/Ollama cpus (по факту не нужны), repo/live sync compose (репозиторий не синхронизирован с live).
