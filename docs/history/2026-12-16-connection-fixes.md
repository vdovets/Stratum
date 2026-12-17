# Журнал выкладки — правки связи DSH/PWA (2026-12-16)

## Что сделано
1. **NPM, `agents.offlinenet.io` (proxy host 6, `advanced_config`).**
   Для SSE `/plugins/events` подняты `proxy_read_timeout/proxy_send_timeout` до 3600 с, добавлен отдельный `location = /plugins/events` с `proxy_buffering off`, `proxy_cache off`, `proxy_http_version 1.1`. До правки Nginx резал поток раз в ~60–90 с (166 таймаутов за сутки, 1584 с 13.12).
   - Где видно: NPM → Proxy Hosts → agents.offlinenet.io → Advanced; `/data/logs/proxy-host-6_error.log` (после 20:17:37 UTC 16.12 новых `upstream timed out` на `/plugins/events` нет); `curl -N` через NPM держит SSE 75 с.
   - Бэкап/откат: `/data/npm-agents-sse-fix.backup.json` внутри контейнера `npm`; `node /tmp/npm-agents-sse-fix.cjs --rollback` там же (скрипт также в `/tmp` контейнера `dsh`).
2. **DSH heartbeat (профиль web).** В `/root/.dsh/profiles/web/cordis.patch.yml` добавлено `- id: typert-gateway / config: websocketHeartbeatIntervalMs: 10000` (было 2000 мс, разрыв после 2 пропусков ≈4–6 с; теперь терпимее к сетевым провалам).
   - Бэкап/откат: `cordis.patch.yml.bak-20261216-heartbeat`.
   - Действует после рестарта DSH (в 20:21–21:32 UTC рестарты были, конфиг подхвачен).
3. **DSH heap OOM (P0).** 20:21–21:32 UTC DSH 45 раз падал с `FATAL ERROR: Reached heap limit` (heap ~2048 МБ, `NODE_OPTIONS` не задан, лимита памяти нет, 46 перезапусков). Подготовлен и запущен отложенный stack update стека `dsh` (Portainer id 4): `NODE_OPTIONS: "--max-old-space-size=4096"`, `mem_limit: 6g` (сервис `dsh`).
   - Бэкап compose: `/workspace/.tmp/stack-dsh-backup/compose.yml`; новый: `compose-heap.yml`; откат — `node scripts/portainer-stack.mjs deploy dsh /workspace/.tmp/stack-dsh-backup/compose.yml`.
   - Применено 16.12 22:00:37 UTC: `dsh` пересоздан с `NODE_OPTIONS=--max-old-space-size=4096` и `mem_limit 6144 MiB`; после 6 часов — `RestartCount 0`, `FATAL ERROR` нет, RSS 1.9 ГБ.

## Проверка после heap-фикса
- `docker inspect dsh` → в `Config.Env` есть `NODE_OPTIONS=--max-old-space-size=4096`, `HostConfig.Memory` ≈ 6 ГиБ.
- `docker logs dsh --since ...` — нет новых `FATAL ERROR: Reached heap limit`; `RestartCount` не растёт.
- NPM error-лог: нет новых `connect() failed`/`upstream prematurely closed` после рестарта.
- Отчёт аудита: `docs/reports/2026-12-16-server-audit.md`.

Проверка 17.12 03:55 UTC: DSH StartedAt 2026-12-16T22:00:37Z, RestartCount 0 (было 46), лимит 6144 MiB, NODE_OPTIONS=--max-old-space-size=4096; в логах DSH 0 FATAL ERROR за 6 часов; NPM: 0 таймаутов `/plugins/events` и 0 WS-reset после 22:00 UTC; RSS 1.90 ГБ, loadavg 0.47.
