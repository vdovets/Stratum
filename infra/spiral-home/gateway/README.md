# MCP-шлюз Spiral UI

Один MCP-сервер для агента: **3 мета-инструмента** (mcp_servers, mcp_tools, mcp_call) вместо десятков схем Yandex 360 / Plane / search / laptop. Схема наружу — 697 символов (≈174 токена) против ~51 200 токенов MCP-схем — экономия ~50k токенов на каждом запросе.

Взято из `infra/laptop-proxy` (streamable HTTP + JSON-RPC + session-id) и обобщено на много серверов; модуль самодостаточный, лежит внутри Spiral UI и подключается блоком.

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

## Тумблеры управляемых серверов

Шлюз отдаёт только серверы из своего конфига (управляемые): `GET /admin/servers` →
`{ ok, servers: [{ name, enabled }] }`, `POST /admin/servers` с `{ server, enabled: boolean }`
включает/выключает сервер в памяти процесса шлюза (до рестарта шлюза). Неизвестный сервер
или не-boolean `enabled` → 400. Админ-маршруты живут на том же внутреннем порту 8413
(наружу не публикуется), секретов не отдают; схема MCP снаружи не меняется (те же 3
мета-инструмента), поэтому prefix-кэш не ломается. Выключенный сервер в `mcp_servers`
показывается как «выключен», `mcp_tools` не отдаёт его инструменты, `mcp_call` отвечает
понятной ошибкой; падение одного upstream не блокирует остальные. В Spiral UI — блок
«MCP-серверы шлюза» в «Твиках» с предупреждением, что настройка действует до рестарта шлюза.
