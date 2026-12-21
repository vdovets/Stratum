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

## Выкладка 21.12 (выполнено)
1. PR https://github.com/vdovets/Stratum/pull/1149 (squash `31929fb2`) влит. Бэкап старого `gateway/index.mjs` — `.cache/backups/20261221-spiral-gateway-0114/gateway-index.mjs` (коммит `df20186e`), бэкап Spiral 0.10.4 — `.cache/backups/20261221-spiral-home-0105/spiral-home`; `bash scripts/dsh-spiral-gateway-restart.sh --stamp 20261221-spiral-gateway-0114 --verify-cmd "node /workspace/scripts/dsh-gateway-check.mjs --admin"` → rc=0, статус `{"ok":true,"ts":"2026-12-21T15:30:06Z","stamp":"20261221-spiral-gateway-0114","restarts":1}`, лог: `gateway-check ok { tools: 3, servers: 9 }`.
2. `node scripts/dsh-profile-presets.mjs --apply` → записано, бэкап `/root/.dsh/profiles/web/cordis.patch.yml.bak-presets-2026-12-21T15-30-09`; `--check` → «актуально», 5 пресетов (minimum, admin, mail, planner, developer).
3. Рестарт DSH 0.10.5 скриптом `dsh-spiral-restart.sh` (stamp `20261221-spiral-home-0105`): статус `{"ok":true,"ts":"2026-12-21T15:32:01Z","version":"0.10.5","pub":"401"}`; `verify-spiral-0105.mjs` → `verify ok { spiral: '0.10.5', genuiSession: '0.1.0', tiers: [38475,57982,73417], presets: 5, gatewayServers: 9, gatewayTools: 3, rules: 30, skills: 14, tasks: 35, watchdog: 0 }`.
4. Проверка API: `/state` — 0.10.5, presets `[minimum,admin,mail,planner,developer]`; `/mcp-servers` — 9 серверов; `POST /mcp/toggle` `search` off → `mcp_servers` «search: выключен (управляемый сервер шлюза)», `mcp_call` — ошибка «сервер search выключен тумблером шлюза», затем on → `enabled:true` (не оставлен выключенным); `dsh-gateway-check.mjs --admin` — `gateway-check ok { tools: 3, servers: 9 }`; `token-report --schema` — 12 инструментов ≈3.9k токенов, MCP 0 (standard-сессия; в пресетах admin/mail/planner — 3 мета-инструмента шлюза ≈174 токена).

## Откат
- Шлюз: `bash scripts/dsh-spiral-gateway-restart.sh --rollback 20261221-spiral-gateway-0114` (старый `gateway/index.mjs` + restart + проверка); Spiral UI — из `.cache/backups/20261221-spiral-home-0105/spiral-home` + рестарт DSH скриптом; профиль пресетов — `node scripts/dsh-profile-presets.mjs --rollback` (бэкап `cordis.patch.yml.bak-presets-2026-12-21T15-30-09`).
