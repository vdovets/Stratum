# stratum-mcp — read-only MCP для данных Stratum

Один MCP-сервер, к которому подключаются **любые** MCP-клиенты: Perplexity/Comet
(custom connector) и сам DSH (`@deepseek-ai/dsh-mcp-client`). Сервис отдаёт только
чтение: журнал сигналов и снимок рынка. Записи, удаления, запуска и доступа
к файлам/сессиям/Яндекс 360 здесь нет и не будет.

```
Perplexity/Comet ──custom connector──▶  stratum-mcp (read-only)  ◀──mcp-client── DSH
        человек                          сигналы/снимок                   агент
```

## Почему «стратум», а не «btc»

BTC-дашборд — **первый источник**, а не назначение сервиса. Инструменты называются
по данным (`recent_signals`, `market_snapshot`), а не по сервису-поставщику;
источник подключается адаптером в `src/sources/`. Дальше так же добавляются
research-заметки (`search_research`, `get_research`, v1) и наши docs
(`search_docs`, v2, только DSH): ядро и контракт клиентов не меняются.

| Слой | Файл | Ответственность |
|---|---|---|
| HTTP | `src/app.js` | `/healthz`, `/mcp`, коды 401/403/429/413 |
| MCP | `src/mcp.js` | JSON-RPC 2.0: initialize, tools/list, tools/call |
| Источник | `src/sources/btc-dashboard.js` | `/api/signals`, `/api/dashboard` → контракт инструментов |
| Авторизация | `src/auth.js` | Bearer, sha256-хеши клиентов, сравнение постоянное по времени |
| Лимит | `src/ratelimit.js` | 60 запросов/мин на клиента |
| Аудит | `src/audit.js` | JSONL, ротация, без содержимого заметок |

## Инструменты (v0)

| Инструмент | Вход | Выход |
|---|---|---|
| `recent_signals` | `{limit?: 1..50}` (по умолчанию 20) | `{items:[{id, ts, source, text, tags}], count, generated_at}` |
| `market_snapshot` | `{market?: "btc"}` | `{price:{last, change24hPct, high24h, low24h}, funding:{annualizedPct, basisPct}, oi:{usd, change24hPct}, dominance:{btcPct}, updated_at, sources}` |

Правила: неизвестный инструмент → JSON-RPC `-32602`; ошибка источника → результат
с `isError: true` и короткой причиной (без стектрейсов и путей); ответ обрезается
по `MAX_RESPONSE_BYTES` (по умолчанию 256 КБ). Схемы объявляют `additionalProperties: false`,
а сервер не читает незнакомые аргументы: клиент, валидирующий схему, их и не пришлёт.

Транспорт: `POST /mcp` с ответом JSON; если клиент в `Accept` просит только
`text/event-stream` — отвечаем SSE (`event: message`). Подробности о коннекторах
Perplexity и сценариях — [docs/stratum-mcp.md](../../docs/stratum-mcp.md).

В `plugin/` лежит заготовка варианта А (ZIP с `plugin.json`, `mcp.json` и навыком
`stratum-journal`): она подсказывает модели, *когда* звать наши инструменты.
Рабочий путь для одного владельца — вариант Б (Add MCP connector + API key).

## Модули и доступ клиентов

- **Ядро** (протокол, auth, аудит, лимит) про рынки не знает: инструменты объявляет
  модуль `{id, version, tools, source}`; BTC-дашборд — первый модуль (`src/modules/btc.js`).
- Включение — env `MODULES=btc`; неизвестный или пустой список роняет старт, а не тихо
  отдаёт пустой набор.
- В записи токена — `allow`: `"*"`, имя инструмента, id модуля или `btc.*`.
  Perplexity можно ограничить одним `recent_signals`, DSH — `recent_signals` и `market_snapshot`. Запрещённый вызов
  выглядит для клиента как «неизвестный инструмент», в аудите — `not_allowed`.
- Новый модуль — отдельным решением, не «заодно».

## Авторизация и токены

- `Authorization: Bearer <token>`, отдельный токен на клиента (`perplexity`, `dsh`).
- В `tokens.json` только sha256-хеши; сравнение — `timingSafeEqual` по всем клиентам.
- В записи клиента — `allow` (инструменты, модули, `btc.*`); строка вместо объекта = полный доступ.
- Нет токена → 401, чужой → 403, лимит → 429, тело больше `MAX_REQUEST_BYTES` → 413.
- Выдача и отзыв:

```bash
node infra/stratum-mcp/scripts/tokens.mjs issue perplexity --allow recent_signals
node infra/stratum-mcp/scripts/tokens.mjs issue dsh --allow "*"
node infra/stratum-mcp/scripts/tokens.mjs allow dsh --allow recent_signals,market_snapshot # сузить allow без смены токена
node infra/stratum-mcp/scripts/tokens.mjs rotate dsh      # окно: новый токен + prev
node infra/stratum-mcp/scripts/tokens.mjs confirm dsh     # окно закрыто, старый отозван
node infra/stratum-mcp/scripts/tokens.mjs revoke perplexity
node infra/stratum-mcp/scripts/tokens.mjs list
```

Ротация по расписанию — `rotate/` (таймер `stratum-token-rotation.timer`),
политика — [docs/stratum-mcp-tokens.md](../../docs/stratum-mcp-tokens.md). `tokens.json` перечитывается
на лету: перезапуск после ротации не нужен.

Плейнтекст появляется только в `secrets/<client>.token` (600) — его вставляют в
коннектор/бандл и удаляют. В чат, git и логи токен не попадает.

## Аудит

`/data/audit.jsonl`, по строке на событие:
`{ts, client, tool, args_hash, duration_ms, status}`; `status` — `ok`, `error`,
`unknown_tool`, `not_allowed`, `auth_missing`, `auth_denied`, `rate_limited`. Содержимое
заметок и аргументов не пишется — только `args_hash` (16 hex от sha256).
Ротация по 20 МБ, хранится 5 файлов.
Аудит входит в ночной restic (каталог `/opt/stacks`); отдельная проверка восстановления —
`infra/backup/check-stratum-data.sh` (порядок и нормы — [docs/backup-checks.md](../../docs/backup-checks.md)).

## Переменные окружения

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `PORT` | `8090` | порт внутри контейнера |
| `BTC_DASHBOARD_URL` | `http://btc-dashboard:8099` | источник v0 внутри `proxy_net` |
| `TOKENS_FILE` | `/run/secrets/tokens.json` | хеши клиентов |
| `AUDIT_FILE` | `/data/audit.jsonl` | журнал вызовов |
| `RATE_LIMIT` / `RATE_WINDOW_MS` | `60` / `60000` | лимит на клиента |
| `MAX_RESPONSE_BYTES` | `262144` | потолок ответа инструмента |
| `MODULES` | `btc` | включённые модули, через запятую |
| `MAX_REQUEST_BYTES` | `65536` | потолок тела запроса (413) |
| `AUDIT_MAX_BYTES` / `AUDIT_KEEP` | `20971520` / `5` | размер файла аудита и число ротаций |
| `SOURCE_TIMEOUT_MS` / `SOURCE_CACHE_MS` | `5000` / `10000` | таймаут и кэш источника |

## Развёртывание (после «да» владельца)

1. Каталоги на сервере: `/srv/stratum/volume/infra/stratum-mcp` (код, только чтение),
   `/opt/stacks/stratum-mcp/{data,secrets}`; `data` — 1000:1000, `secrets` — 1000:1000 (600).
2. `node scripts/tokens.mjs issue dsh` и `... issue perplexity` — токены в коннектор.
3. Portainer → Stacks → Add stack `stratum-mcp` → вставить `docker-compose.yml` → Deploy.
4. NPM → Proxy Host `mcp.offlinenet.io` → `stratum-mcp:8090`, TLS Let's Encrypt,
   без Authelia (доступ закрыт токеном MCP, а не браузерным логином).
5. Kuma: `GET https://mcp.offlinenet.io/healthz` (ожидается 200).
6. DSH: бандл `infra/dsh-stratum-mcp/`, токен через credential-хранилище.

## Проверки

```bash
cd infra/stratum-mcp && node --test          # 50 тестов, сеть не нужна
curl -s https://mcp.offlinenet.io/healthz    # {"ok":true,...} без данных
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://mcp.offlinenet.io/mcp   # 401
curl -s -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' https://mcp.offlinenet.io/mcp
```

Живые задержки и лимит (из корня репозитория; данные сервиса не меняются, аудит пишет только отказы 429):

```bash
node scripts/mcp-loadtest.mjs --health-only --health-requests 120
node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token --mcp-requests 10 --mcp-concurrency 5
node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token --mcp-requests 55 --mcp-interval-ms 1100
node --test scripts/mcp-loadtest.test.mjs    # тесты самого скрипта (13)
```

Цифры последнего прогона и ограничения замера — [docs/stratum-mcp.md](../../docs/stratum-mcp.md) §9.

## Откат

Portainer → Stacks → `stratum-mcp` → Remove (без Prune). NPM-хост и Kuma-монитор
удалить следом; аудит в `/opt/stacks/stratum-mcp/data` сохранить. Токены
отзываются `scripts/tokens.mjs revoke <client>`.

## Границы

- Только чтение; write-инструментов нет по построению.
- Perplexity не получает: `raw_text`, внутренние docs, сессии DSH, секреты.
- Share-ссылки Perplexity с сервера не читаем (Cloudflare 403), Comet не
  автоматизируем (ни CDP, ни Playwright).
- Домен `mcp.offlinenet.io` — решение владельца 2026-12-06.
