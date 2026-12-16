# MCP-шлюз, чистка Gemini и подписанные стеки (16.12.2026)

## Что применено
- Стек `dsh` (Portainer stack 4, файл `/data/compose/4/docker-compose.yml`): добавлен сервис
  `spiral-gateway` (node:22-alpine, `proxy_net`, порт 8413 внутри сети, код
  `infra/spiral-home/gateway/index.mjs`, конфиг `/opt/stacks/dsh/spiral-gateway.config.json` 600);
  из env `dsh` и Portainer-стека убран `GEMINI_API_KEY`.
- Профиль `/opt/stacks/dsh/home/profiles/web/cordis.patch.yml`: 5 строк `mcp-yandex-*` и
  `mcp-search` заменены одной строкой `mcp-gateway` → `http://spiral-gateway:8413/mcp`;
  добавлен пресет `minimum` («Минимум»).
- Из копий `/opt/stacks/dsh/*.yml` и `/opt/stacks/tgbridge/docker-compose.yml` ключ Gemini убран
  (бэкапы `*.bak-2026-12-16`); в Portainer-стеке `tgbridge` ключа уже не было.

## Где видно
- `docker ps`: `spiral-gateway` (Up), `dsh` (Up), `memory-index` (Up), `dsh-laptop-proxy-1` (Up).
- `docker exec spiral-gateway node -e ...tools/list`: 3 инструмента (`mcp_servers`, `mcp_tools`, `mcp_call`).
- Профиль: `grep -c "http://spiral-gateway:8413/mcp\|id: preset-minimum"` → 2.
- Лог применения: `/srv/stratum/volume/inbox/backups/2026-12-16-dsh-gateway/apply.log`
  (`apply PUT 200`, `guard ok=1 H=1 GD=1 G=1`).

## Проверка и откат
- Замер: `node scripts/token-report.mjs --schema` в новой сессии; MCP-шлюз отдаёт 3 мета-инструмента
  (≈174 токена) вместо строк yandex/search; `plane` и `laptop` — отдельные плагины (`@stratum/dsh-plane-mcp`,
  `dsh-laptop-proxy`), не входят в gateway.
- Откат: `/srv/stratum/volume/inbox/backups/2026-12-16-dsh-gateway/rollback.sh` (вернёт compose, профиль,
  `GEMINI_API_KEY` в стек, удалит `spiral-gateway`; проверено первым прогоном 16.12).
- Ключ Gemini в Google AI Studio отзывает владелец (из стеков/env удалён).

## Дополнение v2 (16.12, 09:01 CET): Plane и laptop тоже в шлюзе

- `spiral-gateway` переведён на образ `stratum/dsh:0.2.2-rc.5-pwm2` (entrypoint `node /app/index.mjs ...`); смонтирован `/opt/stacks/dsh/secrets/plane.env:ro`.
- В `spiral-gateway.config.json` добавлен сервер `plane` (stdio: `uvx --from plane-mcp-server==0.3.7 plane-mcp-server stdio`, `PLANE_BASE_URL`, `PLANE_WORKSPACE_SLUG=stratum`) — 8 upstream-серверов (`yandex_*`, `search`, `laptop`, `plane`).
- В профиле отключены отдельные MCP-клиенты `plane-mcp` и `laptop-mcp` (`- id: ... disabled: true`) — их схемы больше не едут в каждом запросе; инструменты доступны через `mcp_servers/mcp_tools/mcp_call` шлюза.
- Лог v2: `apply2 PUT 200`, `guard ok=1 H=1 GD=1 G=1 PL=1`; в логе шлюза `(3 инструмента, серверов: 8)`; активный MCP-сервер в новой сессии — только `gateway`.
- Бэкап v2 и откат: `/srv/stratum/volume/inbox/backups/2026-12-16-dsh-gateway-v2/` (`rollback.sh`).

## Дополнение v3 (16.12, ~11:32 МСК): stratum-mcp через шлюз

- Причина ошибки `MCP credential templates require a credentials provider`: бандл `@stratum/dsh-stratum-mcp` использует `${credential:STRATUM_MCP_TOKEN}` + `expandTemplates: true`, а провайдер `credentials` в профиле не зарегистрирован.
- Оптимальное решение: инструменты stratum (`recent_signals`, `market_snapshot`) завернуть в `spiral-gateway` (сервер `stratum`: `https://mcp.offlinenet.io/mcp` + Bearer из `/opt/stacks/stratum-mcp/secrets/dsh.token`, хранится только в host-конфиге 600); отдельный клиент `stratum-mcp` отключён override `- id: stratum-mcp / disabled: true`. В шлюзе теперь 9 upstream-серверов.
- Первый прогон v3 откатился из-за ложной проверки `docker logs --tail=120` (видел старую ошибку до рестарта); исправлено на `docker logs --since <started_at>`; повторный прогон v3b запланирован и проверяется.

## v3b применено (16.12, 09:32 CET)

- Лог v3: первый прогон откатился из-за ложной проверки старых логов (`--tail=120`); в v3b проверка переведена на `docker logs --since <started_at>`.
- Итог v3b: `guard ok=1 H=1 GD=1 G=1 PL=1 ST=1 ERR=0`; ошибка `credential templates require a credentials provider` исчезла; `stratum-mcp` клиент отключён override’ом, его 2 инструмента идут через `spiral-gateway` (сервер `stratum`, всего 9 upstream-серверов).
- Профиль: 15 верхних блоков; активный MCP-сервер в новой сессии — только `gateway`.
