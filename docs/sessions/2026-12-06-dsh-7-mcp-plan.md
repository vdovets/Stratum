---
topic: Развитие DSH 7 — MCP-мост: Perplexity/Comet ↔ DSH
branch: не зафиксирована
worktree: не зафиксировано
pr: —
status: архив
date: 2026-12-06
guards: не прогонялись
legacy: true
---
# Развитие DSH 7 — MCP-мост: Perplexity/Comet ↔ DSH
## Цель и контракт
Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.
## Проверки
Отдельно не зафиксированы; что запускалось — видно в архиве.
## Сомнения
нет
## Публикация
нет
## Дифф
см. архив ниже
приёмка: не проводилась (карточка до скелета)
Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.
## Архив (до скелета)
# Развитие DSH 7 — MCP-мост: Perplexity/Comet ↔ DSH

- Дата: 2026-12-06
- Статус: план и ТЗ для новой сессии, код не начат
- Следующая сессия: «Развитие DSH 7 — MCP-мост»
- Стартовый промт: [2026-12-06-dsh-7-mcp-start.md](2026-12-06-dsh-7-mcp-start.md)
- Связано: [research-inbox.md](../../projects/crypto/docs/research-inbox.md), [dsh-plugins.md](../dsh-plugins.md), [push.md](../push.md), [pwa-ios.md](../pwa-ios.md), [telegram-bridge.md](../telegram-bridge.md), [backlog.md](../backlog.md)

## 1. Что выяснено в этой сессии (решения)

1. **Perplexity Pro принимает внешние MCP-серверы.** Владелец подтвердил на своём аккаунте: 1С-ERP MCP подключён к Pro и работает. В UI: Settings → Connectors → Add custom connector; требуется HTTPS; авторизация — API key / OAuth / без ключа; транспорт Streamable HTTP или SSE. Comet использует те же коннекторы аккаунта.
2. **Comet — MCP-клиент, не сервер.** Наш MCP он сможет вызывать; сам в DSH не интегрируется.
3. **Share-ссылки Perplexity сервер не читает.** Проверено `curl` и штатным fetch: `403 Just a moment...` (Cloudflare challenge с IP датацентра). Обход не делаем. Мост «ссылка → бот → агент» невозможен.
4. **Экспорт работает.** Comet → «Резюмировать» → «Экспорт» Markdown/PDF → файл в Telegram → `/workspace/inbox` → агент читает. Проверено на видео про DSH: агент прочитал экспорт и сверил факты.
5. **DSH — MCP-клиент.** `@deepseek-ai/dsh-mcp-client` поддерживает stdio и streamable-http; инструменты видны как `mcp__<serverName>__<tool>`. MCP-сервером DSH не является (только SDK/ACP), и делать его сервером не будем.
6. **У владельца уже есть 1С-ERP MCP.** Его можно подключить к DSH как MCP-сервер — это отдельная задача после v0, не плагин.
7. **Ограничения телефона.** В Share Sheet iPhone нет расширения Telegram (проверено); PWA не умеет share_target на iOS; `/link` для PWA открывать только в Safari. Рабочий путь: «Копировать ссылку» → бот, либо починить расширение Telegram.
8. **DSH-факты (проверено 06.12):** версия `0.2.2-rc.5`; 45 релизов, все prerelease, стабильных 0; 291 305 звёзд, 36 562 форка; песочница ограничивает только файловые эффекты (сеть и процессы — нет); у нас `workspace-write`; выгрузка журнала сессий отключена.

## 2. Цель

Сделать **read-only MCP-сервер `stratum-mcp`** с нашими данными и подключить его к двум клиентам:

- **Perplexity/Comet** — человек в Comet спрашивает «что в журнале про ETF / какие сигналы BTC», получает ответ по нашим данным;
- **DSH** — агент вызывает те же инструменты как `mcp__stratum__*`.

Плюс — довести до ума **research inbox** (старая задача из бэклога): экспорт Comet и ссылки из Telegram попадают в журнал, проверяются и хранятся.

Это не «связка двух агентов». Это **общая read-only память** с токеном и аудитом.

```
Perplexity/Comet ──custom connector──▶  stratum-mcp (read-only)  ◀──mcp-client── DSH
        человек                         журнал/сигналы/снимок                    агент
```

## 3. Архитектура

### 3.1 Сервис `stratum-mcp`

- Node 24, отдельный стек в Portainer `stratum-mcp`.
- Транспорт: **streamable-http**, endpoint `POST /mcp`; health `GET /healthz`.
- HTTPS за NPM: `https://mcp.offlinenet.io` (домен уточнить) → сервис.
- **Авторизация:** `Authorization: Bearer <token>`, отдельный токен на клиента (`perplexity`, `dsh`), сравнение постоянное по времени, в конфиге только хеши. Отзыв одного не ломает другой.
- **Rate limit:** 60 запросов/мин на клиента, ответ не больше 256 КБ.
- **Аудит:** JSONL `{ts, client, tool, args_hash, duration_ms, status}`; без содержимого заметок; ротация.
- Источники v0: BTC-дашборд `GET /api/signals`, `GET /api/dashboard` (публичные данные). v1: research notes (Postgres или JSON — решить).
- Никакой записи, shell, файлов, сессий DSH, Яндекс 360, внутренних docs.

### 3.2 Инструменты

| Инструмент | Вход | Выход | Версия |
|---|---|---|---|
| `recent_signals` | `{limit?: 1..50}` | `{items:[{id, ts, source, text, tags?}], count, generated_at}` | v0 |
| `market_snapshot` | `{}` | `{price, funding, oi, dominance, updated_at, sources}` | v0 |
| `search_research` | `{query, tags?, limit?}` | `{items:[{id, title, summary, claims, tags, source_url, published_at}]}` | v1 |
| `get_research` | `{id}` | полная заметка без `raw_text` | v1 |
| `search_docs` | `{query}` | фрагменты docs | v2, **только DSH**, наружу не отдавать |

Правила:

- ошибки — JSON-RPC error без стектрейсов и путей;
- запись, удаление, запуск — **отсутствуют в списке инструментов**;
- если инструмент не нужен, он не регистрируется (меньше поверхность).

### 3.3 Подключение DSH

Config-only бандл `infra/dsh-stratum-mcp/` (без Host/Client кода):

```yaml
- insert:
    - id: stratum-mcp
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: stratum
        transport: streamable-http
        url: https://mcp.offlinenet.io/mcp
        headers:
          Authorization: !!js '`Bearer ${process.env.STRATUM_MCP_TOKEN}`'
        failOnStartupError: true
        toolCallTimeoutMs: 30000
```

Секрет — через credential-хранилище/`expandTemplates`, не текстом. Установка — `plugin_manager install_bundle`, по одному, с фиксацией версии. Проверка: `mcp__stratum__recent_signals`.

### 3.4 Подключение Perplexity

1. Settings → Connectors → Add custom connector.
2. Имя `stratum`, URL `https://mcp.offlinenet.io/mcp`, API key (токен `perplexity`), транспорт Streamable HTTP.
3. Проверка: в Comet спросить «покажи свежие сигналы BTC»; в аудите — вызов `recent_signals` от клиента `perplexity`.
4. В каталог плагинов не публикуем: это личный коннектор, не партнёрская карточка.

## 4. Research inbox (старая задача из бэклога)

В бэклоге: **[Crypto Project] Comet/Perplexity: research inbox (ссылка/текст → выжимка → журнал)**, без автоматизации браузера и скрапинга ([backlog.md](../backlog.md), [research-inbox.md](../../projects/crypto/docs/research-inbox.md)).

Что делаем:

1. **Приём экспорта Comet.** Бот уже сохраняет документы в `/workspace/inbox`; агент читает .md/.pdf, вытаскивает `source_url`, `summary`, `claims[]`, теги.
2. **Пометка источника:** `summary_source: perplexity`, `verified: false`; после нашей проверки — `verified: true` и `verified_by: stratum`.
3. **Ссылки из Telegram:** `/inbox <url>` → сервер сам забирает страницу/субтитры (только публичные), делает выжимку с таймкодами; `summary_source: stratum`.
4. **Хранение:** таблица `research_notes` (Postgres) или JSON v0; поля из research-inbox.md + `summary_source`, `verified`, `perplexity_url`.
5. **Нет `raw_text` из экспорта Perplexity** — только выжимка и claims. `raw_text` — только для наших загрузок, 12 месяцев.
6. **Поиск:** `search_research` поверх заметок; в v1.

## 5. Сценарии «ссылка / поделиться»: что автоматизируем

| Сценарий | Канал | Автоматизация |
|---|---|---|
| Comet «Поделиться сеансом» → ссылка → бот | HTTP | ❌ Cloudflare 403 с сервера; не обходим |
| Comet «Резюмировать» → «Экспорт» → файл → бот | файл | ✅ полуавтомат: бот сохраняет, агент разбирает и проверяет |
| Telegram: поделиться ссылкой с телефона | Share Sheet | ⚠️ расширения Telegram нет: копирование ссылки вручную; на десктопе работает |
| PWA share_target | iOS | ❌ не поддерживается; не рассчитываем |
| Deeplink `?session=<id>` из push | PWA | ✅ работает |
| `/link` для входа в PWA | Safari | ✅ только Safari; Comet/встроенный браузер не годятся |
| YouTube: наш транскрипт по ссылке | сервер | ✅ если есть публичные субтитры; иначе честный отказ |
| Perplexity → наши данные | MCP | ✅ автоматически, read-only |
| DSH → наши данные | MCP | ✅ автоматически, read-only |

Вывод: **ссылка сама по себе не автоматизируется** (Cloudflare + iOS), автоматизируется **приём файла/текста** и **MCP-вызовы**. Это и есть граница.

## 6. Безопасность и границы

- Read-only; ни одной write-операции через MCP.
- Perplexity не получает: сессии DSH, bash, файлы, Яндекс 360, внутренние docs, `raw_text`.
- Данные классифицированы: зелёные (публичные сигналы/снимок) — можно; жёлтые (наши research-заметки) — только с согласия владельца; красные (сессии, секреты, внутренние docs) — нельзя.
- Prompt injection: заметки могут содержать чужой текст; отдаём только наши выжимки/claims, помечаем как данные; инструменты не исполняют инструкции из результатов.
- Токены: хеши, ротация, отзыв; в чат/репозиторий не попадают; проверка `scripts/check-secrets.sh`.
- Аудит и rate limit — обязательны; healthcheck — без токена, но без данных.
- Cloudflare не обходим; ToS Perplexity соблюдаем; CDP-мосты не используем.
- Никаких сторонних плагинов в этой задаче; если понадобится SDK MCP — аудит пакета по нашему порядку.

## 7. Приёмка

- [ ] `curl https://mcp.offlinenet.io/healthz` → 200, без данных.
- [ ] MCP `initialize` + `tools/list` → ровно `recent_signals`, `market_snapshot`; write-инструментов нет.
- [ ] `tools/call recent_signals` → данные дашборда, `generated_at` свежий.
- [ ] Без токена → 401; после лимита → 429; чужой токен → 403.
- [ ] DSH: `mcp__stratum__recent_signals` вызывается, результат виден в сессии.
- [ ] Perplexity: коннектор добавлен; запрос «свежие сигналы BTC» возвращает наши данные; в аудите клиент `perplexity`.
- [ ] Аудит пишет строки, без содержимого заметок; ротация работает.
- [ ] Экспорт Comet (.md) проходит путь: файл → бот → `/workspace/inbox` → заметка с `summary_source: perplexity`, `verified: false`.
- [ ] `docs/` обновлены: эта план-заметка, `docs/dsh-plugins.md` (если бандл), реестр `ST-`, матрица recon, deploy-log.
- [ ] `scripts/check-secrets.sh` зелёный; в git нет токенов/URL с ключами.

## 8. План работ (оценка 4–5 дней агента)

1. **День 1.** Каркас сервиса: HTTP, MCP initialize/tools, auth, rate limit, аудит, health. Тесты.
2. **День 2.** `recent_signals` + `market_snapshot` поверх дашборда; контракты, ошибки, лимиты.
3. **День 3.** Стек в Portainer, NPM-маршрут, TLS, секреты, healthcheck; проверка снаружи.
4. **День 4.** DSH-бандл, установка, проверка `mcp__stratum__*`; аудит и откат.
5. **День 5.** Коннектор Perplexity, проверка вызова, аудит; документация, реестр, recon; приёмка.

Деплой — только после «да» владельца; бэкап и запись в deploy-log обязательны.

## 9. Что не делаем

- Автоматизацию Comet (CDP, Playwright, обход ToS).
- Чтение share-ссылок Perplexity с сервера (Cloudflare).
- DSH как MCP-сервер для других агентов.
- Write-инструменты из Perplexity.
- Установку сторонних плагинов из обзоров (dsh-find-plugin, dsh-context и т.п.) — отдельный аудит.
- Синхронизацию сессий между установками DSH — её нет.

## 10. Отдельная задача после v0 (снята 2026-12-07)

**1С-ERP MCP → DSH — отменено владельцем 2026-12-07.** Владелец убрал задачу
из плана: в работу её не берём, транспорт/авторизацию не выясняем, к DSH не
подключаем. Факты ниже — история решения, не действующий план.

~~Подключить существующий MCP для 1С (подключён к Perplexity) к DSH как
MCP-клиент: нужны транспорт (stdio/streamable-http), авторизация и доступность
с сервера. Если MCP публичный HTTPS — тот же путь, что у Perplexity; если
локальный — stdio/туннель. Это даёт агенту инструменты 1С без плагинов и без
Creator mode.~~

## 11. Открытые вопросы

- Домен: `mcp.offlinenet.io` или путь на существующем? NPM-маршрут и TLS.
- Хранение research-заметок: Postgres сразу или JSON v0? (дашборд сейчас на JSON).
- Токены: где хранить хеши (credential-хранилище/секрет-файл), как ротировать.
- Лимиты: 60/мин достаточно? Размер ответа?
- «Старое задание с box»: подтвердить, что речь о research inbox (принято в план) или о коннекторе Box.com — если второе, вынести отдельным пунктом.
- Нужен ли `search_docs` вообще (только DSH) или хватит обычных инструментов агента.
- Обновление DSH: остаёмся на `0.2.2-rc.5` до конца задачи; новые prerelease не ставим без отдельного решения.

## 12. Решения владельца 2026-12-06 (закрывают §11)

Сервис остаётся **универсальным**: `stratum-mcp` — это вход к данным Stratum, а BTC-дашборд — первый
источник. Имя сервиса и инструментов не привязано к BTC; новый источник — адаптер в `src/sources/`.

| Вопрос | Решение | Следствие |
|---|---|---|
| Домен | `mcp.offlinenet.io` | отдельный NPM-хост, TLS Let's Encrypt, без Authelia (доступ по Bearer-токену) |
| Хранилище research-заметок | JSON v0 | файл + схема заметки; Postgres — когда появится поиск по заметкам |
| Токены | секрет-файл на сервере + скрипт ротации | `/opt/stacks/stratum-mcp/secrets/tokens.json` (только хеши, 600), `scripts/tokens.mjs issue|revoke|list` |
| «Старое задание с box» | research inbox, не Box.com | отдельного пункта не заводим |

Лимиты оставляем 60/мин на клиента и 256 КБ на ответ (v0) — меняются переменными окружения без пересборки.
`search_docs` — v2, только DSH, решается после v1.

## 13. Статус реализации

- 2026-12-06: каркас `infra/stratum-mcp/` (HTTP + MCP + auth + лимит + аудит + health), 37 тестов,
  локальный e2e на заглушке дашборда — зелёный. Токены: `sha256`, отдельно на клиента.
- Следующее: деплой стека `stratum-mcp` и NPM-маршрут — только после «да» владельца; затем
  бандл DSH (`infra/dsh-stratum-mcp/`) и коннектор Perplexity.
- 2026-12-06: бандл DSH готов в коде (config-only, credential-ссылка, 5 тестов) — установка ждёт деплоя.

## 14. Уточнение 2026-12-07: модули, allow, второе мнение

Источник: [recap §12](2026-12-07-perplexity-session-recap.md) и [стартовый промт v2](2026-12-06-dsh-7-mcp-start.md).
Применяется **в этой же ветке** (`feat/stratum-mcp-7`, PR #130), второй сервер не создаётся.

| Пункт | Состояние |
|---|---|
| Модульная модель: ядро не знает про BTC, модуль `{id, version, tools, source}`, env `MODULES` | сделано; 48 тестов, `docs/stratum-mcp.md` §6 |
| Per-client `allow` в записи токена; отказ — `not_allowed` в аудите | сделано; `scripts/tokens.mjs issue <client> --allow ...` |
| Generic-инструмент: `market_snapshot` с опциональным `market` | сделано (сейчас `btc`) |
| Second-opinion: Markdown без секретов, отправляет владелец | `scripts/second-opinion.mjs`, 4 теста, §7 |
| Страница портала | после деплоя, отдельный PR (`PR-` в реестре) |
| DNS `mcp.offlinenet.io` → 82.23.177.216 | готово (recap §12.5); TLS/NPM/стек — P0 |

Долги (P0/P1/P2) — в [recap §8](2026-12-07-perplexity-session-recap.md): P0 — деплой, бандл,
коннектор; P1 — правило ссылок в `AGENTS.md`, Share Sheet, research inbox v1, 1С-MCP, аудит
плагинов; P2 — портал, тесты allowlist, нагрузка, ротация, бэкап, стоимость, UI аудита.
