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
- Авторизация: `Bearer`, sha256-хеши клиентов в `tokens.json`, `timingSafeEqual`.
- Лимит 60/мин на клиента, ответ ≤ 256 КБ, тело ≤ 64 КБ.
- Аудит `/data/audit.jsonl`: `{ts, client, tool, args_hash, duration_ms, status}`.
- Health `GET /healthz` → 200 без данных.

Подробности, переменные и деплой — [infra/stratum-mcp/README.md](../infra/stratum-mcp/README.md).
Факт выкладки и откат — [stratum-mcp-deploy-log.md](stratum-mcp-deploy-log.md).

## 4. Проверки

```bash
cd infra/stratum-mcp && node --test        # 50 тестов
```

Локальный e2e 2026-12-06 (заглушка дашборда): `healthz` 200 без данных; без токена 401;
чужой 403; `initialize`/`tools/list`/`tools/call` отдают контракт; аудит пишет клиента
и хеш аргументов, без содержимого.

Живой замер задержек и проверка лимита — скрипт [scripts/mcp-loadtest.mjs](../scripts/mcp-loadtest.mjs)
и §9 ниже (прогон 2026-12-08: `tools/list` p95 16 мс, `healthz` p95 29 мс, лимит 429 на 61-м
запросе в минуту); тесты скрипта — `node --test scripts/mcp-loadtest.test.mjs`.

## 5. Бандл DSH

Готов в коде: [infra/dsh-stratum-mcp/](../infra/dsh-stratum-mcp/) — config-only
бандл (без Host/Client-кода), вставляет запись `@deepseek-ai/dsh-mcp-client`:
`serverName: stratum`, `transport: streamable-http`, `url: https://mcp.offlinenet.io/mcp`,
токен — `${credential:STRATUM_MCP_TOKEN}` при `expandTemplates: true` (resolved-значения
вычищаются из диагностики), `failOnStartupError: true`, `toolCallTimeoutMs: 30000`.
Заголовки в Plugin Manager — `locale/en.json` / `ru.json`, страница сведений —
`docs/DETAIL.md`, иконка `icon.svg`.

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
Автоматической отправки нет.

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
диагностика, а не часть сервиса). Только чтение: `GET /healthz` и `POST /mcp` с `tools/list`
(`tools/call` скрипт не вызывает — источник данных не нагружается).

```bash
# «дверь» моста без токена
node scripts/mcp-loadtest.mjs --health-only --health-requests 120 --health-concurrency 4

# оба конца моста: токен из файла 600 (в отчёт не попадает ни значение, ни хеш)
MCP_TOKEN_FILE=/tmp/mcp-token node scripts/mcp-loadtest.mjs --mcp-requests 55 --mcp-interval-ms 1100

# проверка самого лимита: 65 запросов подряд, ожидаем 429 после 60-го
MCP_TOKEN_FILE=/tmp/mcp-token node scripts/mcp-loadtest.mjs --allow-over-limit \
  --health-requests 1 --mcp-requests 65 --mcp-interval-ms 50
```

Ограничители встроены в скрипт: темп выше лимита (`--limit-per-min`, 60 по умолчанию) он
отказывается запускать без явного `--allow-over-limit`, а неизвестный флаг — ошибка, а не «молча».
Тесты — `node --test scripts/mcp-loadtest.test.mjs` (10): процентили, расписание, отказ при
превышении темпа, отсутствие токена в выводе.

Прогон 2026-12-08 22:26–22:29 МСК, клиент `dsh`, окно согласовано владельцем ("да" в backlog):

| Проверка | Запросов | Коды | p50 | p95 | max |
|---|---|---|---|---|---|
| `GET /healthz`, 4 параллельно | 120 | 200×120 | 6 мс | 29 мс | 220 мс |
| `POST /mcp tools/list`, интервал 1,1 с | 55 | 200×55 | 7 мс | 16 мс | 17 мс |
| Лимит: 65 запросов подряд | 65 | 200×60, 429×5 | 7 мс | 17 мс | 25 мс |

Что видно из цифр:

- протокол моста (`tools/list` — без источника данных) укладывается в p95 16–17 мс: узкое
  место — не MCP-слой, а сеть клиента;
- `healthz` p50 6–8 мс, p95 29–32 мс (второй прогон 22:29 — те же 120 запросов); в обоих
  прогонах ровно один запрос занял ~220–240 мс. Это единичный выброс, а не хвост: p95 не сдвинулся;
- лимит срабатывает ровно на 61-м запросе в окне (`200×60`, дальше `429`), и каждый отказ
  оставил строку `status: rate_limited` в `/data/audit.jsonl` — то есть лимит видно в аудите.

Ограничение замера: прогон шёл из контейнера `dsh` на том же сервере, то есть мерил
путь «контейнер → NPM → приложение». Внешний клиент (Perplexity, DSH с телефона) добавит
к этим числам сеть до сервера; поэтому p50/p95 здесь — нижняя граница, а не обещание
пользовательской задержки.

Отдельно: `--allow-over-limit` тратит ваш лимит на минуту — соседние вызовы того же токена
в это время получат `429`. Запускать только в окне и осознанно (для `dsh` это значит:
агент минуту не сможет дёргать `mcp__stratum__*`).

## 10. Откат

Portainer → Stacks → `stratum-mcp` → Remove; NPM-хост и Kuma-монитор — следом.
Код откатывается веткой `feat/stratum-mcp-7` (не влита). Токены — `scripts/tokens.mjs revoke`.
Скрипт нагрузочного теста откатывать не нужно: он ничего не меняет на сервере.
