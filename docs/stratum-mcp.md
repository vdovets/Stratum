# stratum-mcp: read-only MCP данных Stratum

- Дата: 2026-12-06
- Статус: **развёрнут** 2026-12-07 (стек 15, NPM host 15, сертификат 17); журнал — [stratum-mcp-deploy-log.md](stratum-mcp-deploy-log.md)
- Код: [infra/stratum-mcp/](../infra/stratum-mcp/), ТЗ: [sessions/2026-12-06-dsh-7-mcp-plan.md](sessions/2026-12-06-dsh-7-mcp-plan.md)
- Реестр: `ST-16`, домен `DM-15`, матрица `docs/recon/matrix.md`

Сервис — **универсальный**: вход к данным Stratum по MCP. BTC-дашборд — первый
источник (`src/sources/btc-dashboard.js`); research и docs добавятся адаптерами,
ядро и имена инструментов не меняются.

## 1. Что выяснено про MCP-адаптеры Perplexity (06.12.2026)

Help Center (`perplexity.ai/help-center/...`) с сервера отдаёт `403 Just a moment` —
Cloudflare, не обходим. Ниже — из API-документации (`docs.perplexity.ai`, читается
как `.md`) и вторичных обзоров; помечено, где источник вторичный.

- **Custom connector** (Профиль → Connectors → Add custom): только **remote** сервер
  по `https://`; транспорт **Streamable HTTP** (рекомендуется) или **SSE**;
  авторизация — **OAuth 2.0, API key или без авторизации** (Help Center, по обзорам
  MCP Tower/Virlo; API-раздел описывает API key и «None»).
- Коннектор работает в **поиске** (включается в Sources) и в **Computer** (агент).
- Agent API: `type: "mcp"` требует Streamable HTTP, `authorization` — токен в поле;
  custom connector хранит URL и токен на стороне Perplexity, приложение передаёт
  только `connector_id` (`docs.perplexity.ai/docs/agent-api/tools/connectors`).
- **Deferred discovery**: инструменты коннектора подгружаются «по требованию»;
  в Agent API нужен достаточный `max_steps`, иначе до вызова дело не дойдёт.
- **Плагин** = коннекторы + навыки. ZIP с `plugin.json`, `mcp.json` и
  `skills/<имя>/SKILL.md` — вариант А; вариант Б (наш рабочий) — просто
  «Add MCP connector» без ZIP.
- **Каталог Discover** — не self-serve: заявка-форма и ревью Perplexity.
  Личный коннектор в каталог не публикуем.
- **Описания инструментов попадают в контекст модели** — писать как описание данных,
  а не как инструкции (prompt injection — главная причина строгого ревью).
  Наши описания такие и есть.
- Troubleshooting Perplexity: частая причина «не работает» — callback URL для OAuth,
  нестандартные заголовки и формат токена. Наш вариант (статический `Bearer`) эти
  точки отказа снимает.
- Последняя версия спецификации MCP (ноябрь 2026) — `2026-07-28`; мы отвечаем
  версией клиента и умеем JSON и SSE.

Ссылки: [custom remote connectors](https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors) ·
[local and remote MCPs](https://www.perplexity.ai/help-center/en/articles/11502712-local-and-remote-mcps-for-perplexity) ·
[Agent API: MCP](https://docs.perplexity.ai/docs/agent-api/tools/mcp) ·
[Agent API: Connectors](https://docs.perplexity.ai/docs/agent-api/tools/connectors) ·
[обзор MCP Tower](https://mcptower.com/blog/perplexity-connectors-growth-channel).

### Два MCP-сервера у самого Perplexity (на 12.12.2026)

По «Навигатору по Perplexity» (12.12.2026; разбор — [perplexity-navigator.md](perplexity-navigator.md) §2.2):

- **Computer MCP** — `call_perplexity_computer` (запуск Computer из своего клиента, `incognito: true`
  делает запуск приватным) и `usage_get` (остаток использования; задач не запускает). Расход —
  кредиты вашего тарифа.
- **API MCP** — `https://api.perplexity.ai/mcp`; инструменты `perplexity_ask`, `perplexity_reason`,
  `perplexity_research`, `perplexity_context`; транспорт Streamable HTTP, вход по OAuth или API-ключу.
  **Тарифом не покрыт**: оплата по API-тарифам, при OAuth выбирается организация.

Наше направление — обратное: наш сервер подключён к Perplexity как custom connector (Perplexity
читает наши данные). Решение 05.12 «отдельный API-ключ не берём» не меняется: если понадобится
спрашивать Perplexity из DSH, это отдельное платное подключение и отдельное «да» владельца.

## 2. Сценарии (что открывается)

| Сценарий | Как | Статус |
|---|---|---|
| «Что в журнале по BTC» в Comet | коннектор `stratum` → `recent_signals` | после деплоя |
| «Цена/фандинг/OI сейчас» | `market_snapshot` | после деплоя |
| Computer делает задачу и по пути берёт наши цифры | коннектор + Sources | после деплоя |
| Модель знает, *когда* звать наши инструменты | плагин ZIP с `SKILL.md` (вариант А) | заготовка в `plugin/` |
| Автоматизация через Agent API | `type: "connector"` + `connector_id`, `max_steps` | когда понадобится |
| Агент DSH читает те же данные | бандл `infra/dsh-stratum-mcp` + `mcp__stratum__*` | готов в коде, install ждёт деплоя |
| Несколько клиентов, отзыв по одному | отдельные токены `perplexity`, `dsh` | готово в коде |

Не открывается (и не будем): чтение share-ссылок Perplexity с сервера (Cloudflare),
автоматизация Comet (CDP/Playwright, ToS), write-операции через MCP, многопользовательский
OAuth — на одного владельца достаточно API key.

## 3. Устройство

```
Perplexity/Comet ──custom connector──▶  mcp.offlinenet.io/mcp  ──▶ stratum-mcp
DSH ──dsh-mcp-client──────────────────▶  (Bearer, аудит, лимит)      │
                                                                      ├─ btc-dashboard:8099 /api/signals
                                                                      └─ btc-dashboard:8099 /api/dashboard
```

- Инструменты модуля `btc`: `recent_signals({limit?})`, `market_snapshot({market?})` — только чтение.
- Ответ: JSON по умолчанию; если клиент просит только `text/event-stream` — SSE.
- Авторизация: `Bearer`, sha256-хеши клиентов в `tokens.json`, `timingSafeEqual`; при ротации
  у клиента бывает два хеша (`hash` и `prev`) — пока окно не закрыто `confirm`.
- Лимит 60/мин на клиента, ответ ≤ 256 КБ, тело ≤ 64 КБ.
- Аудит `/data/audit.jsonl`: `{ts, client, tool, args_hash, duration_ms, status}`.
- Health `GET /healthz` → 200 без данных.

Подробности, переменные и деплой — [infra/stratum-mcp/README.md](../infra/stratum-mcp/README.md).
Факт выкладки и откат — [stratum-mcp-deploy-log.md](stratum-mcp-deploy-log.md).
Токены: выдача, окно ротации, таймер `stratum-token-rotation.timer` — [stratum-mcp-tokens.md](stratum-mcp-tokens.md).

## 4. Проверки

```bash
cd infra/stratum-mcp && node --test        # 50 тестов
```

Локальный e2e 2026-12-06 (заглушка дашборда): `healthz` 200 без данных; без токена 401;
чужой 403; `initialize`/`tools/list`/`tools/call` отдают контракт; аудит пишет клиента
и хеш аргументов, без содержимого.

Живой замер задержек и проверка лимита — скрипт [scripts/mcp-loadtest.mjs](../scripts/mcp-loadtest.mjs)
и §9 ниже (прогон 2026-12-08: `tools/list` p95 10–23 мс, `healthz` p95 61 мс, лимит 429 на 61-м
запросе в минуту); тесты скрипта — `node --test scripts/mcp-loadtest.test.mjs`.

## 5. Бандл DSH

Готов в коде: [infra/dsh-stratum-mcp/](../infra/dsh-stratum-mcp/) — config-only
бандл (без Host/Client-кода), вставляет запись `@deepseek-ai/dsh-mcp-client`:
`serverName: stratum`, `transport: streamable-http`, `url: https://mcp.offlinenet.io/mcp`,
токен — `${credential:STRATUM_MCP_TOKEN}` при `expandTemplates: true` (resolved-значения
вычищаются из диагностики), `failOnStartupError: true`, `toolCallTimeoutMs: 30000`.
Заголовки в Plugin Manager — `locale/en.json` / `ru.json`, страница сведений —
`DETAIL.md` в пакете, иконка `icon.svg`.

Проверка: `cd infra/dsh-stratum-mcp && node --test` — 5 тестов (манифест, патч без
литерального токена, локали, иконка, описание). Установка после деплоя:
`plugin_manager install_bundle /workspace/infra/dsh-stratum-mcp`; откат —
`plugin_manager remove_bundle @stratum/dsh-stratum-mcp` и перезапуск DSH.

## 6. Модули и per-client allow

Протокол, авторизация, лимит и аудит про BTC не знают; инструменты объявляет модуль
`{id, version, tools, source}`, а собирает их слой сборки (`server.js` + реестр).
Сейчас один модуль — `src/modules/btc.js`; включается env `MODULES=btc`, неизвестный или пустой
список роняет старт. В записи токена — `allow`: `"*"`, имя инструмента, id модуля или `btc.*`;
Perplexity ограничиваем минимумом (`recent_signals`), DSH получает `"*"`. Запрещённый вызов
для клиента выглядит как «неизвестный инструмент», в аудите пишется `not_allowed`.

`market_snapshot` принимает опциональный `market` (сейчас только `btc`) — это generic-capability,
а не хардкод биржи: следующий рынок/модуль добавляется отдельным решением.

## 7. Второе мнение (Perplexity как ревьюер)

`scripts/second-opinion.mjs` готовит Markdown для Perplexity без секретов: контекст, вопрос,
ограничения, что проверить, формат ответа. Секреты вычищаются по шаблонам (ключи, заголовки,
kv-пары) с пометкой «вычищено N». Отправку делает владелец; ответ возвращается экспортом в
`/workspace/inbox`, агент помечает `source: perplexity`, `verified: false` и сравнивает.
Автоматической отправки нет. Официальный автоматический путь существует — API MCP Perplexity
(`https://api.perplexity.ai/mcp`), но он платный сверх тарифа, поэтому по умолчанию не включён;
автоматизация Comet по-прежнему не используется ([perplexity-navigator.md](perplexity-navigator.md) §2.2).

Проверка: `node --test scripts/second-opinion.test.mjs` — 4 теста.

## 8. Быстрые коды (для Perplexity/Comet)

Короткие коды в вопросе — подсказка модели, какой инструмент звать и с какими
параметрами; данные всё равно идут только из MCP, коды не расширяют доступ.

| Код | Что зовёт |
|---|---|
| `#СИГНАЛЫ` / `#SIGNALS` | `recent_signals`, `limit: 10` |
| `#СИГНАЛЫ N` | `recent_signals`, `limit: N` (1..50) |
| `#СНИМОК` / `#SNAPSHOT` | `market_snapshot` |
| `#ИТОГ` / `#DIGEST` | оба инструмента + сводка с `generated_at`/`updated_at` |
| `#ЧТО НОВОГО` | `recent_signals`, `limit: 5` |

Реестр кодов живёт в навыке `infra/stratum-mcp/plugin/skills/stratum-journal/SKILL.md`
(вариант А — ZIP-плагин) и в этом разделе; при добавлении инструмента обновляются оба.
Коды не дают доступа к сессиям, файлам и docs — это граница сервиса.

## 9. Нагрузочный тест и лимит (2026-12-08)

Скрипт — [scripts/mcp-loadtest.mjs](../scripts/mcp-loadtest.mjs) (в `scripts/`, не в `infra/`: это
диагностика, а не часть сервиса). Только чтение: `GET /healthz` и `POST /mcp` с `tools/list`;
`tools/call` не вызывается, источник данных не нагружается. Аудит `tools/list` не пишется
(сервер пишет строки на `tools/call`, на отказы по allow и на 401/403/429), след остаётся
только от последнего прогона — проверки лимита.

Режимы `/mcp`: последовательный по расписанию (`--mcp-interval-ms`, темп ниже лимита) и
параллельный (`--mcp-concurrency N`) — короткая пачка внутри одного окна. Скрипт сам следит за
бюджетом клиента: пачка больше `--limit-per-min` (60) в одно окно не пускается, а если запросов
больше — интервал обязан уложиться в лимит. Выйти за бюджет можно только флагом
`--allow-over-limit` — это проверка 429, а не «нагрузка». Успех — это 2xx **и** правильное тело:
`{ok:true}` у `/healthz`, JSON-RPC-ответ с массивом `result.tools` (или SSE с ним) у `tools/list`;
код 200 с мусором в теле считается ошибкой.

Токен берётся из файла 600 (`--token-file`) или из переменной `MCP_TOKEN`; в командной строке
токен не передаётся (виден в `ps` и истории), в отчёт идёт только источник. Как подготовить файл
в контейнере агента — не печатая значение:

```bash
mkdir -p /tmp/dsh-secrets && chmod 700 /tmp/dsh-secrets
ssh -i ops/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216 \
  'sudo cat /opt/stacks/stratum-mcp/secrets/dsh.token' > /tmp/dsh-secrets/stratum-mcp-token
chmod 600 /tmp/dsh-secrets/stratum-mcp-token
```

После прогона файл удаляется (`rm -f /tmp/dsh-secrets/stratum-mcp-token`).

```bash
# 1. «дверь» моста без токена
node scripts/mcp-loadtest.mjs --health-only --health-requests 120 --health-concurrency 4

# 2. короткая параллельная пачка внутри окна (10 запросов из 60 разрешённых)
node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token \
  --health-requests 1 --mcp-requests 10 --mcp-concurrency 5

# 3. последовательно 55 запросов за ~60 с: темп ниже лимита
node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token \
  --health-requests 1 --mcp-requests 55 --mcp-interval-ms 1100

# 4. проверка самого лимита: 65 запросов подряд, ожидаем 429 после 60-го
node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token --allow-over-limit \
  --health-requests 1 --mcp-requests 65 --mcp-interval-ms 50
```

Между прогонами — пауза ≥ 60 с: лимит считает **фиксированное окно** на клиента
(`src/ratelimit.js`), и прогон, начатый сразу после предыдущего, получит 429 раньше ожидаемого.
Прогон 4 (флаг `--allow-over-limit`) завершается кодом 1: 429 он считает ошибкой — так и задумано.

Тесты скрипта — `node --test scripts/mcp-loadtest.test.mjs` (13): процентили, расписание и пул,
валидаторы тела, отказ при выходе за бюджет, приоритет `--token-file` над окружением,
отсутствие значения токена в выводе. В CI они подключены шагом в job `plugins`
(`plugins-ci.yml`), поэтому регрессия в бюджете или в валидаторе тела ловится до мержа.

Прогон 2026-12-08, 22:31–22:35 МСК, клиент `dsh`, по «да» владельца 2026-12-08
(строка P2 в [backlog](backlog.md)); из контейнера `dsh` на том же сервере:

| Проверка | Запросов | Коды | p50 | p95 | max |
|---|---|---|---|---|---|
| `GET /healthz`, 4 параллельно | 120 | 200×120 | 7 мс | 61 мс | 292 мс |
| `POST /mcp tools/list`, параллельно 5 | 10 | 200×10 | 13 мс | 22 мс | 22 мс |
| `POST /mcp tools/list`, интервал 1,1 с | 55 | 200×55 | 7 мс | 23 мс | 27 мс |
| Лимит: 65 запросов подряд, интервал 50 мс | 65 | 200×60, **429×5** | 6 мс | 10 мс | 26 мс |

Процентили считаются **только по успешным** ответам: в строке «Лимит» 5 отказов в p50/p95 не входят,
они видны в колонке кодов (и в счётчике ошибок при запуске скрипта).

Что видно из цифр:

- MCP-слой быстрый: `tools/list` держится в p50 7–13 мс, p95 10–23 мс и последовательно,
  и параллельно по 5 — деградации под одновременными запросами в этих пределах не видно;
- `/healthz` на 120 запросах: p50 7 мс, p95 61 мс, max 292 мс — хвост есть, и он заметно
  длиннее, чем на `/mcp`. Это «дверь» моста (NPM + приложение), и она шумнее: в замере
  того же дня, до добавления параллельной пачки, p95 был 29–32 мс, то есть хвост плавает
  от прогона к прогону;
- лимит срабатывает ровно на 61-м запросе в окне (`200×60`, дальше `429`), и каждый отказ
  оставил строку `status: rate_limited` в `/data/audit.jsonl` — лимит видно в аудите;
- сравнивать эти числа с «задержкой Perplexity» нельзя: мерился путь «контейнер → NPM →
  приложение» на том же сервере. Внешний клиент добавит к ним свою сеть, поэтому p50/p95
  здесь — нижняя граница, а не обещание пользовательской задержки.

Отдельно: `--allow-over-limit` тратит окно клиента на минуту — соседние вызовы того же токена
в это время получат `429`. Запускать только в окне и осознанно (для `dsh` это значит:
агент минуту не сможет дёргать `mcp__stratum__*`).

## 10. Откат

Portainer → Stacks → `stratum-mcp` → Remove; NPM-хост и Kuma-монитор — следом.
Код откатывается веткой `feat/stratum-mcp-7` (не влита). Токены — `scripts/tokens.mjs revoke`.
Скрипт нагрузочного теста откатывать не нужно: он не меняет ни данные сервиса, ни его конфиг
(кроме строк аудита о собственных отказах 429).
