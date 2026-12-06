# Perplexity Pro + Comet: итог сессии и что взяли в разработку

- Дата: 2026-12-06/07
- Статус: сессия завершается, сводка для передачи в ветку разработки
- Тема: что можно получить из Perplexity Pro + Comet (мобильный и десктопный), плагинов, расширений, MCP и связки с Telegram/PWA
- Связано: [план MCP-моста](2026-12-06-dsh-7-mcp-plan.md), [стартовый промт](2026-12-06-dsh-7-mcp-start.md), [stratum-mcp.md (ветка)](https://github.com/vdovets/Stratum/blob/feat/stratum-mcp-7/docs/stratum-mcp.md), PR #130
- Ветка разработки: `feat/stratum-mcp-7` (PR #130) — сервер и DSH-бандл уже в коде

## 1. Цель

Собрать максимум знаний и сценариев из экосистемы Perplexity (Pro, Comet, мобильные и десктопные приложения, плагины, расширения, MCP) и выбрать то, что реально полезно нашему контуру: DSH на сервере + Telegram-бот + PWA на iPhone. Не «подключить всё», а провести границу: что автоматизируется, что остаётся ручным, что опасно.

## 2. Что изучили

| Область | Что выяснили |
|---|---|
| Comet desktop | Chromium-браузер, встроенный ассистент, вкладки, агентные действия; есть Windows/macOS |
| Comet mobile | iPhone/Android; запросы синхронизируются; push нашего агента там не работает — только PWA с домашнего экрана |
| Perplexity Pro | подписка на веб/Comet, **не API**; веб-сессия с серверного IP блокируется Cloudflare |
| Custom MCP connectors | работают на Pro (подтверждено 1С-ERP MCP): HTTPS, API key / OAuth / без ключа, Streamable HTTP или SSE |
| MCP-адаптер Perplexity | коннектор работает в поиске (Sources) и Computer; deferred discovery; Agent API — `connector_id` + `max_steps`; каталог Discover — не self-serve |
| Плагины Perplexity | коннекторы + навыки; ZIP с `plugin.json`, `mcp.json`, `skills/<имя>/SKILL.md`; личный коннектор в каталог не публикуем |
| Расширение Perplexity для Chrome | Computer управляет вашим Chrome/Edge/Brave/Arc с вашими логинами; разрешения по сайтам; Safari/Firefox нет; в Comet не нужно |
| Comet extensions | Chrome Web Store, кроме меняющих новую вкладку; на мобильном Chrome-расширений нет |
| Portable Computer | локальный Perplexity на своём железе (DGX Spark, RTX, AMD AI Max), Windows; без облачных кредитов |
| HARPA AI | расширение-агент для Chromium: workflow, расписание, свои ключи, локальные модели, MCP в Teams |
| Sider | расширение-сайдбар: мультимодельный чат, агент Hand, правка сайтов Code, Capture/Wisebase |
| Linux snap `perplexity-desktop` | неофициальная веб-обёртка Perplexity, не Comet |
| iOS | в Share Sheet нет расширения Telegram; PWA share_target нет; `/link` — только Safari; push — только PWA |
| DSH | 0.2.2-rc.5, только prerelease; песочница ограничивает только файлы; сессии локальны и не синхронизируются; MCP-клиент |
| Плагины DSH | рынок шумный; кандидаты и отказы — в приложении к стартовому промту |

## 3. Что отобрали

| Решение | Что именно | Зачем |
|---|---|---|
| **stratum-mcp** | read-only MCP-сервер, `POST /mcp`, `GET /healthz`, Bearer-токен на клиента, аудит, лимит | общая память для Perplexity и DSH |
| **Инструменты v0** | `recent_signals`, `market_snapshot` | первые данные — публичные, безопасно проверить путь |
| **Источник** | BTC-дашборд (`/api/signals`, `/api/dashboard`) через адаптер | сервис универсален, BTC — первый источник |
| **DSH-бандл** | config-only `@deepseek-ai/dsh-mcp-client`, `serverName: stratum`, credential-ссылка | агент видит `mcp__stratum__*` |
| **Perplexity** | custom connector: URL, API key, Streamable HTTP | человек в Comet спрашивает по нашим данным |
| **Research inbox** | экспорт Comet (.md/.pdf) → бот → `/workspace/inbox` → заметка; `/inbox <url>` — наш fetch | закрывает старую задачу из бэклога |
| **Пометки источника** | `summary_source: perplexity`, `verified: false`; после проверки — `verified: true` | не путать чужой пересказ с нашим |
| **1С-ERP MCP → DSH** | отдельная задача после v0: подключить существующий MCP как клиент | инструменты 1С без плагинов |
| **UX бота** | ссылки активны, файлы — кнопкой «📎 имя» | «нажал и получил» вместо `/file` |
| **Правила** | файл — кнопкой (внедрено); ссылка — активная, мёртвых путей нет (долг P1) | глобально для DSH и бота |

### Как это работает

```
Perplexity/Comet ──custom connector──▶  mcp.offlinenet.io/mcp ──▶ stratum-mcp
DSH ──dsh-mcp-client──────────────────▶  (Bearer, аудит, лимит)   ├─ btc-dashboard /api/signals
                                                                   └─ btc-dashboard /api/dashboard

Comet «Резюмировать» → «Экспорт» → Telegram → /workspace/inbox → агент разбирает и проверяет
Telegram /inbox <url> → сервер сам забирает публичный текст/субтитры → заметка
```

### Сценарии

| Сценарий | Канал | Статус |
|---|---|---|
| «Что в журнале по BTC / сигналы» в Comet | MCP | после деплоя |
| Цена/фандинг/OI сейчас | MCP | после деплоя |
| Computer делает задачу и берёт наши цифры | MCP | после деплоя |
| Агент DSH читает те же данные | MCP | бандл готов, ждёт деплоя |
| Comet-экспорт → журнал | файл | полуавтомат, после inbox |
| Ссылка из Telegram → наша выжимка | `/inbox` | v1 |
| 1С-инструменты у агента | MCP | отдельная задача |
| Share-ссылка Perplexity → агент | HTTP | ❌ Cloudflare 403 |
| Автоматизация Comet | CDP | ❌ ToS/хрупко |
| Write через MCP | — | ❌ не даём |

## 4. Что уже сделано

- **PR #126** — план и стартовый промт (влито).
- **PR #127** — активные ссылки и кнопки «скачать» в Telegram; **PR #128** — запись деплоя; бот 1.8.0 задеплоен, `/health` ok.
- **PR #130** (`feat/stratum-mcp-7`) — сервер `infra/stratum-mcp/` (HTTP + MCP + auth + лимит + аудит + health; 40 тестов), DSH-бандл `infra/dsh-stratum-mcp/` (5 тестов), `docs/stratum-mcp.md`, решения §12–13 в плане.
- **Решения, закрытые в ветке:** домен `mcp.offlinenet.io`; research-заметки — JSON v0; токены — секрет-файл + `scripts/tokens.mjs`; «старое задание с box» = research inbox, не Box.com; лимиты 60/мин и 256 КБ; `search_docs` — v2.
- **Деплой не сделан:** ждёт «да» владельца. Установка бандла и коннектор Perplexity — после деплоя.

## 5. Что отбросили

- **Автоматизацию Comet** (CDP/Playwright) — ToS, хрупко, обход защит.
- **Чтение share-ссылок Perplexity с сервера** — Cloudflare 403; не обходим.
- **DSH как MCP-сервер** для других агентов — обход аудита и подтверждений.
- **Write-инструменты через MCP** — любая страница могла бы писать в журнал без подтверждения.
- **Сторонние плагины из обзоров** — `dsh-pocket`, `dsh-im`, `dsh-remote`, `dsh-our-free-model`, `dsh-Go`, `dsh-desktop`, `sandbase-skills`, `dsh-reverse-skill` и т.п.: дубли, прокси, пачки промптов без аудита.
- **Portable Computer / локальное железо** — пока не нужно: сервер + API дешевле; вернуться, если приватность станет жёстким требованием.
- **HARPA / Sider / расширение Perplexity / Linux snap** — потребительские инструменты, не часть контура; максимум — личный ресёрч в отдельном профиле.
- **PWA share_target и Telegram share extension** — на iOS не работают; принят путь «копировать ссылку → бот».

## 6. Проверка логики и архитектуры

**Сильное:**
- read-only и отсутствие write-инструментов — главная граница;
- отдельный токен на клиента, хеши, `timingSafeEqual`, отзыв;
- аудит без содержимого заметок; лимит и размер ответа;
- адаптеры источников: новый источник не меняет ядро и имена инструментов;
- DSH-бандл config-only, credential-ссылка, `failOnStartupError`;
- тесты: 40 сервер + 5 бандл; локальный e2e на заглушке;
- Perplexity-коннектор проверен по докам: API key снимает OAuth-callback и проблемы с заголовками;
- deferred discovery учтён: в Agent API нужен `max_steps`.

**Риски и ограничения:**
- публичный HTTPS-эндпоинт: только токен, без IP-allowlist; DDoS/брутфорс — лимит смягчает, но не решает;
- JSON v0 для заметок: один процесс, без конкурентной записи; вырастет — Postgres;
- данные уходят в Perplexity; только зелёные/жёлтые, `raw_text` не отдаём;
- prompt injection: описания инструментов и заметки — данные, не инструкции;
- нет проверки на нагрузку, нет репетиции ротации токенов, нет политики хранения аудита;
- Cloudflare и ToS: обходов нет, но зависимость от Perplexity остаётся;
- 1С-MCP: транспорт/авторизация ещё не выяснены;
- iOS: share-расширение Telegram отсутствует; `/link` только Safari.

## 7. Что не выжали (честно)

- **Живой тест Perplexity → наш MCP** не сделан: эндпоинт не задеплоен. Всё, что есть, — доки и локальный e2e.
- **iOS Shortcuts** как альтернатива Share Sheet не проверялись; возможно, «Поделиться → Стратум» через Shortcut был бы удобнее копирования.
- **Стоимость и квоты**: не считали, сколько будет стоить Perplexity-коннектор + наши вызовы; не сравнили с API-ключом Perplexity как fallback.
- **Юридически/ToS**: хранение транскриптов и экспорт сессий не разобраны; «12 месяцев raw_text» — пока решение, не политика.
- **HARPA/Sider/Portable/расширение** — только landscape; не решено, нужны ли они лично и в каком профиле.
- **Качество research inbox**: нет дедупликации, ранжирования, оценки источников, метрик «проверено/опровергнуто».
- **Мультипользователь** и OAuth не рассматривались: один владелец, API key.
- **Резервное копирование** заметок и аудита, восстановление после сбоя — не описаны.
- **UI для аудита** (кто/когда/что) — только JSONL; панель не делали.
- **Сбои коннектора** (Perplexity сменит формат/лимиты) — нет плана Б, кроме API-ключа.
- **Аудит кандидатов плагинов** (dsh-find-plugin, dsh-context, dsh-fast, dsh-codex-port) не начат.

## 8. Долги

### P0 — без этого мост не живёт

- [ ] **PR #130**: ревью, мерж, деплой `stratum-mcp` (стек, NPM `mcp.offlinenet.io`, TLS, токены) — только после «да» владельца.
- [ ] Установить DSH-бандл `infra/dsh-stratum-mcp`, проверить `mcp__stratum__recent_signals`; откат — `remove_bundle` + рестарт.
- [ ] Создать Perplexity custom connector (URL, API key, Streamable HTTP), проверить вызов и аудит; записать шаги в `docs/stratum-mcp.md`.

### P1 — обещанное, но не сделано

- [ ] Research inbox v1: JSON v0, приём экспорта, `/inbox <url>`, `summary_source/verified`, тесты.
- [ ] 1С-ERP MCP → DSH: выяснить транспорт/авторизацию/доступность, подключить как MCP-клиент.
- [ ] Правило «ссылки активны, мёртвых путей нет» — добавить в `AGENTS.md` (только файл-кнопка пока зафиксирована).
- [ ] iPhone: починить расширение Telegram в Share Sheet или зафиксировать копирование как штатный путь.
- [ ] Аудит плагинов-кандидатов — только по нужде и по одному.

### P2 — качество и эксплуатация

- [ ] Нагрузочный тест лимита и таймаутов; политика хранения/ротации аудита.
- [ ] Репетиция ротации токенов (`scripts/tokens.mjs`), отзыв одного клиента без простоя.
- [ ] Бэкап заметок и аудита; восстановление.
- [ ] Стоимость/квоты; решить, нужен ли Perplexity API как fallback.
- [ ] Дедупликация и ранжирование заметок; оценка источников; метрики проверки.
- [ ] UI/страница аудита (или минимум — `/stratum` команда бота).
- [ ] Свести `main`-план с §12–13 из ветки (после мержа PR #130) — иначе новый агент прочитает устаревшее.

### Уже закрыто

- [x] Домен, хранилище, токены, лимиты, «box» — решения в §12 ветки.
- [x] Custom connectors на Pro подтверждены (1С-ERP MCP).
- [x] Cloudflare-блок share-ссылок проверен; обход не делаем.
- [x] Экспорт Comet → бот → агент проверен.
- [x] Кнопки «скачать» и активные ссылки в боте задеплоены.

## 9. Что взять в новую сессию

Новая сессия не начинает с нуля: сервер и бандл уже в PR #130. Её задача — **принять, задеплоить, подключить и проверить**, затем research inbox и 1С. Первый шаг — прочитать этот файл, план (особенно §12–13 в ветке) и `docs/stratum-mcp.md`; второй — проверить статус PR #130 и не дублировать работу.

## 10. Приложение: landscape (только информация)

- **Comet extensions** — Chrome Web Store, кроме новой вкладки; мобильный Comet без Chrome-расширений.
- **Расширение Perplexity Computer** — управляет вашим Chrome с логинами; разрешения по сайтам; Safari/Firefox нет; в Comet не нужно.
- **Portable Computer** — локальный Perplexity на DGX Spark / RTX / AMD AI Max; Windows; без кредитов.
- **HARPA AI** — Chromium-расширение: workflow, расписание, свои ключи, локальные модели, MCP в Teams.
- **Sider** — сайдбар: мультимодельный чат, Hand, Code (правка сайтов), Capture/Wisebase.
- **Linux snap** — неофициальная веб-обёртка Perplexity, не Comet.
- **Вывод:** все они — «агент в вашем браузере»; для нашего контура это отдельная зона риска, не интеграция с DSH.

## 11. Источники

- [План MCP-моста](2026-12-06-dsh-7-mcp-plan.md), [стартовый промт](2026-12-06-dsh-7-mcp-start.md)
- [stratum-mcp.md (ветка)](https://github.com/vdovets/Stratum/blob/feat/stratum-mcp-7/docs/stratum-mcp.md), [infra/stratum-mcp/README.md (ветка)](https://github.com/vdovets/Stratum/blob/feat/stratum-mcp-7/infra/stratum-mcp/README.md)
- [docs/backlog.md](../backlog.md) — строка про Perplexity как MCP-клиент
- Perplexity Help Center: custom remote connectors, local/remote MCP, extensions, Comet engine
- PDF-экспорты этой сессии: Perplexity Computer extension, Sider, исследование DSH
