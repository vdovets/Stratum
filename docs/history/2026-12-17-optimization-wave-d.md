# Волна D — NPM keepalive_requests, персистентность runtime-настроек, Ollama (2026-12-17)

Применено: D1 — 05:47 UTC (08:47 MSK), D2 — 05:49 UTC (08:49 MSK).
Скрипты: `scripts/tune-wave-d.mjs` (D1), `scripts/tune-wave-d2-ollama.mjs` (D2).
Отчёты: `.tmp/optimization/wave-d-wave-d-20261217T054732Z.json`, `.tmp/optimization/wave-d2-wave-d2-20261217T054910Z.json`.
Бэкапы: `/root/stratum-opt-backup/wave-d-20261217T054732Z/` (D1), `/workspace/inbox/backups/wave-d2-20261217T054910Z-ollama/` (D2, файл `inbox/backups/...`).

## D1. NPM + персистентность runtime-настроек

### Что изменено
- **NPM** `/opt/stacks/infra/npm/data/nginx/custom/http_top.conf`: `keepalive_requests 10000;` (было по умолчанию 1000; `nginx -t` OK, `nginx -s reload`, без рестарта контейнера).
- **Хост-таймер** `stratum-opt-runtime.timer` (`OnBootSec=2min`, `OnUnitActiveSec=5min`) + `stratum-opt-runtime.service`:
  - `/usr/local/bin/stratum-opt-runtime.sh` каждые 5 минут и при загрузке проверяет 40 контейнеров из волны B и при отличии заново ставит `docker update --memory/--memory-swap` (если контейнер пересоздан без лимитов);
  - восстанавливает Valkey `maxmemory=200MB`, `maxmemory-policy=allkeys-lru` и RabbitMQ watermark `absolute 600MiB`, если контейнеры перезапускались;
  - журнал изменений: `/var/log/stratum-opt-runtime.log`;
  - таймер активен: `systemctl is-active stratum-opt-runtime.timer` → `active` (следующий запуск каждые 5 минут).
  - **Оговорка:** если лимиты позже будут внесены в compose, строки в этом скрипте нужно убрать (иначе таймер будет возвращать табличные значения).

### Замеры D1

| Метрика | До | После |
|---|---|---|
| MemAvailable | 6195 MiB | 6163 MiB |
| Swap used | 3889 MiB | 3889 MiB |
| Loadavg | 1.42 1.12 0.99 | 1.57 1.18 1.02 |
| Running / restarting / unhealthy | 42 / 0 / 0 | 42 / 0 / 0 |
| NPM `keepalive_requests` | не задан (дефолт 1000) | `keepalive_requests 10000` |
| `stratum-opt-runtime.timer` | inactive | active |
| tgbridge лимит | 1610612736/2415919104 | без изменений |
| Valkey | 209715200/allkeys-lru | без изменений |
| RabbitMQ | 0.6291 gb | без изменений |
| HTTP agents / Plane / SearXNG | 401 / 200 / 401 | 401 / 200 / 401 |
| SSE `/plugins/events` | 38406 байт/5 с | 38406 байт/5 с |

NPM и DSH не перезапускались (`StartedAt` не изменился). **Откат проверен:** `node scripts/tune-wave-d.mjs --rollback` убрал `http_top.conf` (keepalive вернулся к дефолту) и остановил/удалил таймер с юнитами/скриптом; лимиты и настройки очередей остались применёнными (их откат — `tune-wave-b.mjs --rollback` / `tune-wave-c.mjs --rollback`). После теста D1 применена финально.

## D2. Ollama: `OLLAMA_KEEP_ALIVE=2m`

- Текущий стек экспортирован в бэкап (`portainer-stack.mjs export ollama`), в рабочей копии `infra/ollama/docker-compose.yml` и в Portainer обновлено `OLLAMA_KEEP_ALIVE: 10m → 2m` (добавлен комментарий). `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`, `cpus: 4`, `mem_limit/memswap_limit: 3g` без изменений.
- `OLLAMA_FLASH_ATTENTION=1` **не включали**: на CPU-хосте совместимость/эффект не проверены — отдельным шагом.
- Валидация `docker compose config -q` на хосте — OK; deploy через Portainer (`ollama`, id 21) пересоздал контейнер (ожидаемо; `StartedAt` 05:49:19Z); тома моделей сохранены: `/api/tags` 200, 873 байта — столько же, сколько до; `OLLAMA_KEEP_ALIVE=2m`.
- Замеры: Ollama API 200 до/после; память контейнера 115 MiB → 114.7 MiB (модель выгружается после 2 мин простоя); HTTP agents 401 / Plane 200; SSE 38406 байт; running 42, restarting 0, unhealthy 0.
- **Откат проверен:** `--rollback` пересоздал стек из бэкапа (`OLLAMA_KEEP_ALIVE=10m`, API 200), затем D2 применена финально (2m). Команда отката: `node scripts/tune-wave-d2-ollama.mjs --rollback`.

## Что осталось из рекомендаций (D3/бэклог)

- **tgbridge 429:** в коде уже есть общий слой повторов `src/lib/deliver.js` (`deliverWithRetry`, `retryAfterSeconds`) и защита от 429 в `reconcile.js`/`notifications.js`/`alerts.js`; отдельный backoff-код в этой волне не добавляли — если 429 останутся частыми, добавить очередь ~1 msg/s на чат и метрику.
- **Kuma retries/interval:** мониторы Kuma не меняли (требует аккуратной правки SQLite/API Kuma); DSH-монитор по-прежнему с текущими параметрами.
- **swap 3.9 ГБ** всё ещё занят (`SwapUsed ≈ 3781–3890 MiB`; MemAvailable ~5.8–6.2 GiB): `swapoff -a && swapon -a` — только в тихое окно с контролем OOM; сейчас не выполняли.
- **NPM upstream keepalive** (кастомный upstream) — не делали; **лог-гигиена сканеров/prune образов** (45 шт.), **аудит-скрипт по таймеру**, **профилирование worker OOM DSH**, **`vm.overcommit_memory=1`** — в бэклоге.
- **Комментарии/подписи стеков и перенос лимитов в compose/PR**: справочник `docs/reports/2026-12-17-stacks-commented.md` готов; изменения `infra/ollama/docker-compose.yml` и новые скрипты `scripts/tune-wave-*.mjs` пока в рабочей копии (main) без PR — оформить отдельным PR/веткой.
- Полный бэкап от 17.12 (restic `220b4a9e` + внешняя копия + дампы) остаётся точкой восстановления; после волн A–D2 новые полные бэкапы не снимались (ночной таймер 03:30 CET работает).
