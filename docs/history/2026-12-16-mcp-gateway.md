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
