# Волна F — лимиты памяти/swap и CPU перенесены в compose/Portainer (2026-12-17)

Закрытие долга волны B: runtime-лимиты (`docker update`) больше не единственный источник — они внесены в live-compose стеков Portainer. Скрипт: `scripts/tune-wave-f-persist.mjs` (`--plan`, `--apply [stack]`, `--rollback-stack <stack>`).

## Что сделано
- **21 стек, 39 контейнеров** получили в compose `mem_limit` + `memswap_limit` (78 полей, ровно значения волны B); 5 фоновых сервисов получили `cpus`: `memory-index 3`, `stt 2`, `code 2`, `plane/worker 2`, `plane/beat-worker 1` (итого 83 поля). DSH (6g/12g), Ollama (3g/3g, cpus 4) не менялись.
- Стеки: beszel, spiral-site, stub, school, portal, x-ui, ingress, stratum-mcp, search-mcp, plane-hook, tgbridge-test, monitor, search, counter, code, stt, tgbridge, btc, infra, dsh, plane.
- **DSH-стек**: дописаны лимиты только `memory-index`, `laptop-proxy`, `spiral-gateway`; сам `dsh` в compose не менялся и **не перезапускался** (`StartedAt` 2026-12-16T22:00:37Z до/после). `npm`/`autoheal` и `plane` пересозданы штатно (NPM StartedAt 2026-12-17T06:50:49Z), Ollama не тронут.
- `portainer` (standalone, не в стеке) остаётся на runtime-таймере; остальные 39 — в compose.
- Защита: export текущего compose в бэкап → правка → `docker compose config --no-interpolate -q` на хосте (сверка списка сервисов) → deploy через Portainer API (env-переменные стека сохраняются) → ожидание running/healthy + проверка `HostConfig.Memory/MemorySwap/NanoCpus` каждого целевого контейнера → HTTP-проверка agents (401) и Plane (200). При сбое — авто-rollback стека старым compose.
- Откат на одном стеке протестирован: `stub` → старая версия (mem=0) → затем применён снова.

## Бэкап/состояние
- Бэкап compose: `/workspace/inbox/backups/2026-12-17T0648-persist/` (по стеку `compose.yml` — до, `compose.with-limits.yml` — после; содержит секреты live-стеков, режим 600, не коммитить).
- Отчёт: `.tmp/optimization/wave-f-2026-12-17T0648.json`; состояние: `.tmp/optimization/wave-f-state.json` (stamp `2026-12-17T0648`, applied 21, failed: нет).
- Проверено после: 42 running / 0 restarting / 0 unhealthy; `dsh` startup не менялся; agents 401, Plane 200; nginx -t OK.
- Проверено после: 42 running / 0 restarting / 0 unhealthy; `dsh` startup не менялся; agents 401, Plane 200; nginx -t OK; все 40 целей (вкл. portainer) сверены по `HostConfig.Memory/MemorySwap` — 0 расхождений.
- **Побочный полезный эффект:** пересоздание стеков освободило старые swap-страницы — swap used упал с 3.87 ГиБ до ~0.62 ГиБ (633 552 kB) **без `swapoff/swapon`**; MEM available ~4.6 ГиБ, PSI MEM avg60 0.02 — без давления.
## Побочный эффект и Волна G
Пересоздание стека `plane` сбросило runtime-настройки Valkey/RabbitMQ (Valkey снова `maxmemory=0/noeviction`, RabbitMQ watermark 0.4) — они восстановлены и теперь поддерживаются упрощённым таймером (волна G: только `portainer` + Valkey/RabbitMQ). При плановом пересоздании `plane` таймер вернёт их в течение ≤5 минут; при желании позже закрепить в compose (Valkey command/RabbitMQ config) отдельным шагом. ALTER SYSTEM Postgres/Timescale сохраняются (persistent).

## Откат
`node scripts/tune-wave-f-persist.mjs --rollback-stack <stack>` — вернуть compose из бэкапа (каждый стек отдельно; массы — цикл по стекам). Полный откат = пройти по applied в обратном порядке. Репозиторий `infra/<stack>/docker-compose.yml` в этой волне не синхронизировался с live (долг: repo/live drift, секреты в live plane/beszel); источник истины по лимитам сейчас — Portainer.
