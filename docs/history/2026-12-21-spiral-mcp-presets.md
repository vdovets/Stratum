# Spiral UI E6.14: тумблеры MCP-шлюза и пресет «Почта-Календарь» — 2026-12-21

## Что
- Шлюз `@stratum/spiral-home` (`infra/spiral-home/gateway/index.mjs`): внутренние админ-маршруты `GET /admin/servers` (список управляемых серверов `{name, enabled}`) и `POST /admin/servers` (`{server, enabled}`); переключать можно только серверы из конфига шлюза, неизвестный/не-boolean → 400. Выключенный сервер помечается «выключен» в `mcp_servers`/`mcp_tools`, `mcp_call` отвечает ошибкой; падение upstream не блокирует остальные. Секретов админ-маршруты не отдают.
- Spiral UI `0.10.5`: в «Твики» блок «MCP-серверы шлюза» — тумблеры только управляемых серверов (маршруты `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle`, прокси `infra/spiral-home/mcp-servers.mjs`). Подпись: выключение убирает инструменты сервера для новых вызовов, схема шлюза (3 мета-инструмента, 697 символов ≈174 токена; с префиксом ≈188) не меняется, prefix-кэш не сбрасывается; настройка живёт в памяти шлюза до его рестарта. Недоступный шлюз показывает ошибку и не ломает UI.
- Пресеты: добавлен `mail.patch.yml` — «Почта-Календарь» (`id: mail`, order 25, MCP-шлюз). Всего 5: `minimum` («Минимум»/«Без MCP»), `admin`, `mail`, `planner` (MCP), `developer` (без MCP). `scripts/dsh-profile-presets.mjs` ORDER, `presets/README.md`, `presets/catalog.json` обновлены; `preset-report --check` — 5.
- Перезапуск шлюза после обновления кода — `scripts/dsh-spiral-gateway-restart.sh` (обязательный бэкап старого `gateway-index.mjs` → `node --check` в контейнере → `docker restart spiral-gateway` → verify → авто-откат), проверка — `scripts/dsh-gateway-check.mjs [--admin]`.

## Где видно
- Spiral UI → «Твики» → «Пресеты» (пять пресетов, «Почта-Календарь») и «MCP-серверы шлюза».
- API: `/api/stratum-spiral-home/mcp-servers` (GET), `/api/stratum-spiral-home/mcp/toggle` (POST `{server, enabled}`).
- Шлюз: `GET/POST http://spiral-gateway:8413/admin/servers` (внутренний порт); MCP — тот же `/mcp`.

## Как проверить
- Тесты: `node --test infra/spiral-home/test/*.test.mjs` — 95/95; шлюз — 9/9 (`gateway.test.mjs`, `gateway.stdio.test.mjs`, `gateway-toggles.test.mjs`); `node --test infra/spiral-home/test/mcp-servers.test.mjs` — 3/3; `node --test scripts/dsh-spiral-gateway-restart.test.mjs` — 4/4; `node --test scripts/dsh-profile-presets.test.mjs scripts/preset-report.test.mjs` — 12/12.
- Живой замер: `node scripts/dsh-gateway-check.mjs --admin` → `gateway-check ok { tools: 3, servers: 9 }`; `node scripts/token-report.mjs --schema` в сессии с пресетом admin/mail/planner (3 мета-инструмента шлюза вместо прямых MCP-схем).

## Выкладка (после мержа PR; до неё live не менялся)
1. Бэкап старого `gateway/index.mjs` в `.cache/backups/<stamp>/gateway-index.mjs` ДО `git pull`; `git pull --ff-only`; `bash scripts/dsh-spiral-gateway-restart.sh --stamp <stamp> --verify-cmd "node /workspace/scripts/dsh-gateway-check.mjs --admin"`.
2. `node scripts/dsh-profile-presets.mjs --check` → `--apply` (бэкап профиля, появится `preset-mail`).
3. Бэкап Spiral 0.10.4 → рестарт DSH 0.10.5 скриптом `dsh-spiral-restart.sh` с verify.
4. Проверка API: `/state` 0.10.5; `/mcp-servers` отдаёт серверы; POST toggle `plane` off → `mcp_servers` показывает «выключен», on → ok (или временное выключение на тестовом сервере с возвратом); UI-блок «Твики → MCP-серверы шлюза».

## Откат
- Шлюз: `bash scripts/dsh-spiral-gateway-restart.sh --rollback <stamp>` (старый `gateway/index.mjs` + restart + проверка); Spiral UI — из бэкапа `.cache/backups/<stamp>/spiral-home` + рестарт DSH скриптом; профиль пресетов — `node scripts/dsh-profile-presets.mjs --rollback` (бэкап `*.bak-presets-*`).
