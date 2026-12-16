# MCP-шлюз Spiral Home

Один MCP-сервер для агента: **4 мета-инструмента** (mcp_servers, mcp_tools, mcp_call, mcp_status) вместо десятков схем Yandex 360 / Plane / search / laptop. Схема наружу — 1114 символов (≈280 токенов) против ~51 200 токенов MCP-схем — экономия ~50k токенов на каждом запросе.

Взято из `infra/laptop-proxy` (streamable HTTP + JSON-RPC + session-id) и обобщено на много серверов; модуль самодостаточный, лежит внутри Spiral Home и подключается блоком.

## Запуск

`node infra/spiral-home/gateway/index.mjs --config /path/gateway.config.json [--port 8413] [--host 127.0.0.1]`

Конфиг (секреты — только через env-подстановку, не в файле):

```json
{ "port": 8413, "host": "127.0.0.1", "servers": {
  "plane": { "url": "http://мcp-plane:.../mcp", "headers": { "authorization": "Bearer \${PLANE_TOKEN}" } },
  "yandex_disk": { "url": "http://.../mcp", "headers": { "authorization": "Bearer \${YANDEX_TOKEN}" } },
  "search": { "url": "http://search-mcp:8080/mcp" }
} }
```

## Включение в DSH (после PR, требует рестарта DSH — не из рабочей сессии)

1. В стеке `dsh` поднять сервис на модуле `/workspace/infra/spiral-home/gateway/index.mjs` (порт 8413, конфиг с URL/токенами upstream-серверов — те же, что сейчас в MCP-строках профиля).
2. В профиле заменить строки `dsh-mcp-client` для `plane`, `yandex_*`, `search`, `laptop` одной строкой → `http://spiral-gateway:8413/mcp` (можно пресетом).
3. Рестарт DSH — владельцем/оператором. Замер: `node scripts/token-report.mjs --schema` до/после (цель MCP ≤2k токенов).

## Тесты

`node --test infra/spiral-home/test/gateway.test.mjs` — 4 инструмента, схема <2000 символов, config/headers через env, каталог/фильтр/вызов/статус/неизвестный сервер/пустой конфиг.
