# Волна E — сеть fq, zswap, PSI-безопасные sysctl (2026-12-17)

Основание: второе мнение Perplexity (раунд 2, `inbox/second-opinion-answer-round2-2026-12-17.md`, 17.12 09:13–09:30 МСК): «систему менять почти не нужно; реальный выигрыш — zswap, `fq` и PSI-мониторинг; swap 3,8 ГиБ — холодные страницы, `swapoff/swapon` не нужен». Перед изменениями сделан полный бэкап: restic `a073304d` (6.756 GiB) + внешний `restic-20261217-0731` (25 частей, 6528 MB) + payload `inbox/backups/20261217-0628-full2`; `restic check --read-data-subset=1%` без ошибок.

## Что изменено (скрипт `scripts/tune-wave-e.mjs`)
| Что | До | После |
|---|---|---|
| qdisc `enp6s0` | root `mq` + 4 дочерних `fq_codel` | root `fq` (`qdisc fq 8003: root`) |
| zswap | `enabled=N`, compressor `lzo` | `enabled=Y`, `zstd`, `max_pool_percent=20`, `shrinker_enabled=Y` |
| `vm.page-cluster` | 3 | 0 (для zswap/SSD) |
| `vm.vfs_cache_pressure` | 100 | 50 |
| `vm.dirty_background_ratio` | 10 | 5 |
| `vm.dirty_ratio` | 20 | 15 |
| `vm.min_free_kbytes` | 13611 | 114688 (~112 MiB, <1% RAM) |
| `net.ipv4.tcp_slow_start_after_idle` | 1 | 0 |
| `net.ipv4.tcp_notsent_lowat` | 4294967295 | 131072 |
| `net.ipv4.tcp_mtu_probing` | 0 | 1 |

Не изменялось осознанно: `vm.swappiness=10`, `vm.overcommit_memory=0` (Valkey без ошибок BGSAVE, OOM=0), `rmem/wmem`, `conntrack`, THP `never`; **swap не сбрасывался** (`swapoff/swapon` признан ненужным при PSI MEM=0; содержимое swap 3.87 ГиБ осталось холодными страницами); zram не вводился; жёстких CPU-лимитов для DSH/Ollama/интерактива нет; `drop_caches` не используется.

## Персистентность
- `/etc/sysctl.d/99-stratum-tuning-extra.conf` (новый файл; основной `99-stratum-tuning.conf` не менялся).
- `/usr/local/sbin/stratum-zswap-enable.sh` + `/etc/systemd/system/stratum-zswap.service` (enabled, WantedBy=sysinit.target; при загрузке ставит zswap Y/zstd/20%).
- `/etc/systemd/system/stratum-qdisc-fq.service` (enabled, After/Wants=network-online.target; `tc qdisc replace dev enp6s0 root fq`).
- Применение qdisc сделано отложенно через `systemd-run --on-active=3`, чтобы SSH не оборвался на смене qdisc (рекомендация второго мнения).

## Замеры/проверка
- До: MEM available 6 163 836 kB, swap used 3 871 572 kB, PSI MEM 0.00, IO 0.00, steal 0–1%, 42 running; DSH/NPM/Ollama не перезапускались.
- После: MEM available 5 738 008 kB (—~425 MB: min_free +112 MiB и пул zswap/метаданные; PSI MEM 0.00, CPU 1.17, IO 0.04), swap used 3 871 468 kB, 42 running / 0 restarting / 0 unhealthy, HTTP agents 401, Plane 200, SSE 38 406 байт за 6 с; старт-времена DSH/NPM/Ollama без изменений.
- Откат протестирован полностью (qdisc `mq`+`fq_codel`, zswap `N/lzo`, старые sysctl) и затем применён финально.
- Отчёт: `/workspace/.tmp/optimization/wave-e-wave-e-2026-12-17T0642.json`; состояние: `.tmp/optimization/wave-e-state.json`.
- Бэкап для отката: `/root/stratum-opt-backup/wave-e-2026-12-17T0642/` (`sysctl-before.tsv`, `zswap-before.txt`, `qdisc-before.txt`, `rollback.sh`, `restore-qdisc.sh`).

## Откат
`node scripts/tune-wave-e.mjs --rollback` — вернёт sysctl, zswap N/lzo, qdisc mq+fq_codel, удалит оба unit-файла и `/etc/sysctl.d/99-stratum-tuning-extra.conf`; qdisc-откат тоже отложенный (systemd-run). После отката — проверить `tc qdisc show dev enp6s0`, `/sys/module/zswap/parameters/*`, `sysctl vm.page-cluster` и HTTP.

## Что осталось (P1/P2)
PSI-алерты (CPU some avg300 > 25, MEM some avg60 > 5, IO some avg60 > 20) и диспетчерская; `pids_limit` 512–2048 для Node-контейнеров; NPM upstream keepalive; лог-гигиена/`docker image prune`; `Ollama cpus 4→3` при влиянии инференса на DSH; `CPUWeight=` для фоновых; `systemd-oomd` не включать.
