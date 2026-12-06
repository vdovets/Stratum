# Развитие DSH 7 — MCP-мост: стартовый промт

- Дата: 2026-12-06
- Назначение: одним сообщением запустить новую сессию
- План и ТЗ: [2026-12-06-dsh-7-mcp-plan.md](2026-12-06-dsh-7-mcp-plan.md)
- Вставь владельцу в новую сессию: текст из блока «Промт» ниже

## Промт

```text
Ты — агент DSH в рабочем пространстве /workspace. Новая сессия «Развитие DSH 7 — MCP-мост».

Сначала прочитай (в этом порядке):
1. AGENTS.md
2. docs/sessions/2026-12-06-dsh-7-mcp-plan.md — это ТЗ, следуй ему
3. docs/control-and-safety.md — подтверждения, аудит, страж
4. docs/dsh-web.md — области, сессии, вход
5. docs/telegram-bridge.md — бот, документы, привязки
6. docs/pwa-ios.md и docs/push.md — телефон и push
7. projects/crypto/docs/research-inbox.md и docs/backlog.md (строка про Comet/Perplexity)
8. docs/recon/registry.md и docs/recon/matrix.md — новый объект получает номер

Первым делом: bash scripts/preflight.sh. Затем создай ветку docs|feat/stratum-mcp-7 и дерево .worktrees/stratum-mcp-7; /workspace не трогай, main не пушь.

Задача: сделать read-only MCP-сервер stratum-mcp и подключить его к Perplexity/Comet (custom connector) и к DSH (mcp-client). Плюс — research inbox: экспорт Comet (.md/.pdf) и ссылки из Telegram попадают в журнал с пометкой источника и проверки.

Что именно сделать (v0):
1. Сервис stratum-mcp: Node 24, streamable-http POST /mcp, GET /healthz, отдельный стек в Portainer, HTTPS за NPM.
2. Инструменты ровно два: recent_signals({limit?}) и market_snapshot({}). Источник — BTC-дашборд (GET /api/signals, GET /api/dashboard). Write-инструментов нет.
3. Авторизация: Authorization: Bearer <token>, отдельный токен на клиента (perplexity, dsh), в конфиге только хеши, сравнение постоянное по времени. 401 без токена, 403 чужой, 429 после лимита.
4. Аудит JSONL: {ts, client, tool, args_hash, duration_ms, status}; без содержимого заметок. Rate limit 60/мин на клиента.
5. DSH-бандл: config-only infra/dsh-stratum-mcp/, serverName stratum, transport streamable-http, url https://mcp.offlinenet.io/mcp, Authorization через credential/expandTemplates, failOnStartupError true, toolCallTimeoutMs 30000. Установка через plugin_manager, по одному, с фиксацией версии. Проверка: mcp__stratum__recent_signals.
6. Perplexity: Settings → Connectors → Add custom connector, имя stratum, URL, API key (токен perplexity), транспорт Streamable HTTP. Проверка: в Comet запрос «покажи свежие сигналы BTC» → в аудите вызов recent_signals от perplexity.
7. Research inbox: бот уже сохраняет документы в /workspace/inbox; агент читает экспорт Comet, вытаскивает source_url/summary/claims/теги, пишет заметку с summary_source: perplexity, verified: false. Для ссылок: /inbox <url> (если решим делать в этой сессии) — сервер сам забирает публичный текст/субтитры, summary_source: stratum. raw_text из экспорта Perplexity не хранить; raw_text только для наших загрузок, 12 месяцев.
8. Документация: эта пара файлов, docs/dsh-plugins.md (если появится бандл), строка ST- в реестре, матрица recon, deploy-log. Проверить scripts/check-secrets.sh.

Границы (жёстко):
- Только чтение. Никаких write/delete/run инструментов, никакого shell/файлов/сессий DSH/Яндекс 360 через MCP.
- Perplexity не получает: raw_text, внутренние docs, сессии, секреты. Только зелёные данные (публичные сигналы/снимок); research-заметки — только после отдельного «да» владельца.
- Share-ссылки Perplexity с сервера не читать: Cloudflare 403, обход запрещён.
- Comet не автоматизировать (CDP/Playwright), DSH не делать MCP-сервером.
- Сторонние плагины из обзоров не ставить; если понадобится MCP SDK — аудит по нашему порядку.
- Деплой (стек, NPM-маршрут, DNS, TLS) — только после явного «да» владельца; бэкап и deploy-log.
- Секреты — только в credential/секрет-файлы, не в чат и не в git.

Приёмка:
- curl /healthz → 200 без данных; tools/list → ровно recent_signals и market_snapshot; tools/call работает.
- Без токена 401, чужой 403, после лимита 429.
- DSH видит mcp__stratum__recent_signals и получает данные.
- Perplexity-коннектор работает, аудит пишет client perplexity.
- Экспорт Comet .md проходит путь файл → бот → /workspace/inbox → заметка с summary_source: perplexity, verified: false.
- docs/recon: строка ST-, матрица, deploy-log; check-secrets зелёный.

Открытые вопросы — спроси владельца до кода:
- домен mcp.offlinenet.io или путь на существующем;
- хранилище research-заметок: Postgres сразу или JSON v0;
- где хранить хеши токенов и как ротировать;
- «старое задание с box»: research inbox (принято) или коннектор Box.com;
- нужен ли search_docs (только DSH) вообще.

Не делай «на всякий случай»: не сканируй чужие сети, не меняй чужие сервисы, не устанавливай софт «чтобы было». Если чего-то нет в файлах — этого не существует.
```

## Приложение: полезное по DSH (проверить в новой сессии)

Это не ТЗ, а факты и заготовки, чтобы не выяснять заново. Часть уже проверена, часть — на проверку.

### Проверено 06.12.2026

- Версия установки: `@deepseek-ai/dsh 0.2.2-rc.5`. Всего 45 релизов на GitHub, **все prerelease, стабильных 0**. Обновление — только отдельным решением, не в этой задаче.
- Репозиторий: `deepseek-ai/deepseek-harness`, MIT, создан 13.08.2026; **291 305 звёзд, 36 562 форка** (GitHub API, 06.12).
- Песочница ограничивает **только файловые эффекты**; сеть и процессы вне её словаря (`dsh-sandbox-policy`). У нас сессия в `workspace-write`; дефолт пакета — `read-only`.
- Выгрузка журнала сессий у нас отключена (паритет web/headless); `/feedback` всё равно отправляет историю — не использовать без нужды.
- Сессии: append-only JSONL под `$DSH_HOME/sessions`, списки областей и архив — локальные. **Синхронизации между установками нет**; экспорт ZIP/Markdown есть, импорта нет.
- DSH — MCP-клиент (`@deepseek-ai/dsh-mcp-client`): stdio и streamable-http, имена `mcp__<serverName>__<tool>`, таймаут 60 с, инструкции ≤32 КБ, MCP prompts не поддерживаются.
- Perplexity Pro: custom remote connectors работают (подтверждено 1С-ERP MCP); HTTPS, API key/OAuth/без ключа, Streamable HTTP/SSE.
- Share-ссылки Perplexity с сервера: `403 Just a moment...` (Cloudflare) — и curl, и web_fetch. Не обходить.
- Comet экспорт: «Резюмировать» → «Экспорт» Markdown/PDF → файл → бот → `/workspace/inbox` → агент читает. Проверено на видео про DSH.
- iPhone: в Share Sheet нет расширения Telegram (проверено); PWA share_target на iOS нет; `/link` для PWA — только Safari.
- PWA/push: `@stratum/push` 0.1.0, события «готово/упало/подтверждение/вопрос/фон», deeplink `?session=`; push только у приложения с домашнего экрана.

### Кандидаты на аудит (не ставить сейчас)

- `dsh-find-plugin` 0.4.0 (25.09.2026) — агент ищет плагины. Discovery, не установка.
- `dsh-context` 0.91.0 (05.12.2026, 175 версий) — панель контекста/сжатия; сравнить с нашим `/context`.
- `dsh-fast` 0.2.33 (26.11.2026) — cache hit/speed; диагностика.
- `dsh-codex-port` 0.4.25 (28.11.2026) — перенос Codex-плагинов в skills; третий код.
- `dsh-plugin-safe-install` — **в npm нет** (0 версий); только GitHub/статьи, не ставим.
- `dsh-billing` 0.4.1 (август, 1 версия), `dsh-im` 1.0.5 (август, 4 версии), `dsh-save-money` 1.4.4 (август) — популярны в статьях, но не развиваются.

### Не брать (причины)

- `dsh-pocket`, `dsh-remote`, `dsh-full-remote` — дубли: у нас Telegram-мост, PWA, вход по токену ([dsh-plugins.md](../dsh-plugins.md)).
- `dsh-im` — дубль моста + сеть/QR-логины.
- `dsh-our-free-model` — бесплатные модели через прокси: ToS и утечка данных.
- `dsh-Go`, `dsh-desktop` — альтернативные клиенты, не нужны.
- `sandbase-skills` (88), `dsh-reverse-skill` (85) — пачки промптов с доступом к инструментам; только после аудита и не сейчас.

### Что проверить в новой сессии

- [ ] `bash scripts/preflight.sh` — дерево, ветка, прод.
- [ ] Текущая версия DSH и канал обновления; не обновляемся в этой задаче.
- [ ] Состояние выгрузки журнала сессий (должно быть off).
- [ ] API дашборда: `GET /api/signals`, `GET /api/dashboard` — поля, частота, свежесть.
- [ ] NPM: домен/маршрут для `stratum-mcp`, TLS, доступ снаружи без Authelia (токен вместо).
- [ ] Где хранить research-заметки: Postgres (есть Timescale) или JSON v0.
- [ ] 1С-ERP MCP: транспорт (stdio/streamable-http), авторизация, доступен ли с сервера — для отдельной задачи после v0.
- [ ] Кто и как ротирует токены Perplexity/DSH; где аудит.
- [ ] Уточнить у владельца «старое задание с box»: research inbox или Box.com.

## Ссылки

- [План и ТЗ](2026-12-06-dsh-7-mcp-plan.md)
- [Research inbox](../../projects/crypto/docs/research-inbox.md)
- [Плагины DSH](../dsh-plugins.md)
- [Push](../push.md), [PWA iOS](../pwa-ios.md), [Telegram-мост](../telegram-bridge.md)
- [Control and safety](../control-and-safety.md)
