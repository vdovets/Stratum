# Диспетчерская v1 + мониторинг swap (2026-12-17)

Статус: **фаза 1 и фаза 2 внедрены** (включая Telegram-алерты; тестовое сообщение отправлено); ежедневный дайджест — далее. Всё на скриптах, 0 ИИ. Основание: [концепция](/workspace/docs/reports/2026-12-17-server-dispatcher-concept.md), второе мнение Perplexity (`inbox/second-opinion-answer-round2-2026-12-17.md`).

## Что внедрено
- **Host-сборщик** `infra/dispatcher/stratum_dispatcher_collect.py` → `/usr/local/bin/stratum-dispatcher-collect.py`; systemd `stratum-dispatcher-collect.service` + `.timer` (OnBootSec=30, каждые 60 с, остаётся active). Nice=10.
- **Выход**: `/var/lib/stratum/dispatcher/status.json` (атомарно), `history.ndjson` (строка раз в 60 с, обрезка до 5000 строк при >2 МБ), `/opt/stacks/portal/html/dispatcher/status.json` (для портала). Только имена/метрики/счётчики; без env/логов/секретов.
- **Что собирает**: loadavg, RAM/доступно/занято, swap total/used/%, устройства из `/proc/swaps` (имя, тип, размер, used, prio — покрывает `/swapfile` и `/dev/dm-0`), swap I/O (`pswpin/pswpout`, страниц/с по дельте), PSI cpu/memory/io (some/full avg10/60/300), CPU steal по дельте `/proc/stat` + среднее за 5 замеров, zswap (params: enabled/compressor/max_pool_percent/shrinker + debugfs-статистика, если доступна), диск `/`, qdisc на `enp6s0` и `tcp_congestion_control`, 42 контейнера (running/restarting/unhealthy/OOMKilled, restart counts, top-10 RAM и top-10 swap из cgroup v2 `memory.current`/`memory.swap.current`, лимиты), HTTP-коды agents/plane, systemd-таймеры (backup, opt-runtime, dispatcher, enabled-юниты zswap/qdisc/thp), backup last_rc/offsite/возраст.
- **Алерты (в JSON и на странице)**: PSI CPU some avg300 > 25; MEM some avg60 > 5; IO some avg60 > 20; **steal среднее за 5 замеров (≈5 мин) > 5%** (одиночный всплеск не алертит — исправлено после первого запуска); swap used > 6 ГиБ; MemAvailable < 1 ГиБ; zswap не Y; qdisc ≠ fq; bbr ≠ bbr; unhealthy/restarting/OOMKilled > 0; диск > 85%; backup_rc ≠ 0; offsite старше 36 ч; неактивный таймер. Автодействий нет.
- **Портал**: `dispatcher.html` (группа «Инфраструктура», рядом с «мониторинг»/«бэкапы»), источник `docs/portal/dispatcher_page.py`; JS раз в 30 с читает `/dispatcher/status.json?t=…`; плитки, алерты, top-10 RAM/swap, swap-устройства/zswap, система/контейнеры/бэкап; при отсутствии данных — «нет данных»; страница закрыта входом портала (снаружи 401 — норма). Добавлена в `JS_PAGES` (тест портала: 67 страниц, JS только 4 разрешённых, тест зелёный).
- **Выкладка/откат**:
  - `node scripts/deploy-dispatcher.mjs --status|--apply|--rollback` — host-сборщик/юниты; бэкап `/root/stratum-opt-backup/dispatcher-2026-12-17T0707/`; состояние `.tmp/optimization/dispatcher-state.json`.
  - `node scripts/deploy-portal-dispatcher.mjs --status|--apply|--rollback` — сборка портала на хосте из workspace (т.к. PR ещё не влит), `test_portal.py`, бэкап `/opt/stacks/portal/html.bak-dispatcher-2026-12-17T0705/`, установка, `systemctl start stratum-dispatcher-collect.service` для восстановления `status.json` (пересборка портала удаляет его), проверка nginx/внешнего кода. Важно: откат чистит содержимое `/opt/stacks/portal/html` **не удаляя сам каталог** (иначе bind-mount контейнера ломается; исправлено и проверено).
  - Откат сборщика протестирован (rollback → status no → apply → yes); откат страницы протестирован (rollback → page=no → apply → page=yes) и после починки bind-mount.

## Telegram-алерты (внедрено 17.12 ~10:10)
- Скрипт `scripts/dispatcher-alert-tg.mjs` запускается host-таймером `stratum-dispatcher-alert.timer` каждые 120 с через `docker exec dsh node /workspace/scripts/dispatcher-alert-tg.mjs` (токен бота живёт только в dsh: `/run/secrets/tgbridge.env`; чат/тема — `docs/host/notify.json`; токен не печатается).
- Читает `/workspace/.cache/dispatcher/status.json` (копию пишет host-сборщик в `/srv/stratum/volume/.cache/dispatcher/status.json`), шлёт **только новые/эскалированные** алерты (warning → critical сразу), кулдаун: critical 1 ч, warning 4 ч, и уведомление «алерт снят»; состояние — `.cache/dispatcher/alert-state.json` (сейчас `{"active":{}}`).
- Режимы: `--dry` (план без отправки), `--test` (короткое тестовое сообщение). Тест выполнен: `telegram test sent`.
- Установка/откат: `node scripts/deploy-dispatcher-alerts.mjs --status|--apply|--rollback|--test`; бэкап `/root/stratum-opt-backup/dispatcher-alerts-2026-12-17T0710/`; состояние `.tmp/optimization/dispatcher-alerts-state.json`; откат (юниты сняты) и повторная установка проверены: `timer=active`, `service=success`.
- Проверка сейчас: `status_cache=yes`, `alert_state=yes`, активных алертов 0; `running=42`, swap 7.6%, zswap Y/zstd, alerts=[] — рассылки нет, что и ожидается при норме.

## Проверка (17.12 ~10:08 МСК)
- `timer=active`, `service=success`, `status_ts=2026-12-17T07:07:59+00:00`; `running=42 restarting=0 unhealthy=0`; `swap_used=646 070 272 B` из `8 589 926 400 B` (7.5%); `zswap=Y/zstd`; `qdisc=fq bbr=bbr`; `alerts=[]`, `errors=[]`.
- Страница: `page=yes`, `status=yes`, `status_json=ok`, `nginx_page=ok`, `nginx_status=ok running=42`; внешний `https://core.offlinenet.io/dispatcher.html` → 401 (под Access List, норма), `http_status` 401.
- Сборка портала: `67 pages`, тест `67 страниц в PAGES… JS — только dispatcher/inventory/scripts/tags`.

## Про swap-файл: практики и что теперь следим у нас
- **Штатные практики**: `swapon --show --bytes` / `/proc/swaps` (какие файлы/устройства, used, priority), `free -m`, `vmstat 1` (`si/so` — активный обмен), `pswpout/pswpin` в `/proc/vmstat` (накопительно + скорость), `/proc/pressure/memory` (PSI: реальное давление, а не просто занятость), `zswap` (/sys/module/zswap + debugfs: stored_pages/pool_total_size/written_back_pages), `vm.page-cluster` (0 при zswap/SSD), `smem`/cgroup v2 `memory.swap.current` по контейнерам; долгосрочно — `sar -W`, node_exporter/netdata/Zabbix, алерты по PSI+swap I/O; `systemd-oomd`/`earlyoom` — только с правилами (на Docker-хосте без правил опасно).
- **Порог у нас**: swap used > 6 ГиБ → warning; MEM PSI some avg60 > 5% → critical; рост pswpin/out и per-container swap видны в JSON/странице. Сброс/`swapoff` диспетчерская не делает; решение — по PSI и факту (на 17.12 swap 0.62 ГиБ, PSI MEM 0.02 — давление отсутствует).
- **Вывод по файлу подкачки**: 17.12 swap уменьшился с 3.87 до 0.62 ГиБ после пересоздания стеков (освободились старые страницы, без `swapoff`); zswap включён (zstd, pool 20%); следим `used/PSI/pswpin/out/zswap` и алертим при росте/давлении, а не по одному факту «swap занят».

## Осталось
- Ежедневный дайджест (05:00 МСК, нормализация логов 0 ИИ, история/графики) — Telegram-алерты уже внедрены (см. выше).
- Рассинхрон: портал выложен из workspace (не из main) — после PR/мержа штатная выкладка `scripts/deploy-tgbridge.sh --portal-only`; в `docs/portal/README.md` исключение JS обновлено.
- PR: **#955** (draft, --no-auto) — https://github.com/vdovets/Stratum/pull/955 ; ветка `chore/server-tuning-dispatcher-1`, worktree `.worktrees/server-tuning-dispatcher-1`; ревью/мерж — владелец (затронуты `infra/` и `scripts/deploy-*`).
