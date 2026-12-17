# Волна H — pids_limit для Node/служебных контейнеров (2026-12-17)

Второе мнение: `--pids-limit` 512–2048 для Node-контейнеров защищает от утечек процессов. Скрипт: `scripts/tune-wave-h-pids.mjs` (`--status|--apply|--rollback`), защита: export compose → бэкап → `docker compose config --no-interpolate -q` → deploy → проверка `HostConfig.PidsLimit`/running/health → авто-откат стека при сбое; DSH-контейнер не пересоздаётся (`StartedAt` сверяется).

## Что сделано
В live-compose Portainer добавлены `pids_limit`:
- tgbridge — 512; tgbridge-test — 512; npm — 1024; stratum-mcp — 512; search-mcp — 512;
- dsh-стек: spiral-gateway — 512, memory-index — 1024, laptop-proxy — 512 (сам `dsh` в compose не менялся и **не перезапускался**, `StartedAt` 2026-12-16T22:00:37Z);
- `dsh` — runtime `docker update --pids-limit 2048` (без compose, чтобы не пересоздавать контейнер сессии; после пересоздания DSH лимит не сохранится — долг: внести в compose при плановом рестарте DSH).

## Проверка
`tgbridge 512, tgbridge-test 512, npm 1024, stratum-mcp 512, search-mcp 512, spiral-gateway 512, dsh-laptop-proxy-1 512, memory-index 1024, dsh 2048`; 42 running / 0 restarting / 0 unhealthy; agents 401, Plane 200; DSH не перезапускался.
Бэкап: `/workspace/inbox/backups/2026-12-17T0707-pids/` (содержит секреты live-compose, 600, не коммитить); состояние `.tmp/optimization/wave-h-state.json`; отчёт `.tmp/optimization/wave-h-2026-12-17T0707.json`.
Первый прогон (stamp 0705) добавил всё, кроме laptop-proxy (ошибка ключа в карте — исправлено); повторный прогон 0707 добавил laptop-proxy, остальные стеки не пересоздавались (`added: []`). Полный откат всех стеков не запускался; механизм авто-отката стека при сбое встроен.

## Откат
`node scripts/tune-wave-h-pids.mjs --rollback` — вернуть compose из `2026-12-17T0707-pids` по стекам (пересоздаст 6 стеков; `dsh` runtime-pids 2048 останется — снять `docker update --pids-limit 0 dsh` вручную при необходимости).

## Что проверено и осознанно отложено
- **Лог-гигиена**: `docker image prune` не нужен (dangling-образов 0); журнал 275 МБ; в `/etc/docker/daemon.json` уже `json-file`, `max-size=10m`, `max-file=3`, `live-restore: true` — менять нечего. NPM-фильтр 404-сканеров — отдельной задачей.
- **NPM upstream keepalive**: не включён сейчас — конфиги NPM используют динамический `proxy_pass`, статический upstream требует переписывать каждый proxy-host; внутренний RTT мал (14–16 мс), выгода ниже риска. Кандидат на отдельную волну с замером.
- **CPUWeight/срезы**: не вводились — CPU простаивает (idle ~95%, PSI CPU низкий); жёсткие `cpus` уже добавлены фоновым в волне F (memory-index 3, stt 2, code 2, plane/worker 2, plane/beat-worker 1). `systemd-oomd` не включался.
- **Ollama cpus=4**: оставлено; снижать до 3 только если инференс начнёт мешать DSH (по факту жалоб/PSI).
- **Repo/live sync + PR**: live-compose Portainer — источник истины по лимитам; репозиторий `infra/<stack>/docker-compose.yml` не синхронизировался (секреты/дрейф). Изменения сессии (скрипты/доки/portal/dispatcher/ollama) в ветке `chore/server-tuning-dispatcher-1`, открыт draft **PR #955** https://github.com/vdovets/Stratum/pull/955 (--no-auto; мерж — владелец).
