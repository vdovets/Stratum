# Наши плагины к DSH

## LiveShare — ссылки на сессии (02.01.2027)

`LiveShare` — штатный бандл DSH `@deepseek-ai/dsh-experimental-liveshare` плюс self-hosted relay `dsh-liveshare-relay@0.1.0` (стек `liveshare-relay`, Portainer id 25, только `proxy_net`). Владелец создаёт шару в Share-диалоге, читатель входит своим логином и открывает `https://liveshare.offlinenet.io/?shareId=…`; тир `view` не строго чтение (наблюдатель может слать промпт, `run_code` не ограничен) — делиться только с доверенными.

Статус: relay и owner-слой включены (health `ok v0.1.0 protocol 1`, verify OK); HTTPS включён — NPM host 25 → `liveshare-relay:8787`, Let's Encrypt серт 26 (до 2027-04-02), `https://liveshare.offlinenet.io/__liveshare/health` → ok; e2e проверен через API (owner login/PKCE → шара `view` → viewer открыл страницу сессии; тестовая шара остановлена) — браузерный клик по Share-диалогу за владельцем. Проверка: `node scripts/verify-liveshare.mjs`; журнал `docs/history/2027-01-02-liveshare-relay.md`, решение `docs/decisions/2027-01-02-liveshare-relay.md`; откат — снять бандл из профиля + рестарт DSH, удалить стек и NPM-хост.

Публичный снимок для внешних читателей (Perplexity):
- статическая read-only страница `https://liveshare.offlinenet.io/__liveshare/public/<token>` (и `.txt`), без входа, TTL 168 ч; в снимке только текст реплик user/assistant, секреты маскируются.
- список и выбор любой сессии: `node scripts/liveshare-public-snapshot.mjs --sessions [подстрока]`, затем `--session <id|часть id|часть названия>` (обычные и подсессии: родитель ищется по `subagentCatalog`); `--ttl-hours 168` (1–720), `--json`.
- отзыв: `--revoke <token|all>` или `--revoke-session <...>`; `--list` — токены, `--prune` — истёкшие.
- ссылка = пароль (capability URL): не публиковать открыто; снимок статичный — новых сообщений нет; при обновлении relay накатить `infra/liveshare-relay/patches/public-snapshot.patch`.
- журнал `docs/history/2027-01-02-liveshare-public-snapshot.md`, решение `docs/decisions/2027-01-02-liveshare-public-snapshot.md`.

Кнопка в DSH (03.01.2027): плагин `@stratum/public-session-link` (`infra/dsh-public-session-link/`) добавляет в шапку сессии рядом с «Поделиться» кнопку «Публичная ссылка» (🔗):
- создать снимок текущей сессии (срок 1 ч / 24 ч / 7 дней), скопировать HTML или TXT, увидеть активные ссылки сессии и отозвать их — без команд и без ИИ;
- маршруты `/api/stratum-public-link/{create,list,revoke}` под сессией владельца DSH; генерация — `scripts/liveshare-public-snapshot.mjs`; установка `plugin_manager install_bundle` (профиль web), после установки обновить страницу; откат — `remove_bundle`/отключить плагин;
- журнал `docs/history/2027-01-02-liveshare-public-snapshot.md` (раздел «Кнопка в DSH»).

Исправление 03.01.2027: панель «Публичный снимок сессии» была прозрачной — стили ссылались на несуществующие токены `--dsw-alias-bg-primary` и `--dsw-alias-bg-secondary` (фон не подставлялся).
- фон панели — `--dsw-alias-bg-base` (непрозрачный и в светлой, и в тёмной теме), границы — `--dsw-alias-border-l2`, поля — `--dsw-alias-bg-layer-1`;
- основная кнопка — `--dsw-alias-button-primary-fill` и `--dsw-alias-label-primary-foreground`; тест плагина проверяет отсутствие старых токенов (16/16).

`@stratum/spiral-home` 0.23.0 (27.12, в PR #1345; выкладка — после мержа и рестарта DSH): убраны вкладки «Портал» и «Журнал изменений» как дубли (ссылки на портал и журнал — на главной портала), «Твики» переименованы в «Пресеты»; навигация — 20 вкладок (`nav` ru/en 20), старые ссылки `?tab=portal|history` открывают «Обзор»; на главную портала добавлена ссылка на карту Spiral v0.1.0; тесты Spiral 132/132.

`@stratum/spiral-dispatcher` 0.2.8 (27.12, в PR #1345; выкладка — после мержа и рестарта DSH): вкладки «Очередь» и «Сессии» объединены в одну «Очередь и сессии» с переключателем; остальные — «Долги», «Осмотр», «Очистка» (архив/история — внутри «Очистки», отдельной вкладки «Пансионат» нет); тесты 15/15.
`@stratum/spiral-bookmarks` 0.3.1: кнопка «Закладки» и левая хроношкала — быстрый переход к сообщению (реальные якоря DSH `data-chat-flow-key`/`data-chat-flow-kind`, reasoning исключён; `data-chat-node-key`/`data-message-id` только запасные), следующий/предыдущий, переименование, удаление, типы, вкладка «Сессии» с открытием чужой сессии через `uiWorkspace`, поиск/фильтр по названию и контексту; закладка хранит цель и план из проекций сессии, явные файлы и цитату из выделения; «Продолжить отсюда» показывает контекст возврата, последний визит записывается автоматически при открытии панели; опциональная авто-закладка после ответа (по умолчанию выкл). Локально в браузере (`localStorage`), наружу ничего не уходит. Не путать с «Маячками событий» — журналом наблюдений на `/spiral.html`.

- Автоматический последний визит не затирает контекст закладки, если она уже выбрана.
- Открытие чужой сессии идёт через `uiWorkspace.openSession`; при недоступности — понятная ошибка, без тихой поломки.

`@stratum/spiral-notes` 0.4.0 (24.12, в PR; ветка feat/voice-notes-e6-10-94; E6.10: кнопка «Голос» — запись в браузере → локальный маршрут `/api/stratum-notes/transcribe` → локальный STT `stt:9000/asr`, текст в черновик комментария, сохраняет владелец кнопкой; заметки/цитаты остаются в браузере, аудио наружу не уходит; граница подтверждения 23.12 — docs/notes-confirm-boundary.md: promoted в localStorage = намерение UI, host пуст, если кандидат станет правилом — обязателен серверный handshake и fail-closed переподтверждение): кнопка «Заметки» в шапке сессии. кнопка «Заметки» в шапке сессии. Выделил текст → цитата, комментарий, тег, якорь сообщения (реальные якоря DSH `data-chat-flow-key`/`data-chat-flow-kind`, fallback `data-message-id`); список заметок сессии; хранение только в браузере (`localStorage`), секреты редактируются (JWT/Basic/URL/email/пароли, синхронизировано с закладками); наружу ничего не уходит. E6.9: заметка по явному нажатию становится кандидатом в память, кандидат лежит в карантине и повышается только вручную владельцем; экспорт Markdown с redaction и экранированием HTML/Markdown; ничего не становится правилом само. 0.3.0: заметки и кандидаты сериализуют чтение-изменение-запись через `navigator.locks` (fallback — очередь вкладки), тест конкурентных `mutateNotes`. Это E6.6/E6.9; закладки/хроношкала — отдельный плагин `@stratum/spiral-bookmarks`.

- Кандидаты и заметки проверяются на длину, обязательные поля и дубли id; повреждённые записи не перезаписываются, есть ручной сброс.
- Повышение проверяет, что кандидат ещё существует; экспорт собирается из текущего состояния компонента, ссылка Blob отзывается через 1 с после клика (не строго после скачивания); вкладки синхронизируются по `storage`.
- `localStorage` — не граница доверия: это черновик пользователя; прямой доступ к хранилищу или чужая вкладка могут изменить его, включая флаг `promoted`, поэтому он не доказывает согласие владельца. Повышение — намерение в UI, а не разрешение на запись в правило.

Пакеты, которые мы написали сами. Они подключены в профиле `web` через
`link:/workspace/infra/...`, поэтому правки в репозитории видны сразу, но **host-половина
вступает в силу только после перезапуска DSH** (клиентская — на лету, через HMR).

| Пакет | Версия | Что делает | Строка в профиле |
|---|---|---|---|
| `@stratum/control` | 0.8.1 | разбор подтверждений (риск, действие, три вопроса «Читаю/Меняю/В сеть», откат и совет, раскрываемый построчный разбор команды по общему словарю `infra/command-dictionary`); 0.8.1 — исправлен порядок хуков, разбор снова появляется с первого рендера; плашка режима, аудит, необратимые команды, автовозврат, бюджеты, граница на чтение секретов | `stratum-control` |
| `@stratum/approval-telegram` | 0.3.0 | подтверждения в вебе, бот — запасной канал | `approval-telegram` |
| `@stratum/question-telegram` | 0.1.0 | вопросы агента в вебе и боте, кто ответил первым | `question-telegram` |
| `@stratum/push` | 0.1.2 | Web Push на телефон; кнопка «Открыть сессию» в уведомлении (actions); heartbeat видимости вкладки пересылается мосту | `stratum-push` |
| `@stratum/pwa-brand` | 0.4.1 | PWA: манифест, иконки и имя на домашнем экране; сайдбар снова штатный DeepSeek (лого + надпись) | `stratum-pwa-brand` |
| `@stratum/tags` | 0.1.0 | окно тегов в шапке сессии через мост, с аудитом | `stratum-tags` |
| `@stratum/reconnect` | 0.1.2 | чип статуса и переподключение веба/PWA после рестарта; тихий режим по галке autoContinue | `stratum-reconnect` |
| `@stratum/dsh-stratum-mcp` | 0.1.0 | MCP-мост «Stratum»: только чтение журнала и снимка рынка; бандл удалён из профиля 16.12, инструменты идут через MCP-шлюз | `stratum-mcp` |
| `@stratum/dsh-plane-mcp` | 0.1.0 | MCP-мост Plane CE (наш Планер) | `plane-mcp` |
| `@stratum/dsh-laptop-mcp` | 0.1.0 | MCP-мост к ноутбуку: сенсор Perplexity через прокси, 4 инструмента | `laptop-mcp` |
| `@stratum/registry` | 0.1.0 | окно «Реестр тем» в шапке сессии: папки, флаги, ссылки в темы, счётчики «действия / неполные»; данные — `GET /registry.json` моста через серверный прокси `/api/stratum-registry/state`, без токена в браузере | `stratum-registry` |
| `@stratum/spiral-home` | 0.21.0 (23.12, live, verify ok ts 07:45:54Z; PR #1235 squash ad7fdc0b + #1236 squash 18f32b29): P3 финансы — непрайсованный класс «—» (`financeClassShare`→null), кнопка «Пересобрать снимок» → POST `/api/stratum-spiral-home/finance/refresh` (атомарная запись `var/finance/snapshot.json`, сброс кэша), балансы DeepSeek/OpenRouter параллельно, `topups` читают сессии один раз (`readSessionsRanges`); manifest/openapi синхронизированы 0.21.0; тесты 140/140; live-проба stale→refresh→false; 0.20.0 (23.12, live, verify ok ts 06:28:47Z; PR #1225 squash 3d317ca9): веб-карточка API v1 approval в Spiral UI («Обзор»: pending с action/reason/сроком, кнопки Разрешить/Отклонить → POST /api/stratum-spiral-home/approvals/decide, decidedBy owner-web, тот же one-shot store; v1 list без reason/note; тесты api-approval 7/7, Spiral Home 125/125); 0.19.0 (23.12, live, verify ok ts 06:07:57Z; PR #1222 squash 19f26a17): API v1 approval уходит в Telegram-мост `/approval` (кнопки Разрешить/Отклонить в теме «Алерты»), ответ применяется к `api-approvals.json` (`decidedBy: owner-telegram`), недоступность/таймаут оставляют pending, CLI-решение приоритетно; 0.18.0 (23.12, live в составе 0.19.0, verify ok; PR #1221 squash ca7f81ac): P3 экран переводов в «Памяти» (строки source→translation, язык, статус ok/stale/missing, причина; без текстов) + словарная сегментация Han в BM25 (`CJK_DICTIONARY`, фолбэк-биграммы); 0.17.0 (22.12, live, verify ok ts 19:58:16Z; PR #1217 squash f933caea): API v1 запись через owner approval-gate (pending→allow/reject CLI, one-shot approvalId, consume до записи, fail-closed), +3 v1 маршрута, OpenAPI 14 путей, манифест readOnly=false/write-approval; 0.16.1 (22.12, live в составе 0.17.0, verify ok; PR #1216 squash b10a0dde): fix proxy через внутренний listener DSH (Host/cookie) + verify проверяет live proxy; 0.16.0 (22.12, PR #1215 33c98889): Stratum API v1 — read-only proxy-манифесты ещё 4 плагинов (tags, session-handoff, genui-session, registry), GET /state на плагин, OpenAPI 11 путей, каталог 6 плагинов; 0.15.0 (22.12, live, verify ok ts 18:49:30Z; PR #1213 squash 69f5bbd5): P3 UI языка контента — тип памяти «Язык контента» (счётчики ru/en/zh/mixed/und, переводы, устаревание/пропажа пометок); 0.14.0 (22.12, live, verify ok ts 17:32:23Z; PR #1199 squash 8c462f08): Stratum API v1 этап 2 read-only — фасад `/spiral-home/guards`, `/noai`, `/reglament`, `/models-health`, OpenAPI 7 путей (всего 10 маршрутов v1); 0.13.0 (22.12, live, verify ok ts 13:14:09Z pub 401; PR #1191): Stratum API v1 этап 1 — манифест плагина, агрегатор OpenAPI, каталог `/api/stratum/v1/plugins`, health и read-only фасад `/spiral-home/state`, `/i18n`, `/dispatcher/queue`; 0.12.2 (22.12, live, рестарт verify ok ts 05:55:15Z pub 401; PR #1181 squash b775e0b0): кнопка языка RU/EN в шапке (`data-spiral-lang-toggle`), синхронизация `ctx.locale` DSH, язык применяется при загрузке; 0.12.1 (22.12, live, рестарт verify ok ts 00:59:20Z pub 401; PR #1179 squash 77be1c26): сайдбар — Spiral UI и «Диспетчерская» одним блоком в рамке, подпись «Очередь и сессии»; 0.12.0 (22.12, live, рестарт verify ok ts 00:06:26Z pub 401; PR #1175 squash 924d15db): кнопка «Диспетчерская» убрана из шапки, планетный знак и слоган «Математика внутри», убраны пиктограммы-спирали/сервисные кнопки/быстрое меню, вкладки map/noai и каталог скиллов из «Твиков» (вкладок 22), `/i18n?lang=en` → nav 22/Memory/Mathematics Inside, live `/state` 0.12.0; 0.11.3 (E6.4, live 21.12, рестарт verify ok ts 18:06:53Z pub 401; PR #1171 squash 8801f74a + фикс #1172 squash 99cf92b8): locale читается от модуля, live `/i18n?lang=en` → en/exact true/labels 13/nav 24/hints 8/memory Memory, `?lang=xx` → ru/Память; языковой пакет locale/{ru,en}.json (24 раздела, 13 подписей, 8 подсказок), i18n.mjs, GET `/i18n?lang=ru|en`, переключатель «Русский/English» в «Твиках» (localStorage spiral.lang, ru-фолбэк), ядро/математика без языка; 0.11.1 в live (21.12, рестарт verify ok): верхние сервисные кнопки «Память/Финансы/Проверки» и левое быстрое меню «Обзор/Задачи/Портал/Журнал/Твики» (data-spiral-service-buttons/data-spiral-quick-menu, aria-label «Быстрое меню», aria-current, focus-visible, только setTab — без новых запросов); 0.11.0 в live (21.12, рестарт verify ok): «Финансы» — бюджет/ROI/аномалии/экспорт CSV/JSON (МСК), GET `/finance/export`, pricing status; 0.10.9 в live (21.12, рестарт verify ok): в «Твиках» секции «Модели по задачам», «Кэш-здоровье», «Каталог скиллов»; API `/models-health`; 0.10.8 в live (21.12, рестарт verify ok): блок «Лог-сторож» в «Регламенте» (последняя проверка, история алертов без сырых строк/секретов); 0.10.7 в live (21.12, рестарт verify ok): «Задачи» — «Регламент → скрипты», «Экономия» — «Сэкономлено регламентом (оценка)» (оценка, не счёт; источник/период); 0.10.6 в live (21.12): «Переход» — бюджет и кнопка «Сделать переход» → карточка docs/sessions; 0.10.5 — тумблеры MCP-серверов шлюза и пресет «Почта-Календарь» | Spiral UI в вебе: план, заявки, заметки, события, правила, скилы, задачи, плагины, финансы, «Твики → Пресеты», «Память», «Редакция», «Без ИИ» (R-27), «Экономия», «Проверки» (бывшие «Гейт», «Красное окно», «Диета AGENTS», «Факты стражей» — маршруты gate/diet/guards/noai под spiral-home), «Обновления», «Саморазвитие», «Блок-схема», «Скрипты», «Журнал изменений», «Переход»; в меню — Spiral UI и «Диспетчерская» (новая панель @stratum/spiral-dispatcher, 22.12); кнопки «Диспетчерская» в шапке и «Менеджер сессий» больше нет | `stratum-spiral-home` |
| `@stratum/spiral-dispatcher` | 0.2.6 (24.12, live, verify ok 18:45:31Z; PR #1258 merge 4662739e): список каталога грузится одной серверной страницей (limit 500), «Показать ещё» догружает следующую страницу (окно +120); `content-visibility:auto` — ленивая отрисовка, не виртуализация; 0.2.5 (24.12, live, verify ok ts 10:01:58Z; PR #1250 squash 2278ca53): каталог — серверные `query`/`domain`/`workspace`/`favoritesOnly`/`offset`/`limit` (≤500), ответ `total/offset/limit`, клиент `loadCatalogPaged` (страницы по 500) + `content-visibility:auto` (виртуализация) поверх порций 120 и SSE; 0.2.4 (23.12, live, verify ok ts 06:07:57Z; PR #1220 squash a612bfd8): optimistic version rename/move — `session-rename`/`session-move-workspace`/`session-move-batch` принимают `expectedRevision` (общая ревизия в `storages/spiral-dispatcher-revision.json`, version-conflict без записи), клиент шлёт ревизию и обновляет её из ответа; 0.2.3 (22.12, live, verify ok ts 18:49:30Z; PR #1212 squash 626489dd): optimistic version настроек — `settings-mutate` принимает `expectedRevision`, расхождение → `code:"version-conflict"` с текущей `revision` и без записи; клиент шлёт текущую ревизию и обновляет её при конфликте; остальные мутации — lease/session-activity; 0.2.2 (22.12, live, verify ok ts 18:26:33Z; PR #1206 squash 67a916a3): файловый fallback учёта рабочей области запрещён при работающем DSH (host face unavailable → ошибка host-unavailable, workspace.json не пишется); fallback только offline без ctx; 0.2.1 (22.12, live, verify ok ts 13:28:41Z pub 401; PR #1193): P2 lease мутаций (одна запись одновременно, busy), rename не трогает активную сессию по session-activity; 0.2.0 (22.12, live, verify ok ts 13:14:09Z pub 401; PR #1191): манифест и OpenAPI-срез очереди для Stratum API v1 (`/api/stratum/v1/dispatcher/queue`); 0.1.3 (22.12, live, рестарт verify ok ts 07:10:36Z pub 401; PR #1185 squash c780dc69): P2-защита — purge только архивных/закрытых, dry-run/confirm/аудит, лимит батча 100, каталог порциями по 120, свежесть очереди 60с; 0.1.2 (22.12, live, рестарт verify ok ts 06:56:23Z pub 401; PR #1183 squash 548e41f7): серверная локализация — 192 runtime-строки хоста (CLI/ошибки/health) на русском; тесты паритета ru/en для обеих таблиц и locale Spiral; 0.1.1 (22.12, live, рестарт verify ok ts 05:55:15Z pub 401; PR #1181 squash b775e0b0): полная русская локализация панели — заполнены 61 ключ `ru`, вкладка «Очистка», fallback заменён с китайского на ru/en, 24 жёстко зашитые строки переведены; язык берётся из Spiral UI; 0.1.0 (22.12, live, рестарт verify ok ts 00:06:26Z pub 401; PR #1175/#1176/#1177 squash 924d15db/238c3fc1/e9460ebd; `dsh-manage-session` удалён из профиля web): форк MIT-скелета `dsh-manage-session` 2.1.4 — весь функционал консоли сессий (активные/архив, поиск по рабочему пространству, избранное, архив/разархив, пакетные действия, перенос/переименование, корзина/очистка, осмотр) + вкладка «Очередь» (квоты WIP, реестр работ, PR, заявки, вопросы, страж; кнопки «Обновить», фильтры, «Открыть сессию»); панель `sidebar.panellist` id `spiral-dispatcher`, order 6; данные очереди — read-only `GET /api/stratum-spiral-home/dispatcher` (0 токенов ИИ); live `POST /spiral-dispatcher/api/session-catalog` → 200 ok true, items 1203, favorites-list 200, health-status 200, старый `/manage-session/api/session-catalog` → 405; автопилот отключён/не вызывается | `spiral-dispatcher` |
| `@stratum/genui-session` | 0.1.0 (в live с 21.12, рестарт verify ok) | персональный GenUI-тир сессии: Off/Mini/Standard/Plus/как глобально; хук `system-prompt/assemble` меняет секцию `genui:cards` только у выбранной сессии, рендерер `dsh-genui` не меняется; подтверждение, аудит `var/spiral/genui-sessions.jsonl`, предупреждение о сбросе prefix-кэша; список сессий — в «Твиках» Spiral UI | `stratum-genui-session` |
| `@stratum/session-folders` | 0.1.3 (28.12, live, verify ok: `/api/stratum-folders/state` → 200 `version:0.1.3`): владелец сессии только по реестру workspace (`sessionIds`), `folderShowsSession` (не скрывать невидимые строки), «В папку» только для сессий в реестре; 0.1.2 (24.12, live: установка 20261224-session-folders-012, бэкап 0.1.1; PR #1255 merge b827dc12; verify ok 15:57:08Z, `/api/stratum/v1/plugins` → `session-folders:0.1.2`, `/api/stratum/v1/session-folders/state` → 200 `version:0.1.2`, `storeVersion:1`; 0.1.1: 20261224-plugins-1300, PR #1248 57f8098e, v1 manifest + proxy 10:12:21Z) | складные виртуальные папки сессий в сайдбаре (включая открытые): реестр в `$DSH_HOME/storages/session-folders.json`, меню «В папку»; 24.12: точный sessionId из `uiWorkspace.openWorkspace`, legacy-фолбэк 20 с; 0.1.2: `version` в ответах — версия плагина, `storeVersion` — формат хранилища | `stratum-session-folders` |

Снимок профиля `web` на 14.12: **13 собственных пакетов**; версии — из их `package.json`.

Папки сессий (`@stratum/session-folders`) — складные группы внутри рабочей области: сессии не перемещаются по диску и их cwd не меняется, поэтому в папку ложится и открытая сессия (штатный перенос `dsh-manage-session` отвечает `session-live`). Глазами: левый сайдбар → под рабочей областью папка «Регламентные сессии», меню сессии → «В папку». С 0.1.1 (24.12) на актуальном DSH новая сессия из папки назначается по точному id из `openWorkspace`, а не по «любой новой сессии»; сессия перехода остаётся в том же рабочем пространстве и в папку не уезжает; на старом DSH остаётся legacy-фолбэк 20 с. Live 0.1.1: 24.12, установка `20261224-plugins-1300`, `GET /api/stratum-folders/state` → 200 ok.

- 24.12: добавлен срез Stratum API v1 для session-folders (`infra/dsh-session-folders/api/{manifest.json,openapi.json}`): `/api/stratum/v1/plugins` показывает `session-folders:0.1.1` (7 плагинов), `GET /api/stratum/v1/session-folders/state` проксирует `/api/stratum-folders/state`; live 24.12 после рестарта `20261224-session-folders-api` (verify ok 10:12:21Z), прокси → 200 `ok:true`, OpenAPI 15 путей.

- 24.12, 0.1.1: исправлено «Новая сессия в папке» на актуальном DSH — точный `sessionId` из `uiWorkspace.openWorkspace`, чужие handoff-сессии в папку больше не попадают (для старого DSH — окно 20 с); откат — снять `@stratum/session-folders` и перезагрузить страницу.
- 24.12, 0.1.2 live (рестарт `20261224-session-folders-012`, guard ok 15:56:13Z, verify ok 15:57:08Z, бэкап 0.1.1): контракт ответа `/api/stratum-folders/state` и `/action` — `version` снова версия плагина, версия формата хранилища — в `storeVersion` (было: `state.version` перезаписывал `version`, и API отдавал `1` при manifest `0.1.1`); контракт-тест `VERSION`/`package.json`/`api/manifest.json`/`openapi.json`; живая проба: `/api/stratum/v1/plugins` → `session-folders:0.1.2`, `/api/stratum/v1/session-folders/state` → 200, `version 0.1.2`, `storeVersion 1`, folders 2. Урок: профиль DSH подключает `session-folders` симлинком на `/workspace/infra/dsh-session-folders` — без обновления main и рестарта подхватывается старый код (первый рестарт дал 0.1.1).
- Проверка контракта: `node --test infra/dsh-session-folders/test/contract.test.mjs scripts/api-manifest-versions.test.mjs` — версии сходятся, state/action отдают 0.1.2 и storeVersion 1.
- Откат 0.1.2: `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback 20261224-session-folders-012 dsh-session-folders`, вернуть `/workspace` на `d3bcdb36` и рестарт DSH с guard.

Окно подтверждения `@stratum/control` 0.8.1: к прежним границам на секреты/опасные пути и аудиту добавился «учитель» — метка «только читает / меняет файлы/данные / идёт в сеть», три вопроса «Читаю/Меняю/В сеть», подсказки «Откат» и «Совет», раскрываемый «Разбор команды с комментариями» (русские пояснения команд, флагов и операторов из `infra/command-dictionary/dictionary.json`, синхронность — `node scripts/sync-command-dictionary.mjs --check`). В 0.8.1 исправлен порядок хуков: разбор появляется с первого рендера, даже если снимок чата приходит позже (иначе слот откатывался к встроенной карточке). В 0.7.3 — граница на чтение секретов, Windows-команды и аудит подтверждений ядра из `session/event`.

### E2.4.4 — диспетчерская панель снята (16.12.2026)

- Клиентская панель «в фоне: N» и её слот удалены из `@stratum/control`; host-контроль (аудит, подтверждения, границы, бюджеты, субагенты, idle, секреты) сохранён.
- Кнопки остановки фоновых субагентов ушли вместе с панелью; это осознанное изменение, не ошибка.
- Проверка: `cd infra/dsh-control && npm test` — 67 тестов; `node scripts/inventory.mjs --check` после пересборки снимка.
- 0.8.1 (17.12): исправлен порядок хуков `ApprovalExplain` — при пустом первом снимке чата `useState` всё равно вызывается, поэтому карточка не откатывается к встроенной. Проверка: `node --test infra/dsh-control/test/approval-explain.test.mjs` — 12 тестов.

Как проверить аудит: `grep '"kind":"approval-asked"' docs/audit/2026-12.jsonl` — после 0.7.3 каждая карточка
подтверждения ядра оставляет пару `approval-asked`/`approval-decided`; на ноутбуке — та же строка в
`%USERPROFILE%\dsh\audit\2026-12.jsonl` после обновления плагина (`git pull --ff-only` и перезапуск dgs).

### Школа ИТ 0.2.0: области, английский и синтаксис (17.12.2026)

- В версии 0.2.0 у школы есть области и сквозные слои: терминал, файлы, Git, сети, администрирование, программирование, ИИ, а также безопасность и английский в каждой карточке урока.
- В каждом уроке — одно английское слово с переводом и фразой (`content/english.json`), мини-блок «Синтаксис и понятия» (`content/concepts.json`), блок безопасности и источники; английский, синтаксис, код, команды, безопасность и источники свёрнуты, состояние запоминается в `localStorage`.
- Новая страница `/english.html` собирает слова и ссылки на уроки; `/program.html` показывает области, сквозные слои и план блоков 2–8.
- Сборка проверяет ссылки на слова, понятия, команды общего словаря и файлы-источники; внешние источники — только https-ссылки с лицензией и датой проверки. Без серверного ИИ и без копирования интернета.

Окно «Реестр» (`@stratum/registry`) — та же витрина, что `/registry` в боте и
`/registry.html` на портале: один снимок `inbox/registry/registry.json`, кнопка
«📋 Реестр» в шапке сессии. Порядок включения: сначала выкладка моста 1.32.0,
потом `plugin_manager install_bundle /workspace/infra/dsh-registry` — без моста
панель честно скажет, что снимка нет.

Общие команды (выполнять в `/workspace`):

```
plugin_manager list_plugins                       # есть ли строка и активна ли она
cd infra/dsh-control && npm test                  # 76 тестов
cd infra/approvals-plugin && npm test             # 3 теста
node scripts/control-audit-report.mjs --days 1    # что записал аудит
tail -5 /tmp/approval-plugin.log                  # куда уходили подтверждения
```

Общий откат — снять бандл и перезагрузить DSH:

```
plugin_manager remove_bundle @stratum/control
plugin_manager remove_bundle @stratum/approval-telegram
```

# 1. Контроль и прозрачность

## Зачем

Чтобы человек, который смотрит, видел: что агент собирается сделать, в каком режиме
прав он работает, и что он сделал, пока никто не смотрел.

## Что умеет

| Что | Где видно |
|---|---|
| «Риск / Что будет / Где / Почему» в карточке | окно подтверждения |
| Плашка режима прав | под полем ввода |
| Аудит: подтверждения, субагенты, фон, бюджеты | `docs/audit/<месяц>.jsonl` |
| Вопрос на необратимую команду даже в полном доступе | карточка |
| Возврат из полного доступа после 10 минут простоя | плашка исчезает |
| Вопрос на пакет субагентов сверх трёх | карточка |

## Как пользоваться

- **Перед нажатием «Разрешить»** прочитать блок разбора; свернуть технические аргументы
  можно там же — они для проверки, а не для чтения.
- **Плашка красная** — сессия в полном доступе, вопросов не будет. Вернуть «Стандартный»
  или подождать 10 минут простоя: режим снимется сам.
- **Аудит читать так:** одна строка — одно событие. `plugin-ready` в начале месяца значит,
  что плагин поднялся и пишет; пустой файл — значит «событий не было».
- **Сводка приходит сама** каждый день в 09:00 МСК в тему «Аудит DSH». Повторить руками —
  `node scripts/control-audit-report.mjs --days 1 --tg`.

## Проверка

```
ls docs/audit/                                  # файл месяца есть
tail -1 docs/audit/2026-12.jsonl                # последняя запись — plugin-ready или событие
node scripts/control-audit-report.mjs --days 1  # сводка по типам
```

Если файла нет вовсе — host-половина не поднялась: проверить строку в `plugin_manager`
и перезапустить DSH. Подробный чек-лист — `docs/control-and-safety.md`, раздел 18.

## Откат

```
plugin_manager remove_bundle @stratum/control
```

Окно вернётся к штатному виду, плашка и аудит исчезнут. Уже записанный аудит останется
в репозитории.

# 2. Подтверждения в Telegram

## Зачем

Бот — запасной канал: если вкладка браузера закрыта, вопрос о подтверждении приходит
в Telegram и ждёт ответа там. Если вкладка открыта, карточка появляется сразу в вебе и
бот не участвует.

## Как пользоваться

- Карточка в вебе — основной путь: там разбор и технические аргументы.
- Ответ в боте действует **один раз** (`allowed-once`): «разрешить навсегда» в DSH нет.
- Если карточки нет ни в вебе, ни в боте — значит вкладка закрыта, а бот недоступен:
  вопрос истечёт и действие не выполнится (fail closed, это безопасное поведение).

## Проверка

```
tail -5 /tmp/approval-plugin.log     # request / bot outcome / failed
```

Пустой журнал при только что заданном вопросе = ответил веб. Появилась строка
`request` — вопрос ушёл в бота.

## Откат

```
plugin_manager remove_bundle @stratum/approval-telegram
```

Подтверждения останутся только в вебе.

# 3. Полигон на ноутбуке (2026-12-13)

Тот же набор из семи пакетов ставится на ноутбук владельца как полигон и шаблон
второго контура: `infra/dsh-laptop` — установщик (`setup.sh`), слой профиля `laptop`
с абсолютными путями вместо `/run/secrets`, короткие правила (`AGENTS.laptop.md`)
и локальный портал со страницей и `/health`.

- **Принят 14.12:** живой прогон T490 — 6/6 (браузер Playwright: портал, вход в DSH по DeepSeek-ключу, 🏷 с мостом отдаёт данные, карточка protected read + запись в аудит, preflight).
- Запись тегов с ноутбука включена: `tags-token`, systemd-туннель `8098 → tgbridge`, `allowWrite: true`.
- `plane-mcp` включён (PAT из `plane.env`, `uvx`), «покажи проект» отвечает проектами Plane.
- Автозапуск после перезагрузки: systemd-службы DSH/портала/туннеля тегов в WSL + `dsh-laptop-autostart.vbs` (с 27.12 только WSL keep-alive) + задача `dsh-laptop-bridge` → `tunnels-all.bat` (offlinenet, ioainet, ioainet-Perplexity, stratum RDP/SOCKS 1081); дублирующая задача `ioainet-pplx-bridge` отключена 27.12. Перезагрузка после 27.12 ещё не проверялась.
- Портал `127.0.0.1:8790` — вне контура (loopback), в кросс-тесте не регистрируется.
- Дверь управления: `control-bridge.bat` ставит OpenSSH-ключ и блок `Match Group administrators` из коробки.
- Семь пакетов: `@stratum/control`, `@stratum/tags`, `@stratum/push`, `@stratum/pwa-brand`,
  `@stratum/reconnect`, `@stratum/dsh-stratum-mcp`, `@stratum/dsh-plane-mcp`.
- Профиль создаётся из шаблона `web` (`--from-default-profile`), пакеты встают
  ссылками `link:` на `infra/dsh-*` — семь строк в `dsh.profile.bundles`.
- Портал: `bash infra/dsh-laptop/portal/start.sh` → `http://127.0.0.1:8790/` и `/health`
  (200 — всё зелёное, 503 — причина в JSON).
- Проверки: `node infra/dsh-laptop/check.mjs --run-preflight` — DSH, профиль,
  Ollama, теги, подтверждения, preflight; те же данные рисует страница.
- Повторный запуск bat — это же и сброс: sshd переиспользуется, конфиг сохраняется в бэкап и возвращается при отказе; туннель молчит — перезапустить мост.
- Управление с сервера: `infra/dsh-laptop/windows/control-bridge.bat` от администратора ставит
  OpenSSH-сервер с ключом агента и только loopback — дальше установку ведёт агент через туннель 8411.
- Границы: без моста теги читаются только, `plane-mcp` выключен до PAT и `uvx`,
  `stratum-mcp` ждёт `STRATUM_MCP_TOKEN`; прод, `ufw` и серверные секреты не трогаются.

Механика и грабли — [docs/local-dsh-laptop.md](../local-dsh-laptop.md).

# Правила для обоих

- Пакет живёт в `infra/<имя>`, версия — semver, изменения — в `CHANGELOG.md`.
- Слоты интерфейса регистрируются только с уникальным `id` и тестом на `priority`.
- Никакой сети, `eval`, `child_process`, чтения секретов: `@stratum/control` пишет только
  в `docs/audit/`, `@stratum/approval-telegram` — только журнал и запрос в свой `tgbridge`.
- Host-правка = перезапуск DSH; впредь проверять `dsh --dump-config` на копии профиля
  и тестовый запуск, иначе плагин может молча не смонтироваться.

## Адаптер Spiral

`@stratum/spiral-adapter` — тонкий слой контракта v1 между Spiral и DSH: версия, плагины, события, approvals, credentials, hot reload и headless.

`createAdapter` и `createCtxHost` не читают секреты и не открывают сеть; `runAction` спрашивает существующий approval-путь для C/D и пишет journal-callback для A/B.

Пакет пока проверен на fake host и fake ctx; живое подключение к плагину — отдельный шаг.

`@stratum/spiral-adapter` теперь содержит `boundary.js`: WAL-журнал intent → started → outcome, привязка approval и восстановление `unknown`; `runAction` делегирует в него.

WAL пишется до эффекта: `intent → started → outcome`; ошибка журнала блокирует мутацию, сбой после эффекта даёт `unknown`, а не успех.
Гарантия — at-most-once; exactly-once не обещается, пока у эффекта нет идемпотентного ключа/проверяемого состояния.
Живой DSH reload/kill и файловая блокировка между процессами пока не проверялись.

`@stratum/spiral-home` 0.4.0 (история; 0.5.0 — ниже): вкладки «Обзор», «Живая схема», «Плагины» и «Финансы» в панели Spiral. Схема строится из реального снимка проекта: этапы, текущий/следующий, счётчики заявок/заметок/событий. Вкладка «Плагины» показывает доступные плагины как папки-группы из реального реестра кода и их `package.json`: имя, версия, описание, статусы тестов/ревьюера/полигона и ссылку в реестр; поиск/фильтр, только чтение. Вкладка «Финансы» — read-only снимок: кольца (кэш/регламент/субагенты), модели, топ сессий, балансы DeepSeek/OpenRouter и ручные пополнения; ключи только на хосте. Токены, быстрое меню и языковой пакет — следующие маленькие кусочки; выдуманных цифр нет.

`@stratum/spiral-finance` 0.1.0 (ядро; вкладка — в Spiral UI 0.4.0, отдельно не установлен): read-only снимок `finance-snapshot/1` — сессии/токены/модели/дни МСК, регламент по `docs/tasks/registry.json`, субагенты, прайс DeepSeek и ручные пополнения; отсутствующая цена — «нет цены», а не ноль. 10 тестов ядра + тесты Spiral UI. Вкладка и маршрут готовы; бюджет/алерты, ROI и аномалии — следующие срезы E6.2.

- Ядро: `infra/spiral-finance/core.mjs`, провайдеры: `providers.mjs`, прайс: `docs/finance-prices.json`, контракт `finance-snapshot/1`.
- Остаток честно `null`, если валюта не USD, провайдер/цена неизвестны или на провайдера несколько аккаунтов; пополнения — ручной журнал `var/finance/topups.json`.

## tool-restrict для пресетов (16.12.2026)

В `infra/spiral-home/presets/tool-restrict/` — Cordis-плагин для пресетов инструментов: слушает `agent/created` и вешает `agentCtx.tools.restrict({allow, deny})` через `agentCtx.effect` (глобально нельзя — DSH бросает ошибку; в preset-scope restrict маскировал и инструменты пресета — живой замер 17.12 с `allow: []` дал только `edit`/`read`, а явные имена в preset-scope не проходят проверку); пустой конфиг без `allow`/`deny` — no-op. В патчах всех четырёх пресетов (`minimum`/`admin`/`planner`/`developer`) явный `allow`: инструменты пресета + `tool_search` — 17/20/20/28 имён (у `developer` не входит `interrupt_agent`, отключённый `interrupt: false`); оценка схем — 2 714/2 903/2 903/5 292 токенов. Живой замер 17.12 после рестарта DSH 20:55 UTC и применения: Flash видит 10/2 942 (`minimum`/`admin`/`planner`) и 12/4 316 (`developer`) — горячие + `tool_search`; остальные не-горячие (включая `read_image`) скрыты до `tool_search` в `@stratum/deferred-tools`; `memory_search` достижим через `tool_search` (21:01 UTC → `docs/offsite-backup.md`); `preset-report --probe` — «сходится». Откат — удалить строку. Тесты — `infra/spiral-home/test/tool-restrict.test.mjs` (5/5) и `presets.test.mjs`.

- Снятие ограничения привязано к `ctx.effect`: остановка плагина или агента снимает фильтр автоматически.
- События `dispose` в Cordis нет — подписка на него была бы мёртвой и тест проверял бы не то.
- Живой профиль без `tool-restrict` требует вставки патча с бэкапом и рестартом DSH; откат — удалить строку из пресета.

## Пресет «Минимум» для Spiral UI (16.12.2026)

В `infra/spiral-home/presets/` лежит `minimum.patch.yml` — пресет агента `minimum` («Минимум», order 10), сделанный из канонического `ptc.patch.yml` DSH (пока базис, состав плагинов не урезан — следующий шаг). Включение — патчем в профиль (владелец/ConfigEditor), замер — `node scripts/token-report.mjs --schema` в новой сессии; смена набора инструментов сбрасывает prefix-кэш, применять только с новой сессии.

## Пресеты: «Минимум» урезан (16.12.2026)

- В «Минимуме» остались только базовые инструменты: bash/fs/fs-search/jobs, goal/todo/ask-user, compaction.
- Убраны скиллы, планировщик, делегация/субагенты, web, office, present и plugin-manager — меньше схемы в начале запроса.
- MCP-клиенты в «Минимум» не входят: они подключаются только в пресетах «Админ» и «Планер».
- Замер: `node scripts/token-report.mjs --schema` в новой сессии; смена набора инструментов сбрасывает prefix-кэш, применять только с новой сессии.
- Живой замер 16.12: `minimum` до deferred/tweaks был **40 инструментов, ≈7,3k токенов**; после deferred/tool_search в профиле — **10 инструментов / ≈2 942** (ledger:346). `tool-restrict` 16.12 с `allow: []` в живом профиле 17.12 дал только **2 инструмента** (`edit`/`read`) — баг исправлен: allow в agent-ctx + `tool_search`; 17.12 после рестарта 20:55 UTC и применения — Flash 10/2 942 (`minimum`/`admin`/`planner`), 12/4 316 (`developer`); `memory_search` проверен live через `tool_search` (→ `docs/offsite-backup.md`), `read_image` и другие не-горячие скрыты до `tool_search` (`deferred-tools`); `preset-report --probe` — «сходится».
- Отдельный бандл `@stratum/dsh-stratum-mcp` удалён из профиля 16.12 (оставался отключённым): инструменты Stratum доступны через сервер `stratum` MCP-шлюза.

## Пресеты «Админ»/«Планер»/«Разработчик» и вкладка «Твики» (16.12.2026)

- В `infra/spiral-home/presets/` лежат `minimum.patch.yml`, `admin.patch.yml`, `planner.patch.yml`, `developer.patch.yml` — по образцу канонического `ptc.patch.yml`; MCP-клиент (`@deepseek-ai/dsh-mcp-client`, один шлюз `spiral_gateway`) есть только у «Админ» и «Планер», у «Минимум» и «Разработчик» его нет.
- Цены схемы инструментов (оценка `scripts/preset-report.mjs`, Linux): «Минимум» 2 714 (16), «Админ» 2 903 (19), «Планер» 2 903 (19), «Разработчик» 5 292 (27); каталог — `presets/catalog.json`, проверка — `node scripts/preset-report.mjs --check`.
- `@stratum/spiral-home` 0.5.0: вкладка **«Твики → Пресеты»** — список наборов с ценой в токенах, состоянием подключения из ростера, предупреждением «смена набора сбрасывает prefix-кэш; только новая сессия» и кнопкой «Новая сессия в режиме X» (создаёт сессию через `uiWorkspace.startSession` с `agentPreset`); снимок `/api/stratum-spiral-home/state` отдаёт `presets`.
- `@stratum/spiral-home` 0.7.0: вкладка **«Память»** — read-only снимок здоровья в том же `/api/stratum-spiral-home/state` (кэш 30 с, без новых HTTP-запросов): блок **«Требует внимания»** с командами догона и копированием, одно кольцо показывает свежесть индекса ≤36 ч, Hit@1 ≥8/12 и Hit@5 ≥10/12; рядом 7 проверок с целями и четыре вкладки типов памяти — «Смысловой индекс», «Карта знаний», «История сессий», «Лёгкая память». На вкладках — **здоровье индексных таблиц** (JSON/замок/partial, SQLite `quick_check`/страницы/сироты/дубли/VACUUM, файлы карты и recall), **телеметрия сборки** (прогресс/ETA/таймер), файлы к пересборке (до 12), спарклайны истории из `var/state/memory-health.json` (`scripts/memory-health.mjs --record`).
  Статусы, легенды колец и подсказки «как догнать» внутри вкладки; тесты `infra/spiral-home/test/` (35) и `scripts/memory-health.test.mjs`.
- Скиллы: описания проектных скиллов сокращены (каталог `<available_skills>` 4004 → 2709 символов, 19 скиллов), «Разработчик» режет встроенные описания до 100 символов; бюджет контекста — `docs/token-budget.md`, проверка — `node scripts/context-budget.mjs --check` (на 16.12 18:14 МСК: AGENTS 7 880 байт ≈ 2 074 + скиллы 200 + ядро 4 318 + MCP-шлюз 188 ≈ 6 780 токенов — оценка; скрипт печатает источник и время среза).
- Deferred для Flash: `@stratum/deferred-tools` с `tool_search` добавлен и включён соседними сессиями 16.12; открыт контрольный A/B на ≥10 длинных сессиях. Gemini-ключ снят с долга 16.12 владельцем (`inbox/duty/ledger.md:310,319`), отдельного действия не осталось.

## Плагины экономии токенов (16.12.2026)

- `@stratum/no-ai-window` 0.2.0 — мягкое красное окно решений: пункт «Проверка» в сайдбаре, поля «Вердикт / Что даст правило / Затрата / Анализ / Максимально без ИИ / Где нужен ИИ»; хост-маршруты `/api/stratum-no-ai/state` и `/check`, считает детерминированно, 0 токенов модели. Ядро то же, что у CLI `scripts/no-ai-check.mjs`.
- `@stratum/agent-diet` 0.1.0 — недельный страж `AGENTS.md`: размер/токены/разделы/тренд, маршрут `/api/stratum-agent-diet/state`, CLI `scripts/agents-diet.mjs` шлёт отчёт почтой SMTP и в Telegram «Сэкономлено».
- `@stratum/deferred-tools` — твик deferred loading для DeepSeek Flash; 0.3.0 с `tool_search`, активацией и чтением твиков описана ниже; 0.1.0/0.2.0 — промежуточные версии.
- `@stratum/spiral-guards` 0.1.0 — плагин-обёртка стражей на математике: `GET /api/stratum-spiral-guards/facts` запускает `scripts/guard-facts.mjs --json`, 0 инструментов и 0 токенов модели; параметры `card`/`session` валидируются.
- `@stratum/one-gate` 0.1.0 — одна кнопка/CLI-вызов запускает все локальные проверки и возвращает один короткий итог; без модели и сети, таймауты и параллельность.
- Локальная ИИ: `scripts/local-ai.mjs --timeout-ms`; A/B `scripts/token-tweaks-ab.mjs` считает до/после и умеет необязательный черновик qwen с таймаутом 30 с и фолбэком.
- Все пакеты — отдельные в `infra/dsh-*`, чтобы утащить в проект целиком; тесты семи пакетов — 33/33 (`node --test infra/dsh-{no-ai-window,agent-diet,deferred-tools,spiral-guards,token-tweaks,session-handoff,one-gate}/test/*.test.mjs`). Диета AGENTS: 12 598 → 7 916 байт по правилу `docs/agents-diet-rules.md`.

## Стражи на математике как плагин (16.12.2026)

- `@stratum/spiral-guards` 0.1.0 — отдельный пакет `infra/dsh-spiral-guards`: маршрут `GET /api/stratum-spiral-guards/facts` запускает `scripts/guard-facts.mjs --json` и отдаёт факты для Логика, Навигатора и Методиста.
- Инструментов в схеме нет: **0 модельных вызовов на запрос** и 0 токенов схемы; сам расчёт — локальный скрипт, сеть не используется.
- Параметры `card` (только `docs/sessions/*.md`) и `session` валидируются; тесты 2/2; установка — после синхронизации `/workspace` и рестарта DSH.

## Deferred v0.2: tool_search и только Flash (16.12.2026)

- `@stratum/deferred-tools` 0.2.0 — для сессий `deepseek-official`/`deepseek-flash` в схеме остаются горячий список (13 инструментов) и `tool_search`; остальные инструменты скрыты до поиска.
- `tool_search(query, limit?)` ищет по имени/описанию, возвращает имена и активирует найденные на следующий шаг — agent loop добавляет их через `tool-addition`; найденные схемы доступны модели со следующего шага.
- Другие модели/провайдеры получают полный набор без изменений; откат — dispose/снять строку плагина.
- Тесты 7/7 (0.3.0); установлен в профиль 16.12; после рестарта 17.12 20:55 UTC живой Flash проверен: hot-list + `tool_search` (см. «Пресеты» выше).

## Твики экономии и окно перехода (16.12.2026)

- `@stratum/token-tweaks` 0.2.0 — вкладка «Экономия» с галками: ранняя компакция (0.4/0.06), короткий прунер (4096), скрытие `skill`/`subagent_fork`/`subagent`/`workflow` за `tool_search`; настройки в `var/token-tweaks.json`, маршруты `/api/stratum-token-tweaks/state` и `/set`.
- `@stratum/deferred-tools` 0.3.0 — читает твики на первом шаге новой сессии; по умолчанию `skill` и `subagent_fork` уже скрыты (≈0.5k токенов схемы), меняется галками.
- `@stratum/session-handoff` 0.2.0 — вкладка «Переход»: напоминание «1 вопрос = 1–3 шага», handoff ≤40 строк из последнего лога и долгов, кнопка открывает новую сессию с готовым промтом (файл вместо простыни).
- AGENTS: проект 11 164 → 7 916 байт, глобальный 6 653 → 2 660 байт; детали — в docs/agents-details.md и docs/no-ai-first.md.

## Один гейт, авто-окно и локальная ИИ (16.12.2026)

- `@stratum/one-gate` 0.1.0: вкладка «Гейт» и маршруты `/api/stratum-one-gate/state|run`; один вызов — тесты `infra/dsh-*`, секреты, ссылки, каталог, реестр, бюджет, инвентарь, карта знаний, сессии, portal-sync; результат одним JSON/строкой, без модели.
- `@stratum/no-ai-window` 0.2.0: серверный хук `agent/pre-step` сам считает и добавляет красное окно notice в шаг до модели; 0 токенов на расчёт, `auto:false` отключает.
- A/B: `node scripts/token-tweaks-ab.mjs --days 14 [--json] [--local-ai]` — до/после, смешанные сессии отдельно, предупреждение при <10 сессиях после; локальная ИИ необязательна (таймаут 30 с, фолбэк на детерминированный отчёт).
- Безопасная разгрузка локальной ИИ: короткие резюме/черновики/классификация — только вне критического пути, с таймаутом и фолбэком; решения, секреты, код и блокирующие шаги — не отдавать.

## Вкладка «ИИ-разгрузка» и статья о мини-ИИ (16.12.2026, портал 1.42.6–1.42.7)

- `@stratum/token-tweaks` 0.2.1: вторая вкладка «ИИ-разгрузка» с галками: мастер локальной ИИ, черновик handoff, приоритизация долгов, извлечение фактов, пояснения к A/B/ошибкам, черновик отчёта. Задачи идут через qwen2.5:1.5b, таймаут 30 с (handoff 12 с), num_predict 120, при выключенной галке/сбое — детерминированный фолбэк; облако не тратится.
- `@stratum/session-handoff` 0.2.1: галка `localAiHandoff` смягчает «Что сделано» в handoff (таймаут 12 с, num_predict 80); при сбое — прежний детерминированный файл ≤40 строк.
- `scripts/local-ai-tasks.mjs`: CLI задач (debts/facts/explain/report/handoff), `scripts/token-tweaks-ab.mjs` читает галку `localAiExplain`.
- Вкладка собирает новые задачи из списка; существующие `log-watch.mjs`, `memory-search.mjs` (bge-m3) и `portal-meaning.mjs` остаются независимыми.
- В копилке статей: тема №96 «Локальная мини-мини-мини ИИ — часть 2: если начать и понять, мини может стать макси».
- Второе мнение Perplexity: сенсор на ноутбуке снова отвечает (`probe`: 4 инструмента, `sensor_usage` ок); документ готов к отправке владельцем.

## Админ-операции скриптами и мост ноутбука (16.12.2026, портал 1.42.9)

- Правило владельца: деплой, выкладка, установка/обновление плагинов, рестарт/откат, бэкап, синхронизация и проверки — только скриптами/командами (0 токенов ИИ); ИИ выбирает и читает итог. Список — `docs/admin-scripts.md`.
- Мост ноутбука одним файлом: самодостаточный `infra/laptop-bridge/laptop/bridge.bat` (сам запрашивает администратора; PowerShell встроен) — без аргументов поднимает `pwm serve-mcp` и ssh-туннель вместе, туннель переподключается сам; режимы `-Status`, `-InstallTask`, `-Stop`, `-RemoveTask`, `-Sensor`, `-Tunnel`.
- Автозапуск (27.12): задача `dsh-laptop-bridge` при входе пользователя (AtLogOn, Highest) запускает единый комбайн `C:\Users\vdove\Desktop\ioainet_io\tunnels-all.bat`; `bridge.bat -InstallTask` остаётся отдельной настройкой только моста. Состав комбайна — `infra/dsh-laptop/README.md`.
- Ранее `-InstallTask` был только у `bridge.ps1` (исходник в репозитории; для работы bat не нужен) без настроек батареи и без подтверждения установки на ноутбуке.
- Фикс 1.42.10: `@stratum/token-tweaks` 0.2.2 отдаёт в state версию 0.2.2 (таймаут 60 с), `scripts/dsh-install-plugins.sh` ставит с новым штампом без ручного mkdir бэкапа.


### Бюджет сессии в рамке (17.12.2026)

- `@stratum/session-handoff` 0.2.2 — рамка «Бюджет сессии» под полем ввода (`conversation.composer.dock`): контекст в процентах, доля кэша, экономия токенов на шаг и за 5 шагов.
- Порог показа: контекст ≥ 65% ИЛИ 25 запросов при давлении ≥ 80k ИЛИ экономия ≥ 60k токенов на шаг; кнопка «Сделать handoff и перейти» создаёт файл ≤ 40 строк и открывает новую сессию с готовым промтом.
- Данные берутся из лога (`assistant/message.data.usage` и `request/context.data.contextWindow`), расчёт без ИИ; live-установка — после мержа и рестарта DSH.

### Фикс 0.2.2 и установщика (16.12.2026)
- `@stratum/token-tweaks` 0.2.2: `/api/stratum-token-tweaks/state` снова отдаёт `version: "0.2.2"` — исправлен `VERSION` в `index.js` (таймаут 60 с).
- `scripts/dsh-install-plugins.sh` ставит новым штампом без ручного `mkdir` бэкапа; `--rollback` возвращает каталог из бэкапа.
- Проверка: `node --test scripts/dsh-install-plugins.test.mjs` (1/1), после рестарта — `verify-local-ai-022.mjs`.

### Мост ноутбука: исправлен один файл (1.42.11)
- `bridge.bat`: PowerShell в base64 (`rem B64:` строки) и CRLF — cmd не исполняет встроенный скрипт, окно больше не закрывается с ошибками.
- Один файл для ноутбука: скачать из main и запустить в админ-PowerShell; `bridge.ps1` — исходник, сборка `node scripts/build-bridge-bat.mjs`.
- Проверка: `-Status` (pwm, :8000, ключ, sshd, туннель, задача), `-All` держит окно туннеля.

### Опыт и защита операций (1.42.12)
- `scripts/op-guard.sh`: общий каркас «бэкап → выполнение → проверка → откат» с журналом и кодами сбоев 2–6.
- Реестр опыта `docs/experience/registry.json`: 9 записей «урок → правило → где проверяется»; проверка — `node scripts/experience.mjs --check`, поиск — `--query "…"`.
- Новые записи и новые защищённые операции добавляются вместе с проверкой в том же PR.

### Ритуалы, AGENTS и шаблон моста (1.42.13)
- `scripts/agents-rule-guard.mjs` в one-gate: новая строка AGENTS.md обязана иметь ссылку на док или скрипт/команду (сравнение с origin/main).
- `scripts/session-ritual.mjs --start` — чек-лист ритуала, `--check` — карточка ветки, индекс и журнал Спирали одним вызовом.
- `docs/templates/external-bridge.md` — переиспользуемый шаблон внешнего моста (один bat, probe, автозапуск, откат).

### Кнопка AGENTS и карта инструментов (1.42.14)
- В панели «Гейт» DSH — кнопка «Проверить AGENTS»: страж правил (`agents`) + диета AGENTS (`agents-diet`), 0 токенов; в общий гейт добавлены `agents-diet` и `tools-map` (13 проверок).
- `docs/tools/registry.json` + `scripts/tools-map.mjs` (`--check/--write/--query`): единая карта инструментов, встроенная в уже существующую вкладку портала «Инструменты».
- По второму мнению не плодим новый пульт и не даём UI право запускать команды: комбайн — это `one-gate`, карта — read-only; шаблон моста остаётся эталоном до второго моста.

### Карта правил и one-gate 0.1.2 (1.42.15)
- `scripts/rules-map.mjs` (`--check/--write/--list/--query`) собирает таблицу из `docs/rules/registry.json` (25 правил) и разделов `AGENTS.md` (32) в `docs/portal/rules.md`; вкладка портала «Карта правил» (`/rules.html`) стоит рядом с «Инструменты».
- В общий `one-gate` добавлена проверка `rules-map` (14 проверок): карта не отстаёт от реестра правил; то же — в preflight и CI.
- Обновить карту после правки правила: `node scripts/rules-map.mjs --write`; `rules-check` остаётся проверкой реестра.

### Локальная память и memory_search (16.12.2026)
- `scripts/memory.mjs` — лёгкий локальный каталог FTS5/BM25 по docs, карточкам, inbox и выжимке recall: `--build/--stats/--query/--accept`; индекс `.cache/memory/memory.sqlite` (600), сборка секундная и инкрементальная, без модели и сети.
- `@stratum/memory-local` — host-плагин с одним инструментом `memory_search` (топ-5 путей/строк/фрагментов, ≈129 токенов схемы); в `plugins` всех четырёх пресетов; установка — скриптом `scripts/dsh-install-plugins.sh` после мержа.
- `scripts/dsh-profile-presets.mjs` — механическая вставка патчей пресетов в `cordis.patch.yml` профиля: `--check` (dry-run), `--apply` (бэкап `*.bak-presets-*` 600 → запись → проверка YAML → авто-откат), `--rollback`; старая секция `preset-minimum` заменяется без дубля; рестарт DSH — отдельно `dsh-restart-guard.mjs`.
- Страница «Память» дополнена лёгким слоем: `docs/memory-local.md` (замер 8 вопросов 6/8, границы, откат); ночной `refresh.sh` догоняет лёгкий FTS5 и пишет историю здоровья через `scripts/memory-health.mjs --record`.
- `@stratum/memory-local` 0.1.0 установлен в живой профиль и в `plugins` всех четырёх пресетов; пакет дополнен `DETAIL.md` и `LICENSE` (MIT) — стандарт своих плагинов теперь выполнен.
- Выжимка `recall` — постоянный `.cache/recall/corpus.tsv` (переживает рестарт); `scripts/memory.mjs --maintenance` (integrity_check, optimize, VACUUM) и пересборка recall идут ночным `infra/memory-search/refresh.sh`.
- Пресеты `minimum|admin|planner|developer` в живом профиле; живой замер и `memory_search` проверяются в сессии с выбранным пресетом (отчёт — `docs/experiments/tool-presets.md`).

### Spiral UI в сайдбаре (17.12.2026)

`@stratum/pwa-brand` 0.4.1 больше не перекрывает слоты `sidebar.brand.mark` и `sidebar.brand.name` — в сайдбаре штатные DeepSeek-лого и надпись; PWA-ассеты остаются в `index.js`
(priority -10): знак `/favicon.svg`, имя **Spiral UI**, слоган **«Математика внутри»**.
Платформа — Spiral OS; DSH остаётся движком и в имя пользовательского продукта не входит.

### Твик с галкой: тихие рестарты и разрывы (17.12.2026)

`@stratum/token-tweaks` 0.2.3: галка **autoContinue** («Тихие рестарты и разрывы», по умолчанию
включена) — автодосылка после рестарта и переподключение после разрыва закрываются сами,
без внимания человека; снятая галка отключает автодосылку и показывает чип связи.
Правило проекта: автоматика, которую можно выключить, — твик с галкой (`AGENTS.md`, `docs/agents-details.md`).

### Рамка «Бюджет сессии» стала динамической (17.12.2026)

`@stratum/session-handoff` 0.2.3: блок под полем ввода тянется по тексту (ширина/высота, перенос строк) и показывает
**попадание в кеш**; при пороге контекста/запросов/экономии появляется кнопка «Сделать handoff и перейти».
Автопереход по кружку 100% не выполняется — переход только по кнопке; кружок показывает заполнение контекста.

**21.12.2026 — кольцо и полоска handoff (`@stratum/session-handoff` 0.2.4).** Кольцо процента и компактная полоска
заполнения контекста живут в одной строке дока; подпись «пора переносить» появляется только на пороге и называет
причину (контекст, токены, запросы или экономия), в тихом режиме — нейтральная полоска с tooltip (проценты и
абсолютные токены). Решение — `docs/decisions/2026-12-21-handoff-indicator.md`.

### Итог шага «Без ИИ» (17.12.2026)

- Правило **R-27**: в каждом рабочем шаге план содержит пункт про анализ без ИИ (предпоследний «Итог сессии: ИИ/математика»), а в чате после блока — строка «Без ИИ: …» (что и как сделано без ИИ и что можно было скриптом).
- Инструмент `scripts/session-ai-review.mjs` (вкладка «Инструменты»): `--write` собирает механику без ИИ и пишет уникальный файл сессии `YYYY-MM-DD-session-ai-review-<session>.md`, `--check` проверяет заполненное суждение; `@stratum/token-tweaks` 0.2.5 — галка `stepNoAiSummary` (по умолчанию вкл), потребитель `@stratum/no-ai-window` 0.2.1 добавляет напоминание в шаг.
- В Spiral UI появилась вкладка «Без ИИ»: правило, инструмент и последний итог сессии (read-only); активация плагинов/таба — после тихого рестарта DSH.

### Follow-up «Без ИИ» и защита vision-guard (17.12.2026, PR #981+)

- `@stratum/vision-guard` 0.1.1 (staging `20261217-step-ai-013`): `tools.guard` проверяет только цели `write/edit` и патча `apply_patch`, а не содержимое документов; bash-команды с переменными/`ln` по `token-tweaks`/`vision-guard`/`.dsh` запрещены; fallback `tools/pre-execute` получил ту же проверку. Документы с упоминанием имён файлов (AGENTS, docs) снова редактируются.
- `scripts/session-ai-review.mjs --check` требует ≥3 заполненных из 5 пунктов суждения с поддержкой многострочного ответа; тест проверяет наличие R-27 в AGENTS/доках/реестре и напоминание `Без ИИ (шаг)` в no-ai-window; тесты 5/5.
- Синхронизированы docs/plan-and-goal (уникальное имя файла отчёта и `--check`), история отката на `portal-v1.44.3`, docs/dsh-plugins (37 тестов Spiral UI, token-tweaks 0.2.5), DC-123; активация плагинов — по-прежнему в тихое окно DSH.

### Runtime-барьер vision (17.12.2026)

- `@stratum/vision-guard` 0.1.0 — host-барьер vision: после рестарта DSH `read_image` будет скрыт из схемы и запрещён `tools.guard`, а `agent/pre-step` заменяет новые image-блоки (до записи в журнал) на текст «сначала OCR/скрипты» (`scripts/image-info.mjs --ocr`, `pdf-text`, `web-text`); allow — только явно (`/root/.dsh/vision-guard.json`, маршрут с маркером или конфиг). Уже записанные в историю картинки не переписываются — для гарантии нужна новая/очищенная сессия.
- `@stratum/token-tweaks` 0.2.4 — галка **«Барьер vision (read_image)»** (`visionGuard`, по умолчанию включена) во вкладке «Экономия»: снятая галка разрешает vision/read_image.
- Образ `stratum/dsh:0.2.2-rc.5-pwm3` с tesseract 5.3.0 (rus/eng/osd) собран и проверен; compose-цель pwm3, применение стека и рестарт — в тихое окно. **Обновлено 18.12:** pwm3 применён 16:10:22Z (рестарт 16:10:37Z), повторный рестарт 16:54:44Z после выкладки Spiral UI 0.9.3; см. `docs/history/2026-12-18-prod-actions.md`, PR #1065 https://github.com/vdovets/Stratum/pull/1065 и `docs/history/2026-12-18-spiral-093-portal-1471.md`.
- Статус 17.12: плагин и галка staged в `plugins-live`/профиле (бэкап `20261217-vision-guard-010`), `dsh --profile web --dump-config` видит `stratum-vision-guard`; до рестарта DSH живой процесс на старых модулях. Проверка и откат — `docs/history/2026-12-17-vision-guard-image.md`.

### Картинки из чата (17.12.2026, PR)
- `@stratum/vision-guard` 0.1.2 (в PR, НЕ установлено): вложения владельца в сообщении (`role: 'user'`) больше не вырезаются — картинка из чата уходит модели; `read_image` и image-блоки не из сообщений пользователя по-прежнему под барьером.
- Причина: 0.1.x заменял вложение на «изображение не передано» без пути/OCR; сценарий «прислал скриншот → разбери» ломался.
- Строгий режим — `allowUserImages: false`; тесты 7/7; установка/рестарт — тихое окно.
- `@stratum/vision-guard` 0.1.3 (21.12, в PR): bash-guard различает чтение и запись — не рубит `2>&1`/`2>/dev/null`/упоминания имён файлов состояния; снятие плагина выключает фильтр схемы даже при чужом wrapper `tools.definitions`.
- `@stratum/deferred-tools` 0.3.1 (21.12, в PR): та же защита снятия при чужом wrapper; `@stratum/no-ai-window` 0.2.2 — «старт новой сессии» ≈8,5k из `newSessionPrompt` отдельно от среднего запроса 14 дн. ≈346k, окно не дублируется на следующем шаге того же сообщения.
- `@stratum/control` 0.8.2 (21.12): `profiles/*/package.json` и `pnpm-lock.yaml` читаются без вопроса (сверка плагинов), `cordis.patch.yml` и бэкапы защищены.
- `@stratum/control` 0.8.3 (21.12, в `main`, не активировано до рестарта DSH): `write`/`edit` в `.dsh/plugins-live/`, `.dsh/profiles/` и `.dsh/AGENTS.md` требуют явного разрешения владельца в любом режиме — живой профиль и live-плагины агент не правит мимо скриптов.
- Скелет-гейт: `node scripts/skeleton-guard.mjs` проверяет обязательные файлы, единый канон плана в 5 источниках, валидность скилов, версии плагинов и бюджет контекста; встроен в preflight и pr-ready; `node scripts/plugin-versions.mjs --check` — отдельно про версии.
- Скилы `goal-plan`/`zodchy` снова загружаются (битый фронтматтер исправлен), добавлен `scripts/skills-check.mjs` в preflight/pr-ready; канон плана один: предпоследний пункт «Итог сессии: ИИ/математика», последний «Портал: …».

## `@stratum/push` 0.1.2 (17.12)

- У уведомлений хода, подтверждения, вопроса, фонового задания и ошибки инструмента есть кнопка «Открыть сессию» (Web Push actions); service worker открывает `/?session=<id>`.
- iOS действия в уведомлениях не показывает — остаётся тап.
- Кнопка только открывает приложение и не меняет ход; «Отменить» из уведомления не делается — отмена есть в вебе и боте.
- Хост-плагин по-прежнему не отвечает на подтверждения и вопросы: `next()` оставляет решение интерфейсу.

## Spiral UI 0.9.3 — вкладка в URL и «Повторить» при ошибке (18.12.2026)

- Активная вкладка Spiral UI сохраняется в URL (`?tab=noai`) и восстанавливается после обновления/`popstate`; «Обзор» убирает параметр.
- В «Экономии» и «Обновлениях» при ошибке локального запроса есть кнопка «Повторить» (`data-spiral-retry`).
- Версия плагина 0.9.3, тесты 69/69.

## Spiral UI 0.9.2 — live-вкладки и «Без ИИ» в main (18.12.2026)

- В `origin/main` перенесено живое дерево Spiral UI: `selfdev`, `scheme`, `scripts`, `economy`, `checks`, `updates`, `history`, `handoff`, `claims/notes/events/portal` и «Диспетчерская».
- Возвращён `noAiSnapshot` в `/api/stratum-spiral-home/state`: вкладка «Без ИИ» снова получает R-27, инструмент `session-ai-review` и последний итог сессии; версия плагина 0.9.2, тесты 67/67.
- Выкладка в live — `scripts/dsh-spiral-home-deploy.sh --apply` с бэкапом и откатом; активация после рестарта DSH (тихое окно); журнал — `docs/history/2026-12-18-spiral-live-tabs-main.md`.

## Spiral UI 0.9.0 — «Диспетчерская» и «Редакция» (18.12.2026)

- В шапке Spiral UI — кнопка **«Диспетчерская»**: раскрывает выпадающий реестр работ и квот (не список сессий): квоты WIP (PR ≤2, заявки ≤3, вопросы ≤5), карточки по состояниям, «без Долги», долги ledger, очередь работ из `session-dispatcher --advice` с причиной, вопросы владельцу.
- Хост-маршрут `GET /api/stratum-spiral-home/dispatcher` — только чтение, вызывает `scripts/session-dispatcher.mjs --inventory --json` и `--advice --json` (0 токенов ИИ), кэш 60 с, `?refresh=1` — пересчёт; ошибки показываются текстом, а не нулями.
- В ветке PR `0.9.1` (этап 1, только чтение; в живом профиле — 0.9.0 до выкладки): очередь закрытия пронумерована шагами 1, 2, 3… (`order`) по приоритету; кнопки **«Все / PR / Заявки / Вопросы»** — активные фильтры со списками (PR с проверками/ревью, живые заявки с TTL, вопросы с вариантами и рекомендацией). Кнопка **«Открыть сессию»** и двойной клик по строке открывают чат сессии через `uiWorkspace.openSession(sessionId)` — только по явному id карточки/заявки; без id — ручной выбор похожей сессии через `session/list` (без автоперехода и без создания новой сессии). Записей и авто-отправки промтов в этапе 1 нет.
- Этап 1 проверен модульным тестом с mock React (клик фильтра, двойной клик, `openSession`, ручной список кандидатов) и смоуком `dispatcherData`; в интерфейсе после выкладки — ручная проверка.
- Вкладка **«Редакция»** — очередь статей из `journal/topics-backlog.md`: темы с номером, статусом, описанием и источниками, счётчики «в очереди / опубликовано»; только чтение, ошибки чтения показываются текстом. Статья о диспетчере — тема №97 в этой очереди.
- Проверка: `node --test infra/spiral-home/test/*.test.mjs` — 52/52; `scripts/session-dispatcher.test.mjs` — 13/13; `dispatcherData` на живом репозитории — 215 работ (с двумя новыми карточками), 7 PR, 1 живая заявка, ошибок 0, в срезе 30 работ (3 с id сессии); `portal-sync --check`, `one-gate` — зелёные. Проверено: 18.12 11:50–11:51 UTC — `/dispatcher` и `/editorial` → 200, тема №97 в очереди (14 тем, 7/7), кнопка и вкладка есть в отданном клиенте; рестарт DSH 11:45:12 UTC, бэкап `.cache/backups/20261218-spiral-dispatcher/spiral-home`, журнал `docs/history/2026-12-18-spiral-dispatcher-live.md`.

`@stratum/spiral-home` 0.9.4: вкладка «Аудит» — read-only снимок `var/context-audit.json` (`scripts/context-audit.mjs`): токены, кэш-хиты, серверы/инструменты, части промпта, оценка стоимости, советы; без снимка — «нет данных»; тяжёлый разбор не в запросе.

Вкладка «Аудит» читает только подготовленный снимок `var/context-audit.json`: тяжёлый разбор сессий не выполняется в запросе.
Снимок собирает `scripts/context-audit.mjs`; при отсутствии снимка вкладка честно показывает «нет данных».

Вкладка «Аудит» показывает среднюю стоимость хода из финансового снимка (если он есть) и имеет кнопку «Обновить».
Если снимок финансов другого периода, это явно указано в подписи; цифры не смешиваются молча.
Аудит остаётся read-only: обновление перечитывает подготовленный снимок, а не парсит сессии в запросе.

`@stratum/spiral-home` 0.9.5: в «Твиках» — глобальный GenUI-тир Off/Mini/Standard/Plus через `/api/dsh-genui/prompt`, с подтверждением и предупреждением о сбросе prefix-кэша.
Смена тира пишет аудит в `var/spiral/genui-tier.jsonl`; точная цена — по `token-report`, без выдуманных чисел.
Per-session — отдельный шаг (E6.13 шаг 2), не выдан за сделанный.
E6.22: консольные проверки четырёх обёрток перенесены в Spiral UI 0.10.0 — маршруты `/api/stratum-spiral-home/gate/{state,run}`, `/diet/state`, `/guards/facts`, `/noai/{state,check}` на ядрах прежних обёрток (новый модуль `infra/spiral-home/checks.mjs`); вкладка «Проверки» сводит «Гейт», «Красное окно», «Диету AGENTS» и «Факты стражей».
21.12, Spiral UI 0.10.1: после рестарта DSH включилось CSS-скрытие меню из #1130 — вернули кнопку «Менеджер сессий» (исключение по `aria-label` с «сессий»; остальные панели по-прежнему скрыты); тесты 84/84.
Скрипт `scripts/session-cancel-one.mjs` — отмена зависшей сессии DSH по id через API; применён 21.12, когда сессии зависли перед рестартом (в реестре scripts, каталог 425).
21.12, E6.14 (Spiral UI 0.10.5 + MCP-шлюз, в live; PR #1149, squash 31929fb2): в «Твики» добавлен блок «MCP-серверы шлюза» — список только управляемых серверов из конфига шлюза, тумблеры вкл/выкл через `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle`; выключение убирает инструменты сервера из mcp_servers/mcp_tools/mcp_call для новых вызовов, схема шлюза (3 мета-инструмента, ≈174 токена) не меняется, prefix-кэш не сбрасывается, настройка живёт в памяти шлюза до его рестарта. Шлюз получил `/admin/servers` (GET/POST, 400 для чужих/неверных, ошибки upstream не блокируют). Добавлен пресет «Почта-Календарь» (`mail`) с MCP-шлюзом; всего 5 пресетов (minimum «Минимум»/«Без MCP», admin, mail, planner, developer). Проверка live: рестарт шлюза verify ok (`gateway-check ok { tools: 3, servers: 9 }`), пресеты применены (`dsh-profile-presets --check` — 5), рестарт DSH verify ok (0.10.5, pub 401, presets 5, gatewayServers 9, gatewayTools 3), тумблер `search` выключен/включён через API (в `mcp_servers` — «выключен», `mcp_call` — ошибка), `/state` 0.10.5; `token-report --schema` в текущей сессии — 12 инструментов ≈3.9k токенов (MCP 0, standard), в пресетах admin/mail/planner — 3 мета-инструмента шлюза.
21.12, E6.13 шаг 2 (Spiral UI 0.10.4 + плагин @stratum/genui-session, в live; PR #1147, squash 8d2d879f): персональный GenUI-тир для сессии — Off/Mini/Standard/Plus/как глобально; хук system-prompt/assemble меняет секцию genui:cards только у выбранной сессии; подтверждение, аудит var/spiral/genui-sessions.jsonl, предупреждение о сбросе prefix-кэша; рендерер карточек не меняется.
Проверка: «Твики» → «GenUI-тир для сессии»; GET /api/stratum-genui-session/state (0.1.0, modes off/mini/standard/plus) → POST set confirm: true на тестовом id (off→standard→inherit), аудит в var/spiral/genui-sessions.jsonl; рестарт verify ok (0.10.4, pub 401, тексты тиров 38475/57982/73417, правила 30, скилы 14, задачи 35); бэкапы: Spiral 0.10.3 — .cache/backups/20261221-spiral-home-0104/spiral-home, профиль — inbox/backups/20261221-genui-session-genui-session.
21.12, Spiral UI 0.10.3 в live (PR #1145, squash 9e3e27b3): авто-хук красного окна `agent/pre-step` перенесён из `@stratum/no-ai-window` в Spiral UI (локальное ядро `noai.mjs`, дедуп по `source.kind`, галка `stepNoAiSummary`); скрипт `scripts/dsh-remove-spiral-wrappers.mjs` снимает 4 обёртки из live-профиля с бэкапом/проверкой/откатом.
Проверка: вкладка «Проверки» → «Красное окно» и красное окно в чате приходит один раз (дедуп по source.kind, состояние var/no-ai/last.json); `node scripts/dsh-remove-spiral-wrappers.mjs --status` → deps=0, bundles=0, links=0; рестарт verify ok (0.10.3, pub 401, правила 30, скилы 14, задачи 35); бэкапы: Spiral UI 0.10.2 — .cache/backups/20261221-spiral-home-0103/spiral-home, профиль — inbox/backups/20261221-e622-wrappers-wrappers.
21.12, Spiral UI 0.10.2: Диспетчерская увязана со стражем брошенных сессий — в ответе /dispatcher секция watchdog из var/session-watchdog.json, во вкладке блок «Страж сессий» (подозрительные сессии / чисто / страж не запускался); страж — scripts/session-watchdog.mjs (PR #1138).
Проверка: Spiral UI → Диспетчерская → блок «Страж сессий»; снимок — var/session-watchdog.json (обновляется scripts/session-watchdog.mjs); таймер session-watchdog.timer (каждые 5 мин, `install-session-watchdog-timer.sh --apply`) не даёт снимку устареть.
Обёртки остаются в live-профиле до проверки и отдельного «да» на удаление; авто-хук красного окна (`agent/pre-step`) остаётся в `dsh-no-ai-window` и переносится тем же PR, что и удаление обёрток. Тесты spiral-home — 81, тесты обёрток не тронуты.

## 21.12.2026 — Spiral UI 0.9.6: меню и правила/скилы

- В сайдбаре DSH возвращены штатные DeepSeek-лого и надпись (`@stratum/pwa-brand` 0.4.1); в меню панелей остаётся только кнопка **Spiral UI**, остальные кнопки/«Ещё» скрыты.
- Внутри Spiral UI добавлены вкладки **«Правила»**, **«Скилы»**, **«Задачи»** (read-only из `docs/rules/registry.json`, `.agents/skills/*/SKILL.md`, `docs/tasks/registry.json`); «Проверка»/«Гейт», «Переход», «Экономия», «Плагины» уже внутри вкладок Spiral UI.


## Замер deferred loading (21.12.2026, E6.15)

- `@stratum/deferred-tools` 0.3.1 в live: для `deepseek-official/deepseek-flash` только горячий список + `tool_search`, остальное скрыто до поиска и активируется на следующем шаге через `tool-addition` (DSH Flash-адаптер — `addition-only`); другие модели/провайдеры не затронуты, `tool_search` зарегистрирован только для Flash.
- Отчёт: `node scripts/deferred-report.mjs --limit 300` (только чтение журналов, 0 ИИ): выборка 295 сессий — flash 278, другие 17; порог выгоды (>10k токенов или ≥10 инструментов) — 271 из 278 Flash; первая шапка Flash в среднем 27 инструментов / ≈9 401 токен; `tool_search` — 102 сессии / 167 вызовов, `tool-addition` — 133 сессии / 1 891 добавление / 3 074 удаления; у других моделей `tool_search` — 0.
- Текущая live-шапка Flash: 12 инструментов, `token-report --schema` ≈3.9k токенов; до deferred+шлюза (16.12) — 63.7k/175 инструментов. Отчёт — `scripts/deferred-report.mjs` в main (PR https://github.com/vdovets/Stratum/pull/1151, squash `458d2938`); отдельная выкладка не требовалась. Откат — снять `stratum-deferred-tools` из профиля + рестарт или выключить твики `deferSkill`/`deferSubagentFork`/`deferSubagent`/`deferWorkflow` (применится к новой сессии).


## Бюджет сессии и handoff (E6.16, 21.12.2026)

- Метрика заполнения контекста: DSH 0.2.2 не отдаёт /context/token-meter — это честно указано в интерфейсе и в ответе API (`metricSource: 'session-log-usage'`, `tokenMeter: false`); процент считается по последнему `assistant/message.data.usage` и `request/context.data.contextWindow` из журнала сессии. Порог 65% (для окон ≥500k — абсолютный порог 400k, мягкая ступень 50%/250k, поле `thresholdPct`); напоминание и вердикт приходят в `/api/stratum-session-handoff/state`.
- Кнопка «Сделать переход» (вкладка «Переход» Spiral UI и док «Бюджет сессии» плагина) вызывает `POST /api/stratum-session-handoff/make` с `target: 'docs'` и создаёт карточку `docs/sessions/YYYY-MM-DD-<тема>.md` ≤40 строк: цель/контракт, сделано, ветка/PR, следующий шаг, не трогать, проверки, дифф, сомнения, публикация «нет», долги; имя файла — транслит темы, без перезаписи (`-2`, `-3`). Промт короткий: «Прочитай файл docs/sessions/… и продолжай», длинные простыни в чат не выдаются.
- Тест восстановления: `parseHandoffCard`/`readHandoff` читают карточку обратно (цель, сделано, ветка/PR, следующий шаг, не трогать, промт); сгенерированная карточка проходит `check-session-card` (`scripts/check-session-card.mjs`). Старый формат `inbox/handoff-*.md` доступен как `target: 'inbox'`.
- Версии в live 21.12: `@stratum/session-handoff` 0.2.5 (PR https://github.com/vdovets/Stratum/pull/1153, squash `c8b5b60a`; staging `20261221-handoff-025`, бэкап плагина в `/opt/stacks/dsh/home/profile-backups/20261221-handoff-025/dsh-session-handoff`) и Spiral UI 0.10.6 (бэкап 0.10.5 — `.cache/backups/20261221-spiral-home-0106/spiral-home`; рестарт DSH verify ok, `{"ok":true,"ts":"2026-12-21T15:50:39Z","version":"0.10.6","pub":"401"}`, verify: handoff 0.2.5, карточка 36 строк, presets 5, gatewayServers 9, gatewayTools 3).
- Живая проверка API: `GET /api/stratum-session-handoff/state` → `metricSource: session-log-usage`, `tokenMeter: false`, `contextPct: 40.5`, `thresholdPct: 38` (окно 1M, абсолютный порог 400k), `verdict: time`, `reminder: true`; `POST /make` с `target: docs` → `docs/sessions/2026-12-21-verify-handoff.md`, 36 строк, промт «Прочитай файл docs/sessions/2026-12-21-verify-handoff.md и продолжай», `check-session-card` прошёл, тестовый файл удалён. Откат — `scripts/dsh-install-plugins.sh --rollback 20261221-handoff-025 dsh-session-handoff` + рестарт/бэкап Spiral UI; тесты плагина 13/13, Spiral UI 95/95.

## Регламент → скрипты и «Сэкономлено» (E6.18, 21.12.2026)
- Spiral UI 0.10.7 в live 21.12 (рестарт verify ok, PR https://github.com/vdovets/Stratum/pull/1157, squash `a1ce88f4`): вкладка «Задачи» — блок «Регламент → скрипты»: читает `docs/tasks/registry.json` + `docs/tasks/status.json`, активные DSH-расписания (`storages/schedule.json` / аналог `schedule_list`; промты не отдаются), показывает host-таймеры, дубли host/DSH, классификацию задач (`script` / `script-candidate` / `ai`), для механического кандидата (один `node/bash scripts/...` без текста) — предлагаемый systemd-юнит по шаблону `infra/reglament`, оценку «прогонов/мес × 8 550 токенов пробуждения» и риск, кнопку «Создать PR с юнитом» с предупреждением, двухшаговым подтверждением и запретом дублей (`infra/reglament`, registry, активное DSH-расписание) → draft-PR через `scripts/reglament-propose.mjs` (ветка/worktree, юнит, строка registry, карточка; без авто-мержа).
- Вкладка «Экономия» — «Сэкономлено регламентом (оценка)»: прогоны из `inbox/reglament/runs.jsonl` (окно 7 дн.), оценка пробуждения (`runs.ok × 8550` токенов ≈ $ по входу $0.30/M) и полная оценка по `docs/tasks/savings-baseline.json` (средний промпт+выход), логи `/var/log/reglament-*.log` + зеркало `inbox/reglament/logs`, `token-report --scheduled` до/после из `var/reglament-savings.json` (до: 12.12 — 13 сессий / 5.8 %, `docs/decisions/0019-token-economy.md`; после: текущее окно), источники, период и честная пометка «оценка, не счёт».
- Скрипты: `scripts/reglament-report.mjs [--json] [--write]` (пишет снимок `var/reglament-savings.json`), `scripts/token-report.mjs --scheduled --json`, `scripts/reglament-propose.mjs --task <id> [--json] | --create-pr --confirm`; модуль `infra/spiral-home/reglament.mjs` (только чтение, без сети/секретов). Живой срез 21.12: 3 dsh-задачи (journal-release, portal-loop, spiral) — `ai`, механических кандидатов нет; `--scheduled --json` — 11 сессий / 224.9M / 3.3 %. Тесты 8/8 и Spiral UI 99/99.
- Живая проверка 21.12: рестарт 0.10.7 verify ok (ts 16:25:26Z, pub 401; бэкап 0.10.6 `.cache/backups/20261221-spiral-home-0107/spiral-home`); `GET /api/stratum-spiral-home/reglament` → schema reglament/1, counts tasks 35/host 32/dsh 3/mechanical 24/candidates 0/dshActive 3, proposals три dsh — mode ai, duplicates 0; savings runs 393 (369 ok/24 сбоя), пробуждение 3 154 950 ток. ≈ $0.95, полная оценка 127 807 208 ток. ≈ $1.22; логи host 0 / зеркало 20; `GET /economy` 200 ok; `POST /reglament/propose` без confirm → 400, с confirm для journal-release → 409 blocked; `node scripts/reglament-report.mjs --write` создал `var/reglament-savings.json` (before 13/5.8% 12.12; after 11/3.3% / 224 893 687 ток., окно 7 дн.). Откат — бэкап Spiral UI 0.10.6 и рестарт DSH.

## Лог-сторож и клерк (E6.19, 21.12.2026)
- `scripts/log-watch.mjs`: regex/коды/пороги (`--threshold`, по умолчанию 3 сбоя/день или ≥2 при доле ≥50%) + diff с прошлым запуском (`state.lastSnapshot`, `snapshotRuns`/`diffSnapshots`, diff в отчёте/JSON) + `state.json`-дедуп (`seen`); «норма — тишина», новые сигналы — notify в Telegram/почту; при аномалии — локальные эмбеддинги bge-m3 (`memory-search`, top-3–5) и один микровызов клерка 2–5k входа (sanitize + усечение, без инструментов; OpenRouter → DeepSeek → локальный Ollama, `--no-local`; отказ не отменяет сигналы); секреты никогда: классы A/B/C по 0019 §6 (`dataClass`), C-строки (token/api_key/secret/password/authorization/bearer, ключи, приватные ключи) обезличиваются `safeLine`, не идут в промт модели (только счётчик «C-сигналы скрыты») и не печатаются сырыми в отчёте/уведомлениях; история алертов — `inbox/reglament/watch-history.jsonl` (ts, сигналы, классы A/B/C, задачи, diff, клерк ok/model/tokens/promptTokens, sent, dry) только при сигналах, без сырых строк/секретов.
- Spiral UI 0.10.8 в live 21.12 (рестарт verify ok, PR https://github.com/vdovets/Stratum/pull/1159, squash `603c31bd`): `GET /api/stratum-spiral-home/reglament` → `watch` (lastCheck, seen, lastSnapshot, последние 10 записей истории); в «Задачах» → «Регламент → скрипты» блок «Лог-сторож»: последняя проверка, сигналов в памяти, история (сигналы, классы A/B/C, задачи, клерк ok/model/tokens, каналы отправки, dry), норма — тишина; без сырых строк/секретов.
- Тесты: `scripts/log-watch.test.mjs` 12/12 (пороги/diff/классы/C-скрытие/sanitize/дедуп), `infra/spiral-home/test/reglament.test.mjs` 5/5, Spiral UI 100/100; `scripts/log-watch.test.mjs` добавлен в CI. Живая проверка 21.12: рестарт 0.10.8 verify ok (ts 16:34:10Z, pub 401; бэкап 0.10.7 `.cache/backups/20261221-spiral-home-0108/spiral-home`); `GET /reglament` → version 0.10.8, watch present, lastCheck 2026-12-21T16:27:32.479Z, seen 107, history 0 (норма — тишина), сырых строк/секретов нет; `/economy` 200 ok; dry-фикстура в .cache (боевой state не тронут): anomalies 5, classes A/B/C 0/4/1, diff +3/+2, C-строка обезличена, секрет отсутствует в out/history/state. Случайный `state.json` из PR #1159 удалён, `/state.json` добавлен в `.gitignore`. Откат — бэкап Spiral UI 0.10.7 и рестарт DSH.

## Модели, кэш-здоровье и каталог скиллов (E6.20, 21.12.2026)
- Модели по задачам (`docs/models-by-task.json`): механика — без модели (0 токенов); клерк — OR DeepSeek Flash → DeepSeek direct → локальный Ollama (B, 2–5k, sanitize, без инструментов); внутренние сессии — DeepSeek Flash / OR DeepSeek (B); бесплатные OpenRouter — только A (публичное/административное без секретов), лимиты 20 RPM и 50/1000 в день после $10, политика провайдера; секреты C — никакой модели; Gemini — не использовать (удалён 16.12). В DSH-расписании (`schedule.json`) нет поля `model` — ограничение DSH 0.2.2; варианты — форк/плагин или запуск через движок скриптов с явным провайдером; сейчас расписание модель не выбирает, не обещаем.
- Кэш-здоровье: `scripts/cache-health.mjs` читает `token-report.mjs --days 7 --json`; `cacheReadSharePct = cacheRead/(input+cacheRead+cacheWrite)`, `hitPct = cacheRead/(cacheRead+input)` — оценка по usage, не API hit-rate; формулы, предупреждения о смене префикса (инструменты/пресет/MCP, системный промпт/AGENTS/скиллы, GenUI-тир/сжатие) и правило «один эксперимент за раз»; `--write` → `var/cache-health.json` (source/checkedAt/windowDays); без данных — честно пусто. Живой замер 21.12: 24 755 запросов, 142 сессии, prompt 6 778 642 812, cacheRead 6 691 771 643 (98.7%), input 86 871 169 (1.3%), output 22 810 033, hitPct 98.7% (usage).
- Каталог скиллов (`infra/spiral-home/e620.mjs`): по каждому `.agents/skills/*/SKILL.md` — name, description chars, catalogChars/catalogTokens (≈ name+description /3.8), fullChars/fullTokens (тело лениво, по требованию), lazy:true, trim при description >100; каталог >800 симв. — ошибка; заметка «14 скиллов, каталог ≈ 209 токенов; не главный рычаг (основное — инструменты/схема/система)».
- Spiral UI 0.10.9 в live 21.12 (рестарт verify ok, PR https://github.com/vdovets/Stratum/pull/1161, squash `5bc54261`): «Твики» → секция «Модели по задачам / Кэш-здоровье / Каталог скиллов» (ModelsHealthSection); API `GET /api/stratum-spiral-home/models-health` → 200, version 0.10.9, schema models-health/1, `models.present=true` (6 строк; `scheduleFieldModel:false`; Gemini не используется; free OR только A, лимиты 20 RPM/50–1000, секреты запрещены), `cache.present=true` (24 734 запроса/142 сессии, cacheReadSharePct 98.7, hitPct 98.7 — оценка по usage, hasData true, 4 предупреждения), `skills.present=true` (14 скиллов, каталог 791 симв./208 ток., полные ≈9598 ток. лениво, rows 14, errors 0); `GET /reglament`/`/economy` 200.
- Тесты: e620.test 4/4, cache-health.test 2/2, Spiral UI 104/104, всего 106/106; `scripts/cache-health.test.mjs` в CI; state routes 23 (+GET /models-health). Live 21.12: рестарт 0.10.9 verify ok (ts 16:44:26Z, pub 401; бэкап 0.10.8 `.cache/backups/20261221-spiral-home-0109/spiral-home`); `cache-health.mjs --write` — 24 734 запроса/142 сессии/кэш-чтение 98.7%/hit 98.7% (usage), снимок `var/cache-health.json`; `GET /models-health` 200 с фактами выше. Откат — бэкап Spiral UI 0.10.8 и рестарт DSH.

## Финансы: автоцены, бюджет, ROI, алерты, аномалии, экспорт (E6.21, 21.12.2026)
- Автоцены (`scripts/finance-prices-update.mjs`): только официальные источники — DeepSeek docs (`https://api-docs.deepseek.com/quick_start/pricing`, peak-таблица) и OpenRouter models API (`https://openrouter.ai/api/v1/models`, per-token→per-1M, только известные ключи), на хосте, ключи не в браузере; сохраняет `source/checkedAt/lastSuccessAt/previousCheckedAt/sources` (ok/error по источникам), прежние цены не удаляет; при недоступности — последний проверенный прайс с датой и `var/finance/prices-update-status.json` (ok:false + ошибки), без выдуманных цен; `--apply` пишет `docs/finance-prices.json` только при fetched-ценах. Живой `--apply` 21.12: checkedAt 2026-12-21, lastSuccessAt 16:49:59Z, previousCheckedAt 16.12; DeepSeek flash 0.3/0.006/0/1.2 и v4-pro 1.32/0.044/0/3.96 без изменений; OpenRouter deepseek-v4.1-flash-1214 0.034/0.0165/0/0.6 (было 0.3/0.006/0/1.2), qwen4-35b-a3b 0.02/0/0/0.15 (было 0.024/0.0012/0/0.144), claude-haiku-5.5 без изменений; оба источника ok.
- Таймер: `infra/reglament/finance-prices.{service,timer}` — ежедневно 05:10 UTC (08:10 МСК), Persistent, RandomizedDelaySec 5m; задача `finance-prices` в `docs/tasks/registry.json`, README регламента; на хосте unit ставится/включается после мержа.
- Бюджет/алерты (`infra/spiral-finance/extras.mjs`): бюджет из `var/finance/budget.json` (`monthlyUsd`); без него — `status: "не задан"`, `monthlyUsd/remaining/runway: null`, `referenceUsd = 2× медианы дневной стоимости` (ориентир 0019, не бюджет); при заданном — spent/remaining/usedShare/runwayDays и алерты ≥80%/превышен; нет ценных данных — `spentUsd:null`, без ложных нулей.
- ROI/экономия: `cacheSavingsUsd` в `core.mjs` = cacheRead × max(0, input−cacheRead)/1e6 на запрос с ценой (эффект кэша провайдера, не заслуга плагина); `savings.cacheEffectUsd`, `pluginEffect: {status:"не измерено", note:"нужен одинаковый baseline до/после"}`, доли регламента/вне регламента/субагентов.
- Аномалии: дни/сессии с ценой >2× медианы (по ценным дням/сессиям), до 50 записей; без ценных данных — «честно пусто», без превышений — «аномалий нет».
- Экспорт/периоды МСК: `GET /api/stratum-spiral-home/finance/export?format=csv|json&days=30&from=YYYY-MM-DD&to=YYYY-MM-DD` (text/csv|application/json, no-store); CSV с экранированием и `date_msk`, JSON `meta.period {days,from,to,timezone:"Europe/Moscow"}`, фильтр from/to и окно days от generatedAt; CLI `scripts/finance-export.mjs [--format] [--days] [--from] [--to] [--out]` (читает var/finance/snapshot.json или строит свежий снимок, без сети/ключей).
- Spiral UI 0.11.0 в live 21.12 (рестарт verify ok, PR https://github.com/vdovets/Stratum/pull/1163, squash `93e43c67`): `/finance` отдаёт `extras`, `pricing.status/lastSuccessAt/sources`, `export`; вкладка «Финансы» — блок `data-spiral-finance-extra` «Бюджет, ROI, аномалии и экспорт» (статус/2× медианы, алерты, ROI/эффект кэша/плагин «не измерено», аномалии с ⚠, ссылки CSV/JSON и CLI); routes 24 (+GET /finance/export).
- Тесты: Spiral UI 104/104, `infra/spiral-finance/test/finance.test.mjs` 10/10, finance-prices 3/3, finance-export 5/5 — всего 122/122; новые тесты в CI. Живой `--apply` цен (источники ok, changed 2); dry-run без записи. Live 21.12: рестарт 0.11.0 verify ok (ts 16:56:11Z, pub 401; бэкап 0.10.9 `.cache/backups/20261221-spiral-home-0110/spiral-home`); `GET /finance` 200 — version 0.11.0, pricing.checkedAt 2026-12-21/lastSuccessAt 16:49:59.183Z/sources deepseek.ok и openrouter.ok/status.ok, extras.budget.status «не задан» (referenceUsd 17.314318 — 2× медианы, ориентир 0019; monthlyUsd/remaining/runway null), savings.pluginEffect «не измерено», anomaliesCount 228 на снимке 16.12 (после обновления снимка `cli.mjs`: 1167 сессий, $449.3893, cacheSavingsUsd 11019.357 — эффект кэша как оценка по цене входа); экспорт: `GET /finance/export?format=csv&days=7` 200 text/csv с `id,date_msk,...`, `format=json` 200 meta.period.timezone `Europe/Moscow`; `/models-health` и `/reglament` 200; таймер `finance-prices.timer` установлен/enabled/active (1 timer listed, 05:10 UTC = 08:10 МСК); откат — бэкап Spiral UI 0.10.9 + рестарт, таймер disable, цены из git.

- После обновления снимка API: generatedAt 2026-12-21T16:56:31.463Z, 1167 сессий, стоимость $449.3893, cacheSavingsUsd 11019.357 (эффект кэша, оценка по цене входа), anomaliesCount 319, budget.spentUsd 449.3893, referenceUsd 19.45945 (2× медианы, ориентир 0019), reglamentShare 0.102, subagentsShare 0.408, unpriced 0.

## Сервисные кнопки и быстрое меню (E6.3, 21.12.2026)
- Spiral UI 0.11.1 в live 21.12 (рестарт verify ok, PR https://github.com/vdovets/Stratum/pull/1168, squash `868a5c93`; бэкап 0.11.0 `.cache/backups/20261221-spiral-home-0111/spiral-home`; GET /state 200 version 0.11.1 ok true; токены в client — 4 совпадения): в шапке сервисные кнопки «Память/Финансы/Проверки» (`data-spiral-service-buttons`, `role=group`, `aria-label="Сервисные кнопки"`, `aria-current="page"` на активной, title-подсказки); левое быстрое меню «Обзор/Задачи/Портал/Журнал/Твики» (`data-spiral-quick-menu`, `nav`, `aria-label="Быстрое меню"`, `className="spiral-quick-menu"`, float-left, скрытие ≤980px). Кнопки и меню не дублируют цели между собой; всё только существующий `setTab`, новых fetch/запросов нет; focus-visible outline для кнопок сервисов/меню (CSS `stratum-only-spiral-menu`).
- Тесты: `infra/spiral-home/test/spiral-home.test.mjs` — новая проверка service buttons/quick menu (ARIA, focus-visible, aria-current, счётчик fetch 11 не вырос); Spiral UI 105/105, finance 10/10, scripts 8/8 — всего 123/123; версия 0.11.1 в тестах finance/memory/noai/state.
- Доступность: нативные button (Tab/Enter/Space), aria-label/aria-current, видимый focus-visible; статическая проверка тестами, без браузерного скриншота. Live 21.12: рестарт 0.11.1 verify ok (ts 17:34:45Z pub 401), GET /state 200 version 0.11.1 ok true, verify-spiral-0111 и токены client.js (4) подтверждены; тесты Spiral 105/105 + finance 10/10 + scripts 8/8 = 123/123; откат — бэкап Spiral UI 0.11.0 и рестарт.

## Языковой пакет и независимое ядро (E6.4, 21.12.2026)
- Live 21.12 (Spiral UI 0.11.3, рестарт verify ok ts 18:06:53Z pub 401; PR #1171 squash 8801f74a, фикс #1172 squash 99cf92b8): `/state` 200 version 0.11.3 ok true; `/i18n?lang=en` 200 ok true schema spiral-i18n/1 lang en exact true fallback ru locales [ru,en] labels 13/nav 24/hints 8, memory Memory, refresh Refresh, subtitle Project home; `/i18n?lang=xx` → lang ru, memory Память; `/i18n?lang=ru` → lang ru, memory Память, refresh Обновить; бэкапы 0.11.1 `.cache/backups/20261221-spiral-home-0112/spiral-home` и 0.11.2 `.cache/backups/20261221-spiral-home-0113/spiral-home`.
- Переиспользована существующая конвенция локалей проекта: `locale/*.json` + экспорт `./locale/*.json` (как в `infra/dsh-tags`, `infra/approval-explain`, `infra/approval-explain`, `infra/dsh-control`): `infra/spiral-home/locale/{ru,en}.json` — `meta` (title/description/detail) + `ui.labels` (13 подписей оболочки), `ui.nav` (24 раздела), `ui.hints` (8 подсказок сервисов/меню); ключи ru/en совпадают (тест).
- `infra/spiral-home/i18n.mjs` — pure-модуль без сети/UI/логики предметной области: `LANGS=[ru,en]`, `DEFAULT_LANG=ru`, `normalizeLang` (ru-фолбэк), `readLocale`, `loadLocale` (ru-фолбэк), `localePayload` (`schema spiral-i18n/1`), `translate` ({name}); package.json 0.11.3: exports `./locale/*.json`, `./i18n`, files `i18n.mjs`, `locale`.
- API `GET /api/stratum-spiral-home/i18n?lang=ru|en` (Spiral UI 0.11.3 live; routes 25, +index 24) → version 0.11.3, ok, schema, lang/requested/fallback/exact/locales, meta, strings (labels/nav/hints); без секретов; неизвестный язык → ru-фолбэк.
- Spiral UI: переключатель «Язык интерфейса» в «Твиках» (`data-spiral-lang`, aria-pressed «Русский»/«English», aria-live текущий, localStorage `spiral.lang`); навигация (24 вкладки), шапка, сервисные кнопки, быстрое меню и подписи берут строки из пакета через L/T/H; при ошибке/отсутствии — ru-фолбэк; id/структура TABS/SERVICE_BUTTONS/QUICK_MENU не менялись — логика не переписывалась. Содержимое вкладок (таблицы/тексты) остаётся русским — честно, не полный перевод.
- Ядро/математика независимы: `reglament.mjs`, `e620.mjs`, `spiral-finance/core.mjs`, `spiral-finance/extras.mjs` не импортируют i18n/locale (тест); язык влияет только на подписи оболочки.
- Фикс 0.11.3 (21.12, live, рестарт verify ok ts 18:06:53Z pub 401): `loadLocale` читает `locale/*.json` относительно модуля (`LOCALE_DIR = dirname(fileURLToPath(import.meta.url))/locale`), а не корня проекта; причина — live-root `/workspace` (корень репозитория), юнит-тесты передавали `infra/spiral-home`; live `/i18n?lang=en` теперь отдаёт английские строки (lang en, exact true, labels 13, nav 24, hints 8, memory Memory), `/i18n?lang=xx` → ru (Память); тест с другим root; клиент не менялся; Spiral 110/110.
- Проверки фикса (live): `/state` 200 version 0.11.3 ok true; `/i18n?lang=en` → en/Memory/Refresh/Project home, exact true, labels 13/nav 24/hints 8; `/i18n?lang=xx` → ru/Память; `/i18n?lang=ru` → ru/Память/Обновить; откат — бэкап Spiral UI 0.11.2 (`.cache/backups/20261221-spiral-home-0113/spiral-home`) и рестарт.
- Итог фикса 0.11.3: локаль читается из модуля Spiral UI; live-маршрут `/i18n` не зависит от root; тест с `/nonexistent-root` закрепляет поведение; профиль/секреты/ядро/математика не менялись.
- Тесты: `i18n.test.mjs` 4/4 (одинаковые ключи ru/en + 24 раздела; normalizeLang/loadLocale/фолбэк; translate/отсутствующие ключи; ядро без i18n), новая проверка в `spiral-home.test.mjs` (I18N_API, data-spiral-lang, LanguageSection, spiral.lang, fetch-счётчики 12/13), версия 0.11.3 в finance/memory/noai/state; Spiral UI 110/110 + finance 10/10 + scripts 9/9 = 129/129. Live-выкладка 21.12: 0.11.2 (PR #1171) выявил баг пути locale; 0.11.3 (фикс PR #1172) live, verify ok; откат — бэкап Spiral UI 0.11.2 (или 0.11.1 для полного снятия E6.4) и рестарт.


## Диспетчерская: скелет менеджера сессий и очередь (22.12.2026, live)
- Live 22.12 00:06:26Z (рестарт verify ok, pub 401): Spiral UI 0.12.0 (`/state` 200), `@stratum/spiral-dispatcher` 0.1.0, `dsh-manage-session` удалён из профиля web; `POST /spiral-dispatcher/api/session-catalog` → 200 ok true, items 1203, favorites-list/health-status → 200; `/dispatcher` → 200 ok true, works 5; старый `/manage-session/api/session-catalog` → 405.
- 0.2.5 (24.12): `session-catalog` принимает серверные `query` (в т.ч. `workspace:`), `domain/workspace/favoritesOnly/offset/limit` (1..500), возвращает `total/offset/limit`; без параметров — прежний полный ответ; UI передаёт `query/domain/favoritesOnly`.
- 0.2.6 (24.12, live, verify ok 18:45:31Z): список каталога — одна серверная страница (limit 500), «Показать ещё» догружает следующую (offset = загружено); `content-visibility` — ленивая отрисовка, не виртуализация; установка `20261224-dispatcher-026`, бэкап 0.2.5.
- 0.2.6: тесты Диспетчерской 15/15, контракт манифестов 1/1; откат — `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback 20261224-dispatcher-026 dsh-spiral-dispatcher` и рестарт DSH с guard; история — docs/history/2026-12-24-folders-dispatcher.md.
- 0.2.5: клиент читает каталог страницами по 500 (`loadCatalogPaged`), строки — `content-visibility:auto` (ленивая отрисовка) поверх порций 120 и SSE-заголовков.
- 0.2.5: тесты 15/15; live — после мержа/«да» (сейчас live 0.2.4).
- Новый плагин `@stratum/spiral-dispatcher` 0.1.0 — форк `dsh-manage-session` 2.1.4 (MIT, LICENSE/NOTICE): весь функционал консоли сессий сохранён и перенесён в отдельную панель **«Диспетчерская»**; `dsh-manage-session` удалён из профиля web после live, данные (избранное/корзина/tombstones, namespace `manage-session`) совместимы.
- Вкладка **«Очередь»** (по умолчанию): квоты WIP (PR/заявки/вопросы), реестр работ `order 1..N`, PR, заявки, вопросы владельцу, страж брошенных сессий; кнопки «Обновить», фильтры «Все/PR/Заявки/Вопросы», «Открыть сессию»; read-only `GET /api/stratum-spiral-home/dispatcher` (0 токенов ИИ, кэш 60 с).
- Spiral UI 0.12.0: кнопка «Диспетчерская» убрана из шапки; планетный знак и «Математика внутри»; убраны пиктограммы-спирали, сервисные кнопки/быстрое меню, дублирующие «Живая схема»/«Без ИИ» и каталог скиллов из «Твиков»; навигация — 22 вкладки.
- Автопилот `--run` отключён: `scripts/session-dispatcher.mjs --run` возвращает код 2; запуск сессий/PR/мержей только вручную. Проверки: новый плагин 6/6, Spiral UI 110/110, session-dispatcher 12/12 (128/128); live verify ok ts 00:06:26Z (state 0.12.0, catalog 1203, old 405); откат — бэкапы Spiral 0.11.3 + профиля.

## Сайдбар: Spiral UI и Диспетчерская одним блоком (22.12.2026, live)
- Spiral UI 0.12.1: Spiral UI и «Диспетчерская» в сайдбаре — один визуальный блок в рамке; у «Диспетчерской» подпись «Очередь и сессии»; только CSS, панели и API не меняются.
- Проверка: Spiral UI 110/110; live verify ok ts 00:59:20Z (state 0.12.1, dispatcher works 5, session-catalog 1205, старый API 405); откат — Spiral 0.12.0 из `.cache/backups/20261222-spiral-sidebar-0121/spiral-home`.

## Язык Диспетчерской и кнопка в шапке (22.12.2026, live)
- Диспетчерская 0.1.1: русский словарь дополнен 61 ключом, вкладка «Очистка», fallback переведён с китайского на ru/en; 24 жёстко зашитые строки переведены; язык берётся из Spiral UI (`spiral.lang`), а не из host-словаря.
- Spiral UI 0.12.2: кнопка `RU/EN` в шапке (`data-spiral-lang-toggle`) вызывает `actions.setLocale` и синхронизирует язык DSH; при загрузке язык также синхронизируется.
- Проверка: Spiral 110/110 + Диспетчерская 6/6 = 116/116; live verify ok ts 05:55:15Z (state 0.12.2, plugin 0.1.1, dispatcher works 5, catalog 1205, old API 405); откат — Spiral 0.12.1 и плагин 0.1.0 из бэкапа `20261222-spiral-i18n-0122`.

## Серверная локализация Диспетчерской и паритет ключей (22.12.2026, live)
- `@stratum/spiral-dispatcher` 0.1.2: 192 runtime-строки/шаблона хоста (`/sessions`, ошибки, health-отчёты, cleanup/generation) переведены на русский; аудит AST — 0 runtime CJK в `lib/index.js`.
- Тест паритета ключей: ru/en в обеих клиентских таблицах (101+97 ключей) и `locale/ru.json` ↔ `locale/en.json` Spiral UI; в русских значениях нет китайского.
- Остаток: комментарии в коде и неполные локали ja/ko/fr/de/it/es/pt (падают в ru/en) — отдельный международный шаг.
- Проверка: 118/118; live verify ok ts 06:56:23Z (state 0.12.2, plugin 0.1.2, dispatcher works 5, catalog 1205, old 405); откат — плагин 0.1.1 из `profile-backups/20261222-dispatcher-server-0122`.

## P2-защита Диспетчерской (22.12.2026, live)
- `@stratum/spiral-dispatcher` 0.1.3: `session-history-purge` требует `confirm:true`, поддерживает `dryRun:true` (eligible/blockers), разрешён только для архивных/pending-cleanup, закрытых и без активной работы; лимит 100 id; аудит в `storages/spiral-dispatcher-audit.jsonl`.
- UI: предпросмотр удаления и отчёт блокеров, limит выбора 100, удаление неархивных отключено, каталог порциями по 120 с кнопкой «Показать ещё»; очередь обновляется каждые 60с и показывает «обновлено»/«устарел».
- Проверка: тесты Spiral+Диспетчерская 119/119; live verify ok ts 07:10:36Z (state 0.12.2, plugin 0.1.3, dispatcher works 5, catalog 1205, old 405); откат — плагин 0.1.2 из `profile-backups/20261222-dispatcher-risk-0124`.

## Заметки: блокировка вкладок (23.12.2026, 0.3.0, в PR)
- `@stratum/spiral-notes` 0.3.0: `withStoreLock` сериализует чтение-изменение-запись заметок (`stratum-notes:v1:<id>`) и кандидатов (`stratum-notes-candidates:v1`) через `navigator.locks` (fallback — обещание-очередь вкладки); под замком массив перечитывается, битые записи и дубли отклоняются fail-closed.
- Тесты: notes 7/7 (включая конкурентные `mutateNotes`: две вкладки не теряют сохранение/удаление); `storage`-listener по-прежнему перечитывает панель.
- Live-профиль плагин не установлен (в `@stratum` профиля нет `spiral-notes`), выкладка/рестарт не требовались; проверено: 2026-12-23, `ls /root/.dsh/profiles/web/node_modules/@stratum`.


## E2.4.3: change record и его проекции (22.12.2026–23.12.2026)
- `scripts/change-record.mjs`: `projectRecord`/`--project`, `--check` и `--sync`; одна JSON-запись даёт проекции в карточку (`docs/sessions/<id>.md`), план (`plan.json` → `changes`), архитектурную карту (`docs/architecture-map.md`) и портал (`docs/portal/plugins.md`); `--check` сверяет дрейф и включён в `scripts/pr-ready.mjs`.
- Канонические записи: `docs/changes/2026-12-14-e2-guards.json` (doing: остались 10 реальных отметок пользы) и `docs/changes/2026-12-22-dispatcher-risk-hardening.json` (done, PR #1185, `c780dc69`); проекции синхронизированы, тесты change-record зелёные.
- E2.4.3 закрыт 23.12: 10 реальных сессий 13–22.12 (`docs/experiments/e2-guards-marks.json`) — 127 guard-событий, 604 находки, 34 P1, 9 «полезно» / 1 «смешанно», 0 зафиксированных ложных тревог, вмешательство в 6, 7941 шаг / 1785 активных минут; отметки сделаны агентом по поручению владельца; следующий пункт решения 0024 — E4 (Карта Spiral).

<!-- change-records:start -->
- 2026-12-14 — E2.4.3 закрыт: guards/control вторым модулем, проекции change record синхронизированы, замер 10 реальных сессий (604 находки, 34 P1, 9 полезно / 1 смешанно, 0 зафиксированных ложных тревог, 1785 активных минут). (PR #1187) · `22a059b3`
- 2026-12-22 — Диспетчерская 0.1.3: P2-защита удаления, батчей, каталога и свежести очереди; live verify ok (PR #1185) · `c780dc69`
<!-- change-records:end -->

## Stratum API v1 — этап 1 (22.12.2026, live, verify ok ts 13:14:09Z pub 401)
- `@stratum/spiral-home` 0.13.0: `infra/spiral-home/api-v1.mjs` — чтение манифестов `infra/*/api/manifest.json`, агрегатор OpenAPI `/api/stratum/v1/openapi.json`, каталог `/api/stratum/v1/plugins`, `/api/stratum/v1/health` и read-only фасад `/spiral-home/state`, `/spiral-home/i18n`, `/dispatcher/queue` с `x-stratum-api-version: 1`.
- Манифесты/OpenAPI-срезы: `infra/spiral-home/api/*`, `infra/dsh-spiral-dispatcher/api/*`; `@stratum/spiral-dispatcher` 0.2.0. Аутентификация/авторизация — на хосте DSH, наружу не публикуется; битый манифест не валит остальные, а попадает в `errors`.
- Тесты: Spiral+Диспетчерская 122/122; live-verify после рестарта.

## Диспетчерская 0.2.1 — lease мутаций и rename активной сессии (22.12.2026, live, verify ok ts 13:28:41Z pub 401)
- Мутирующие методы `@stratum/spiral-dispatcher` (архив/очистка/избранное/rename/move/repair/settings) выполняются по одной операции за раз: повторный вызов получает `ok:false, code:"busy"`, lease освобождается в `finally` и хранится в runtime с TTL 5 мин для зависших.
- `session-rename` перед вызовом хоста проверяет `workspace/session-activity`; активная сессия (`run` и др.) не переименовывается — `code:"session-busy"`; при отсутствии API проверка пропускается (как в очистке).
- Тесты 124/124; остаток P2-долга (optimistic version и файловый fallback только при остановленном DSH) остаётся в ledger.
- Live-выкладка 22.12: verify ok ts 13:28:41Z pub 401 (plugin 0.2.1, state 0.13.0, API v1 каталог 2 плагина/3 пути/health true); бэкап профиля `profile-backups/20261222-dispatcher-lease-0126`.


## Stratum API v1 — этап 2 read-only (22.12.2026, live, verify ok ts 17:32:23Z)
- `@stratum/spiral-home` 0.14.0: фасад v1 расширен read-only маршрутами `/spiral-home/guards`, `/spiral-home/noai`, `/spiral-home/reglament`, `/spiral-home/models-health`; каждый вызывает уже существующий обработчик Spiral (`guardsRoute`, `noAiStateRoute`, `reglamentRoute`, `modelsHealthRoute`), без новой логики и без записи.
- OpenAPI/манифест: 4 новых пути, каталог по-прежнему 2 плагина; контрактные тесты — 124/124.
- Остаётся в долгах: манифесты/OpenAPI остальных плагинов, запись через approval — карточка docs/sessions/2026-12-22-api-v1-write.md.


## Язык ядра (P2, 22.12.2026)
- `scripts/core-language-guard.mjs` проверяет 13 вычислительных модулей (`infra/spiral-home/*`, `infra/spiral-finance/{core,extras}`): запрещены импорт `i18n.mjs`, `localePayload`, `ctx.locale`, `.locale`, `locale/`; UI-слой (`i18n.mjs`, `client.js`, `locale/*.json`) переводит подписи.
- Аудит 22.12: 13 файлов, 0 нарушений; тест 3/3; контракт — `docs/core-language.md`.
- Русские тексты в данных ядра — контент, не зависимость от локали; полный перевод контента — P3 в `docs/content-language.md`.


## Live-проверка Stratum (22.12.2026)
- `scripts/verify-stratum-live.mjs` — tracked live-verify вместо `.cache/verify-spiral-0127.mjs`: версии читает из `infra/` (spiral-home 0.14.0, dispatcher 0.2.1), ожидаемые пути OpenAPI — из `infra/*/api/manifest.json` (prefix + routes), cookie — через `dsh-cookie-check.mjs --save`.
- Проверяет state/i18n/dispatcher/catalog/favorites/health, старый `/manage-session` не 200, `/api/stratum/v1/{openapi,plugins,health,spiral-home/state,spiral-home/i18n,dispatcher/queue}`; live 22.12: verify ok, apiPaths 7 = expectedPaths 7.
- Тест 2/2; запуск: `node scripts/verify-stratum-live.mjs`.


## Диспетчерская 0.2.2 — fallback учёта только при остановленном DSH (22.12.2026, live, verify ok ts 18:26:33Z)
- `transferAccounting`: если хост-API учёта недоступен, при `allowFileFallback !== true` возвращается `ok:false, mode:"host-unavailable"` и `workspace.json` не трогается; в `moveOne` fallback разрешён только когда `runtime.ctx === undefined` (offline/CLI, DSH не работает).
- Это закрывает гонку, когда работающий DSH держит workspace.json в памяти и перезаписывает файл при следующем mutate; тест 125/125 (Spiral + Диспетчерская), включая запрет и offline-разрешение.
- Остаётся из блока рисков: optimistic version для мутаций.


## Verify live-версий (22.12.2026)
- `scripts/verify-stratum-live.mjs` дополнительно читает `/root/.dsh/plugins-live/{spiral-home,dsh-spiral-dispatcher}/package.json` и сверяет с версиями в `infra/`: это ловит расхождение, когда main уже обновлён, а live-процесс поднял старый плагин. Каталог API v1 берёт версии из манифестов и для этой сверки недостаточен.
- Тест 3/3 (включая `installedPluginVersion`); live-прогон: verify ok (spiral 0.14.0, plugin 0.2.2, apiPaths 7=expectedPaths 7).


## Диспетчерская 0.2.4 — optimistic version rename/move (23.12.2026, live, verify ok ts 06:07:57Z)
- `session-rename`, `session-move-workspace`, `session-move-batch` принимают `expectedRevision`; расхождение с ревизией мутаций → `{ok:false, code:"version-conflict", revision}` до любых изменений, успешная мутация поднимает ревизию на 1.
- Ревизия хранится в `<dshHome>/storages/spiral-dispatcher-revision.json` (без dshHome — in-memory) и возвращается в `session-catalog` и ответах мутаций; битый файл → `revision-unavailable` (fail-closed).
- Клиент запоминает ревизию из ответа и шлёт её через `callRevisionMutation` в rename и все вызовы `session-move-batch`; при конфликте ревизия обновляется из ответа.
- Тесты: conflict не вызывает rename и не пишет; успех 0→1→2; файл ревизии проверен; Диспетчерская 14/14.


## Диспетчерская 0.2.3 — optimistic version настроек (22.12.2026, live, verify ok ts 18:49:30Z)
- `settings-mutate` принимает `expectedRevision`: при расхождении с `state.revision` возвращается `{ok:false, code:"version-conflict", revision}` и запись не выполняется; без `expectedRevision` поведение прежнее.
- Клиент `makeBridgeScope.set` отправляет текущую `shared.revision`, а при конфликте обновляет её из ответа и откатывает локальное значение — следующий клик повторит запись с актуальной версией.
- Тест: конфликт не вызывает `bridge.update`, успешная запись поднимает revision 1→2; тесты Диспетчерской 12/12.
- Остаётся: optimistic version для rename/move (lease, session-activity и offline-fallback уже есть).


## P3: экран переводов и словарная сегментация CJK (23.12.2026, Spiral Home 0.18.0/0.19.0, live, verify ok ts 06:07:57Z)
- `memory.mjs contentLanguage` отдаёт `translations`: строки `{source, translation, lang, status: ok|stale|missing, reasons, markedAt}` из реестра `.cache/content-translations.json`; тексты файлов не отдаются.
- UI «Память» → «Язык контента»: таблица «Переводы» (Исходник/Перевод/Язык/Статус/Причина), `data-memory-translations`.
- `memory-search.mjs`: `CJK_DICTIONARY` + `segmentHan` — жадное длинное совпадение по словарю (数学/算法/数据/检索…), неизвестное — биграммы; `tokenize` использует сегментацию.
- Тесты: memory-search 26/26, Spiral Home 120/120.


## API v1 approval: веб-карточка DSH (23.12.2026, Spiral Home 0.20.0, live, verify ok ts 06:28:47Z)
- `/state` snapshot отдаёт `approvals`: pending-запросы с `reason` для владельца (fail-closed store; v1 `approval/list` без reason/note не менялся).
- Spiral UI «Обзор» → карточка «Подтверждения API v1» (`data-spiral-approvals`): action, reason, срок, статус; кнопки «Разрешить/Отклонить» → `POST /api/stratum-spiral-home/approvals/decide` (legacy UI-маршрут, `decidedBy: owner-web`); истёкшие без кнопок; после решения снимок перечитывается.
- Тот же one-shot store, что CLI/Telegram; v1 OpenAPI 14 путей не менялся. Тесты: api-approval 7/7, Spiral Home 125/125.

## API v1 approval: Telegram-уведомление (23.12.2026, Spiral Home 0.19.0, live, verify ok ts 06:07:57Z)
- Pending approval из `POST /api/stratum/v1/spiral-home/approval/request` уходит в существующий tgbridge `/approval` (fire-and-forget, ответ 201 не ждётся): кнопки «Разрешить/Отклонить» в теме «Алерты».
- Ответ `allowed-once`/`rejected` применяется к `api-approvals.json` через `decideApproval` с `decidedBy: owner-telegram`; `unavailable`, ошибка HTTP или таймаут оставляют approval pending (fail-closed), CLI-решение остаётся приоритетным (поздний Telegram-ответ игнорируется).
- `decideApproval` принимает `by`; `approvalHandlers` принимает `notifyApproval`; тесты api-approval 6/6, Spiral Home 122/122 после объединения с P3.
- Остаётся: веб-карточка DSH для HTTP-записи (сейчас Telegram + CLI).


## P3 UI: «Язык контента» в памяти (22.12.2026, live, verify ok ts 18:49:30Z)
- Spiral Home 0.15.0: в снимок памяти добавлен тип `content-lang` — счётчики ru/en/zh/mixed/und из `.cache/content-lang.json`, число помеченных переводов и число устаревших/пропавших пометок из `.cache/content-translations.json`; тексты не отдаются, переводов нет.
- UI вкладки «Память» строит панель тем же `MemoryTypePanel` (stats/notes/command), статус `warn`, если пометки устарели/пропали.
- Тесты Spiral+Диспетчерская — 126/126; остаётся словарная сегментация и API v1 запись/манифесты.


## Stratum API v1 — манифесты/OpenAPI остальных плагинов (22.12.2026, 0.16.1 в PR; 0.16.0 live с 502 в proxy)
- Spiral Home 0.16.0: манифесты `infra/{dsh-tags,dsh-session-handoff,dsh-genui-session,dsh-registry}/api/{manifest,openapi}.json` с `proxy:true`; v1-фасад сам регистрирует GET `/state` на каждый и проксирует upstream с cookie вызывающего (без своей доменной логики).
- OpenAPI 11 путей, каталог 6 плагинов; тест прокси (путь/upstream/cookie) + прежние 127/127 (Spiral+Диспетчерская).
- Запись через approval и плагины без доступного state-маршрута — остаются.

- 0.16.1 (fix): live 0.16.0 verify был зелёным, но proxy-маршруты отдавали 502 (self-fetch hairpin); переведено на внутренний `webServer.host/port` + Host/cookie; verify теперь проверяет live `GET /state` каждого proxy-манифеста.


## Stratum API v1 — запись через approval (22.12.2026, Spiral 0.17.0 в PR)
- `POST /api/stratum/v1/spiral-home/approval/request` — pending-заявка `{action,reason}`, TTL 15 мин, файл `var/state/api-approvals.json`.
- Владелец решает `node scripts/api-approval.mjs --allow <id>` / `--reject <id>`; API сам одобрить не может.
- `POST /api/stratum/v1/spiral-home/reglament/propose` требует `{taskId, confirm:true, approvalId}`; approval привязан к `reglament-propose:<taskId>`, расходуется ДО записи (one-shot); без approval 428, pending/rejected/чужая action/истёк/повтор — 409/404; битый store → отказ. Legacy-маршрут UI не менялся.
- Манифест Spiral Home `readOnly:false`, permissions `read+write-approval`; OpenAPI 14 путей; тесты `api-approval.test.mjs` + прежние 134/134.
- DSH approval service из HTTP недоступен (нет live Agent) — явный owner CLI gate; Telegram/UI-аппрув — отдельный долг.

## Финансы P3: честный «—», кнопка снимка, параллельные балансы (23.12.2026, Spiral Home 0.21.0, live, verify ok 07:45:54Z)
- `financeClassShare`: непрайсованный класс → `null` → «—» в кольцах и таблице (не 0 %); `POST /api/stratum-spiral-home/finance/refresh` пересобирает `var/finance/snapshot.json` атомарно и сбрасывает кэш; в «Финансах» кнопка «Пересобрать снимок» и подсказка при устаревании >15 мин.
- Балансы DeepSeek и OpenRouter — параллельно (`Promise.all`), ошибка одного не роняет снимок/второй; `readSessionsRanges` читает и распаковывает файлы сессий один раз при `topups`; `docs/finance-plugin.md`, тесты Spiral Home + finance 140/140.

## Spiral Home 0.21.0: синхронизация manifest/openapi (23.12.2026)
- `infra/spiral-home/api/manifest.json` и `api/openapi.json` обновлены с 0.20.0 до 0.21.0 вместе с package.json.
- Причина: API v1-каталог читает `api/manifest.json`, и `verify-stratum-live` сравнивает его версию с `package.json`; при расхождении live-выкладка откатывается.
- После мержа — переустановка Spiral Home 0.21.0 с бэкапом и рестарт DSH с guard/verify; тесты api-v1 и state зелёные; live-выкладка 063 и verify ok 07:45:54Z.

### Заметки: граница подтверждения (23.12.2026)
- `docs/notes-confirm-boundary.md`: `promoted` в `localStorage` — намерение пользователя в UI, не граница доверия и не разрешение на правило/память.
- Host `@stratum/spiral-notes` пуст и не читает кандидатов; тест `notes.test.mjs` фиксирует отсутствие consumer/localStorage и сетевых запросов клиента.
- Если появится путь «кандидат → правило», обязателен серверный handshake (аутентифицированный one-shot, подтверждение вне браузера) и fail-closed переподтверждение существующих `promoted`; долг закрыт условно.

## Переход: честные метрики и безопасная кнопка (23.12.2026, @stratum/session-handoff 0.2.6 + Spiral Home 0.22.0, live, verify ok 18:44:24Z)
- `summarizeSession` считает только реальные пользовательские сообщения (`source.kind` user/без source): инъекции agent-instructions/runtime-context/time-context/no-ai-window/goal/compact-checkpoint больше не попадают в «Цель» handoff и счётчик сообщений.
- Авто-сжатие DSH (`compact-checkpoint`) — самостоятельный firm-триггер `verdict=time`, `reason=compacted`; индикатор не исчезает после сжатия контекста, `requests>=25` работает и после него; добавлены поля `turns`, `steps`, `compactions`, `compacted`.
- Кнопка «Сделать переход» (вкладка Spiral UI и док плагина) проверяет `uiWorkspace` до `POST /make` — без orphan-карточки при недоступном workspace; Spiral UI 0.22.0 показывает причину «контекст уже сжимался (N)» и число сжатий.
- Тесты: session-handoff 15/15 (фильтр инъекций, компакция как триггер, пороги), Spiral Home 130/130; live-выкладка и ручной тест кнопки — после мержа (ожидается нажатие владельца).

### Тест кнопки 23.12: новая сессия не пропала
- Кнопка создала `docs/sessions/2026-12-23-prodolzhit-rabotu-po-faylu-api-v1-close.md` и новую сессию `session-4624cfb4-9bb9-41e7-ae1c-9534584dd07c` в /workspace с промтом «Прочитай файл … и продолжай»; title «Продолжение работы по файлу API».
- Сессия `running:true` и остановилась на `approval/asked`: bash пытался читать `/root/.dsh/profiles/dsh/plugins.json` (protected read профиля с токенами) — она не удалена, ждёт подтверждения/отклонения владельца.
- Найдено: «Следующий шаг» handoff брал первый старый открытый долг из ledger (P2 Диспетчерской) — исправлено в 0.2.7 (live 24.12).

### Следующий шаг handoff — из сессии, а не из старого долга (23.12.2026, @stratum/session-handoff 0.2.7, PR #1246, live, verify ok 06:28:45Z)
- `deriveNextStep`: явный `next` → последняя метка в ответе («Следующий шаг/Next step/TODO/Дальше/Далее/Что дальше/Осталось/Остаётся» — с двоеточием/тире, или заголовок/болд с меткой; нумерация и эмодзи снимаются; следующий раздел на болде останавливает захват) → цель сессии (последняя реальная просьба, короткие «продолжай/да/ок» пропускаются); проза вроде «Осталось два вопроса» не ловится; первый открытый долг `inbox/duty/ledger.md` в «Следующий шаг» больше не попадает (долги остаются в «Сомнениях»/«Долги»).
- `makeHandoff` передаёт полный последний ответ в `deriveNextStep` (и в legacy-`target: 'inbox'` пишет его в «Дальше»); тесты 19/19 (в т.ч. «текущая сессия вместо старого долга», явный next, метки в ответе, заголовок «Дальше», ответ длиннее 1200 символов, пропуск «продолжай»).
- Live 24.12: установка `20261224-handoff-027` (бэкап 0.2.6), рестарт DSH 06:28:02Z, `verify ok` 06:28:45Z (spiral 0.22.0/state 0.22.0, plugin 0.2.4, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4); `/api/stratum/v1/plugins` → session-handoff 0.2.7; `/state` 200 ok; история — docs/history/2026-12-24-handoff-next-step.md.

- `@stratum/ai-proxy` 0.1.0 (24.12, в PR; ветка feat/ai-proxy-e3-2-95): E3.2 AI-прокси на `llm/stream` — политика отказа по провайдеру/модели/маршруту без вызова провайдера (текстовый отказ + finish.stop), опциональный кэш без tools/tool-call, учёт токенов по модулю (`options.purpose || "chat"`), счётчики отказов/кэша/экономии; отчёт `GET /api/stratum-ai-proxy/state`.
- `@stratum/ai-proxy` 0.1.0: каталог `infra/dsh-ai-proxy/` приписан к области плагинов в `scripts/portal-sync.mjs`; тесты 6/6; спайк E3.1 — «да» (`docs/e3-ai-proxy-spike.md`).
- `@stratum/ai-proxy` 0.1.0: выкладка/рестарт не выполнялись (в профиле нет); установка после аудита и отдельного «да»; кэш по умолчанию выключен.

- `@stratum/spiral-notes` 0.4.0: голос → черновик заметки (E6.10), локально: MediaRecorder → `/api/stratum-notes/transcribe` → `STT_URL` (по умолчанию `http://stt:9000/asr?language=ru&output=json`); host не читает заметки/кандидатов, граница подтверждения не меняется (`docs/notes-confirm-boundary.md`); тесты `infra/spiral-notes/test/notes.test.mjs`.
- `@stratum/spiral-notes` 0.4.0: выкладка/рестарт не выполнялись — плагин не установлен в live-профиле; откат — ветка/снятие плагина.
- DSH 0.3 фаза 0 (24.12): снимок `0.3.0-rc.4`, карта кода, инвентарь модификаций «зачем → тест → откат» и черновик образа/compose `infra/dsh-next/` — в `docs/dsh-next/`; прод, DNS, Portainer и профиль не тронуты.
- DSH 0.3 фаза 0: каталог `infra/dsh-next/` приписан к области плагинов в `scripts/portal-sync.mjs`; тест `portal-sync.test.mjs` — 21/21.
- DSH 0.3 фаза 0: фаза 1 (сборка образа, отдельный стек, DNS/NPM/Portainer, cutover) — после отдельного «да» владельца.

## Вкладка «Долги» в Диспетчерской (25.12.2026, @stratum/spiral-home 0.22.1 + @stratum/spiral-dispatcher 0.2.7, live, verify ok)

- `/api/stratum-spiral-home/dispatcher` теперь отдаёт `ledger`: открытые долги из `inbox/duty/ledger.md` с номером строки, приоритетом, датой и простыми полями `what`, `details`, `importance`, `purpose`; закрытые долги не попадают.
- В панели «Диспетчерская» DSH появилась вкладка «Долги»: карточки с ответами «Что это», «Почему важно», «Подробности и что сделать» и «Зачем»; счётчик открытых долгов, источник и время снимка.
- Данные read-only, 0 токенов ИИ; файлы плагинов установлены 25.12 05:57Z с бэкапом `20261225-dispatcher-debts-027`; после рестарта владельцем 25.12 живая проверка `verify-stratum-live` — ok (spiral 0.22.1, plugin 0.2.7, dispatcher отдаёт ledger 50, API 15/15); откат — версии 0.2.6/0.22.0 и бэкап источников, журнал — `docs/history/dispatcher-debts-tab-2026-12-25.md`.

- Проверки: тесты плагинов 147/147; program, inventory, sessions-index, docs-structure, portal-sync, scripts-catalog, maps-sync, secrets, карточки, entity-registry — зелёные.
- 25.12: в поповере «Диспетчерская» на странице Spiral UI добавлен фильтр «Долги» — те же карточки из `ledger` (что это / почему важно / подробности / зачем), источник и счётчик; серверный API уже отдавал `ledger` с 0.22.1, версия не меняется, клиент обновляется после перезагрузки страницы.
- Карточка долга в поповере: приоритет · дата · строка, «Что это», «Подробности и что сделать», «Зачем» и важность; при отсутствии ledger — честное сообщение.
- Проверка: `spiral-home` 132/132 (фильтр `debts` и карточка строки 235), `portal-sync`, `check-secrets`, снимки; боковая вкладка «Долги» осталась в Dispatcher 0.2.7.

- Журнал выкладки: `docs/history/dispatcher-debts-tab-2026-12-25.md`; исходники до установки — `inbox/backups/plugins-source-20261225T055725Z.tar.gz`.

## Stratum API v1 — только живые плагины (25.12.2026)

- В каталоге `/api/stratum/v1/plugins` — 9 плагинов, 17 путей OpenAPI, 7 proxy-манифестов. Из семи плагинов, добавленных [PR #1304](https://github.com/vdovets/Stratum/pull/1304), в live остались `token-tweaks` и `vision-guard` (`GET /state` → 200); срезы `agent-diet`, `ai-proxy`, `no-ai-window`, `one-gate`, `spiral-guards` сняты: их upstream-маршруты в live-профиле не активны (404).
- Проверка 25.12 после мержа [PR #1305](https://github.com/vdovets/Stratum/pull/1305) (merge `2909b785`): `node scripts/verify-stratum-live.mjs` — `verify ok` (`apiPlugins 9, apiPaths 17, apiProxies 7`); `token-tweaks/state` и `vision-guard/state` → 200; тесты `node --test scripts/api-manifest-versions.test.mjs infra/spiral-home/test/api-v1.test.mjs scripts/verify-stratum-live.test.mjs` — 9/9 (ровно 9 манифестов, 17 путей, 7 proxy, proxy-пути из `manifest.routes`).

## VS Code-DSH: управление бандлами из дерева (27.12.2026)

- Companion `stratum.dsh-sessions` 0.1.11 в дереве **DSH Плагины** включает/выключает бандл кнопкой `$(power)` через `pluginManager/setBundleEnabled`; read-only и ошибочные бандлы не переключаются, дерево обновляется после изменения.
- Вложения DSH автоматически зеркалируются в `.dsh-attachments` (systemd-таймер, 72 named files / 1010 media); VS Code получает файловый доступ, исходный стор DSH не меняется.
- Установлены pinned-расширения GitLens, Kilo Code, Continue; ключи/провайдеры в их настройках не заданы. В DSH оставлен визуальный архив `ioainet_io (архив · ioainet.io)`, в VS Code он скрыт.
