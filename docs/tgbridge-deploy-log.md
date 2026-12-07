# Журнал деплоев tgbridge

Короткие записи: что задеплоено, где бэкапы, чем проверить, как откатить.
Каталог приложения — `/opt/stacks/tgbridge/app`, состояние — `/opt/stacks/tgbridge/data/state.json`.


## 2026-12-07 — 1.13.1: уведомления переживают 429 (фикс после 1.13.0)

- Когда: 2026-12-07 03:51 МСК (00:51 UTC), владелец дал «да» на мерж #163 и деплой.
- Что: мост 1.13.0 → **1.13.1** — единственный фикс: шина уведомлений доставляет через
  `deliverWithRetry` (`src/lib/deliver.js`, вынесен из `watchers.js`), ждёт `retry_after`
  и повторяет; при провале освобождает ключ дедупа.
- Причина: на выкладке 1.13.0 в `/health` было `notifications.failed: 6`, в логе —
  `Too Many Requests: retry after N`: у зеркала повтор на 429 был, у шины — нет.
- Мерж: #163 → `d9957a0` (squash). Бэкап: авто `app.bak-20261207-005105`; состояние не менялось.
- Проверки после (вручную, через 1,5 минуты работы):
  - `/health` → `version 1.13.1`, `notifications: {delivered 27, skipped 0, failed 0}` — ошибок
    доставки больше нет на том же потоке событий, где до фикса их было 6;
  - `POST :8098/notify` — доставка `{ok:true,fallback:true}`, повтор с тем же `dedupeKey` →
    `skipped:true`;
  - портал пересобран (`57 команд, 34 страницы`), меню бота 57 команд.

- Автозапись: `scripts/deploy-tgbridge.sh`, 2026-12-07 00:51 UTC.
- Коммит: `d9957a0` (ветка `main`).

## 2026-12-07 — 1.13.0: план/модель/цель и уведомления А+Б (этапы 3–4)

- Когда: 2026-12-07 03:36 МСК (00:36 UTC), владелец дал «да» на мерж #155/#156 и деплой.
- Что: мост 1.11.0 → **1.13.0** — этап 3 (строки плана/модели/цели в тему, `/plan`)
  и этап 4 (`POST :8098/notify`, шина уведомлений А+Б, дедуп).
- Мерж: #155 (squash `b54ffd2`), затем #156 поверх новой базы (squash `570ac1c`).
  Стековая ветка перебазирована после мержа первого PR — поэтому два коммита в `main`.
- Бэкап: `app.bak-20261207-003602` (авто, `deploy-tgbridge.sh`); состояние — `data/state.json`
  не менялось.
- Портал: пересобран (`57 commands, 33 pages`), страница кода отражает `/plan`.
- `--allow-dirty`: в `/workspace` лежал чужой неотслеживаемый `scripts/links-check.mjs`
  (вне деплоящегося пути, `git status projects/tgbridge` — 0). Флаг применён осознанно,
  запись об этом — здесь; чужой файл не трогали.
- Проверки после (вручную):
  - веб `https://agents.offlinenet.io/` и портал `core.offlinenet.io` → `401` без входа (норма);
  - мост `/health` → `version 1.13.0`, `notifications.delivered` растёт (7 событий за 20 с),
    `questions.open 0`, `approvals.open 0`, `stale 32` (архивные, не ошибка);
  - `POST :8098/notify` изнутри контейнера: первый запрос `{ok:true,fallback:true}`
    (тема сессии не указана → «Алерты»), повтор с тем же `dedupeKey` → `skipped:true`,
    запрос без `text` → `400` с текстом ошибки.

- Автозапись: `scripts/deploy-tgbridge.sh`, 2026-12-07 00:36 UTC.
- Коммит: `570ac1c` (ветка `main`).

## 2026-12-07 — 1.11.0: файлы и ссылки в обе стороны (этап 2)

- Когда: 2026-12-07 02:06 МСК (2026-12-06 23:06 UTC), владелец дал «да» на мерж #146 и деплой.
  Коммит `2009311`, версия **1.11.0**. Автозапись скрипта: 23:06 UTC.
- Что: фото из веба/PWA → фото в теме (session/attachment → sendPhoto); файлы из TG →
  ссылка `[📎 имя](inbox/…)` в вебе; `present` → «📦 Результат» с кнопками «📎»;
  кнопка «🔗 Открыть в вебе» на ту же сессию.
- Бэкапы: штатные от скрипта (`app.bak-<штамп>`, `data/state.json.bak-<штамп>`).
- Проверки после:
  - `/health` → `ok:true`, **1.11.0**, `approvals.open 0`, `questions.open 0`;
  - сверка: 45 сессий, 14 активных; портал пересобран (33 страницы, 573 КБ).
  - тесты в CI: 309 зелёных; `secrets`, `static`, `plugins`, `verify` — success.
- Откат: `app.bak-<штамп>` + Start стека `tgbridge`; вернуть 1.10.0.

## 2026-12-07 — 1.10.0: вопросы и подтверждения в теме и в браузере

- Когда: 2026-12-07 01:40 МСК (22:40 UTC). Владелец дал «да» на мерж #129, #142 и деплой.
  Скрипт: `scripts/deploy-tgbridge.sh`, коммит `f66d4d0`, версия **1.10.0**.
- Зачем: вопросы `ask_user_question` и подтверждения `approval/request` должны
  приходить и в веб/PWA, и в тему Telegram, с ответом из любой точки (этапы 0–1
  `docs/triplex.md`).
- Бэкапы: `/opt/stacks/tgbridge/app.bak-20261206-2240*` (прежняя 1.8.0),
  состояние — штатный `data/state.json.bak-*` (строку пишет скрипт).
- Плагины: `@stratum/question-telegram` 0.1.0 установлен (`application: applied`),
  `@stratum/approval-telegram` 0.3.0 перезапущен toggle-ем строки профиля
  (`include:approval-telegram` false → true), код в профиле — ссылка на репозиторий.
- Проверки после:
  - `/health` → `{"ok":true,"version":"1.10.0",…,"approvals":{"open":0},"questions":{"open":0,"topics":[]}}`;
  - приёмники живые: `POST :8098/question` и `POST :8098/approval` на неизвестную
    сессию → `unavailable` (бота не трогают, карточек не создают);
  - привязки: 45 сессий проверено, 16 активных; портал пересобран (33 страницы, 562 КБ).
- Откат: `app.bak-<штамп>` + Start стека `tgbridge`; плагины —
  `plugin_manager remove_bundle @stratum/question-telegram` и toggle approvals 0.2.0.

## 2026-12-06 — фикс защиты служебных тем (точное имя)

- Когда: 2026-12-06 04:20 МСК (01:20 UTC). Владелец дал «да» на мерж и деплой.
  Скрипт: `scripts/deploy-tgbridge.sh`. Коммит `d0d8a38` (PR #119).
- Зачем: владелец попробовал `/sync` в General — из двух живых сессий тему получила одна
  («Изучение DHS плагинов» → #1219), вторая («Кросс-тест ресурсов портала и ИИ-поиск»)
  молча пропущена: защита служебных тем искала слово «кросс-тест» в любом месте названия.
  Тем же правилом не закрывалась архивная тема #529 «Продолжение кросс-теста Stratum».
- Что теперь: `isProtectedTopicName` сравнивает точное имя (с меткой области или без):
  «Алерты», «Кросс-тест», «Кросс-тест отчёт». Алерты и недельный отчёт и так ходят
  по id (`docs/recon/notify.json`: 510 отчёт, 511 алерты).
- Бэкапы: `data/state.json.bak-20261206-011955` (22 886 байт),
  `app.bak-20261206-011958`, `/opt/stacks/portal/html.bak-20261206-011958`.
- Проверки после рестарта:
  - `/health` → `ok:true`, `1.8.0`, `active 0`, `queued 0`;
  - архивные темы: 28 из 28 закрыты, открытых архивных — **0** (включая #529);
  - контрольная проверка живьём: без темы осталась 1 сессия, её тема
    «workspace · Кросс-тест ресурсов портала и ИИ-поиск» — `защищено: false`,
    то есть `/sync` теперь её создаст;
  - портал: 33 файла, 21 страница, 56 команд, v1.4.0, код 514 КБ.
- Откат: `app.bak-20261206-011958` + `Start`; состояние —
  `data/state.json.bak-20261206-011955`.

## 2026-12-06 — 1.8.0 + фикс 429 (пакетная синхронизация тем)

- Когда: 2026-12-06 03:55 МСК (00:55 UTC). Владелец дал «да» на рестарт в чате.
  Скрипт: `scripts/deploy-tgbridge.sh` (check + тесты + smoke + бэкап + рестарт +
  портал + автозапись). Коммит `177d061` (PR #114).
- Зачем рестарт: код 1.8.0 уже стоял, но пакетное закрытие тем упиралось в
  `429 retry after 41 с` (26 тем одновременно). Фикс: пауза 1,2 с между
  операциями с темами, до 6 тем за сверку, повтор по короткому `retry after`,
  длинный — перенос на следующую сверку.
- Бэкапы: `data/state.json.bak-20261206-005510` (22 886 байт),
  `app.bak-20261206-005513`, `/opt/stacks/portal/html.bak-20261206-005513`.
- Проверки после рестарта:
  - `/health` → `ok:true`, `1.8.0`, `active 0`, `queued 0`, `stale 27`;
  - в коде на сервере есть `TOPIC_BATCH_LIMIT`/`summaryText` (`grep -c` в `app/src`);
  - заливка стопа 429 больше не повторялась: стартовая сверка прошла без
    `closeForumTopic failed` в логе;
  - в `state.json`: 38 привязок, 11 активных, 27 архивных, **26 тем закрыто**;
    одна осталась открытой намеренно — `#529 «workspace · Продолжение
    кросс-теста Stratum»` (служебная тема «Кросс-тест», `isProtectedRecord`);
  - портал: 33 файла, 21 страница, 56 команд, страница кода 513 КБ (включая
    раздел «Пакетная синхронизация» и новые тексты `/reconcile`).
- Живое с #General: сессия `session-8b815cd8-…` переименована в вебе в
  `workspace · General` (чтобы тема была видна в списке сессий как обычная),
  привязка `chat:0` — `active`, `primary`.
- Откат: вернуть `app.bak-20261206-005513` и `Start`; состояние —
  `data/state.json.bak-20261206-005510`. Автоматика выключается `/archive_sync off`.

## 2026-12-06 — портал 1.3.0 (наполнение)

- Когда: 2026-12-06 03:45 МСК (00:45 UTC), два прогона `--portal-only` из ветки
  `fix/portal-map-1` (второй — чтобы подвал показывал коммит наполнения `b775d1b`).
  Владелец: «делаем», «на все да».
- Что: 9 новых страниц — /documents.html (индекс 121 документа), /security.html,
  /monitoring.html, /backup.html, /backlog.html, /sessions.html, /polygon.html,
  /crypto.html, /journal.html. Весь инвентарь разобран по страницам
  (`INVENTORY_SECTIONS`): на /resources.html — «Почта» и «Сертификаты»,
  на /infra.html — «Железо и ОС». Всего 33 страницы, меню 38 пунктов.
- Бэкапы: `/opt/stacks/portal/html.bak-20261206-004539` (страницы до 1.3.0);
  предыдущие бэкапы 1.2.2 и 1.2.1 — `...-004529`, `...-003722`.
- Проверки после:
  - 33 файла, у всех 38 пунктов меню, карта — 33 строки, «нет в карте» пусто;
  - подвал `v1.3.0 · b775d1b`; `Cache-Control: no-store` на HTML;
  - `python3 docs/portal/test_portal.py` — зелёный; `recon-run --static` — 144 объекта.
- Откат: `html.bak-20261206-004539`; код страниц — коммит до `b775d1b`.
- После мержа PR #112 (`c0e6562`) портал пересобран из `main`: 2026-12-06 04:03 МСК,
  подвал `v1.3.0 · 61f685f`, бэкап `html.bak-20261206-010303`.

## 2026-12-06 — портал 1.2.2 (карта и кэш)

- Когда: 2026-12-06 03:37 МСК (00:37 UTC). Владелец дал «да» в чате «core.offlinenet.io
  — тотальный контроль»: «начинай: карта + кэш + цифры». Ветка `fix/portal-map-1`,
  PR #112, коммит `8aa2a26`.
- Что поменялось: меню и карта портала собираются из одного списка `PAGES`
  (`NAV_TREE` удалён); карта показывает 24 страницы из 24 (было 21 — без
  `/control.html`, `/plugins.html`, `/mobile.html`); количество команд бота на
  главной считается из `ui.js` (56); версия 1.2.2.
- Стек `portal` впервые обновлён из репозитория (`infra/portal/docker-compose.yml`):
  добавлен `/opt/stacks/portal/nginx.conf` → `/etc/nginx/conf.d/default.conf`,
  HTML отдаётся с `Cache-Control: no-store` — устаревшее меню больше не залипает
  в браузере. Конфиг проверен `nginx -t` в одноразовом контейнере до обновления.
- Бэкапы: `/opt/stacks/portal/html.bak-20261206-003722` (страницы до сборки);
  прежний compose стека — в бэкапе Portainer (`scripts/portainer-backup.mjs`),
  откат — `infra/portal/README.md`.
- Проверки после:
  - контейнер `portal` — `Up`, внутри 24 страницы, у всех в меню 29 пунктов;
  - `/sitemap.html` — 24 строки, «в карте нет» — пусто; `/index.html` — «56 команд»;
  - подвал — `v1.2.2 · 8aa2a26`;
  - `Cache-Control: no-store, max-age=0` на HTML, `no-cache` на `style.css`, 404 не ломается;
  - монитор Kuma «Portal» — 401 непрерывно, без провала;
  - `python3 docs/portal/test_portal.py` — зелёный.
- Откат: страницы — `html.bak-20261206-003722`; конфиг — сборка из
  `infra/portal/` предыдущего коммита (`infra/portal/README.md`).

## 2026-12-06 — 1.8.0 (ТЗ #General и архив сессий)

- Когда: 2026-12-06 02:57 МСК (2026-12-05 23:57 UTC). Владелец дал «да» в чате
  «Доработка Бота». Скрипт: `scripts/deploy-tgbridge.sh` (check + тесты + smoke +
  бэкапы + рестарт + портал + эта запись).
- Что поменялось (ветки и PR):
  - `feat/tgbridge-general-topic-1` (#100, `b79747e`) — #General (`chat:0`) получает
    постоянную сессию (`ensureGeneralBinding()`, `src/features/general.js`);
  - `feat/tgbridge-archive-sync-1` (#103, `7025290`) — `/archive_sync` (по умолчанию
    выключено): тема закрывается по архиву сессии и открывается с гистерезисом 5 минут;
  - релиз `chore/tgbridge-1.8.0` (#105, `c045868`), тег `tgbridge-v1.8.0`.
- Миграция состояния: нет. Новые ключи `bindings[key].topicClosed`/`closedAt`/
  `cameBackAt` и `state.archiveSync` необязательные — старый образ их не читает.
- Бэкапы перед деплоем:
  - `data/state.json.bak-20261205-235644` (снят до деплоя, 19 646 байт);
  - `app.bak-20261205-235647` (каталог приложения до подмены);
  - `/opt/stacks/portal/html.bak-20261205-235647` (портал до пересборки).
- Проверки после рестарта:
  - `/health` → `ok:true`, `version 1.8.0`, `active 0`, `queued 0`, `stale 25`;
  - в логе старта: `bot: меню команд установлено ( 56 шт )` (было 55 — добавилась
    `/archive_sync`), `reconcile: проверено 35 active 10 stale 0`,
    `general: сессия session-8b815cd8-bece-4d09-a53e-fb59fb2f6a27 создана и привязана
    к General` — то есть T-120 сработал на живом старте;
  - в `state.json` запись `-1003959616343:0` есть (и в `bindings`, и в проекции
    `threads`); `archiveSync` не выставлен — автоматика осталась выключенной;
  - портал пересобран: 21 страница, 24 файла, страница кода 505 КБ (56 команд).
- Что осталось проверить руками: T-121…T-123 (рестарт, сообщение в General, `/unbind`)
  и T-124…T-127 после `/archive_sync on` — по `docs/tgbridge-test-plan.md`, блок P.
- Откат: остановить контейнер → `sudo cp -a /opt/stacks/tgbridge/app.bak-20261205-235647
  /opt/stacks/tgbridge/app` (или вернуть `data/state.json.bak-20261205-235644`,
  если понадобится снять новую привязку) → Start. Портал — `html.bak-20261205-235647`.
  Версия до деплоя — 1.7.3.

## 2026-12-05 — 1.7.3 (закрытие долгов прогона тестов)

- Повод: прогон тестов бота 05.12 нашёл три долга (см.
  `docs/tgbridge-test-run-2026-12-05.md`). Ветки: `fix/tgbridge-watcher-noise`
  (#73), `fix/tgbridge-vet-audit` (#74), `fix/role-owner-priority` (#71),
  релиз `chore/tgbridge-1.7.3` (#76), тег `tgbridge-v1.7.3`.
- Что поменялось:
  - `/vet` ставит агенту задачу со статическим аудитом `scripts/plugin-audit.mjs`
    вместо несуществующего инструмента `plugin_vet`;
  - владельца из `ALLOWED_USERS` нельзя понизить через `/role`; `/role` объясняет отказ;
  - обрывы подписки считаются в `wsDrops`, `reconnects` — только повторный сбой
    подряд; строки обрыва идут через гейт `createNoiseGate` (окно 5 минут).
  Тестов 253, меню 55 команд.
- Деплой: `scripts/deploy-tgbridge.sh` из `/workspace` на коммите `f3a9d48`,
  2026-12-05 11:59 UTC. Бэкап предыдущей версии — `/opt/stacks/tgbridge/app.bak-20261205-115925`
  (в нём **1.7.2**); состояние не менялось. Рестарт через Portainer API — `204`,
  контейнер `running`, `RestartCount=0`, старт `11:59:43 UTC`.
- Проверки после: `/health` → `{"ok":true,"version":"1.7.3","transport":"api",
  "apiBase":"http://172.20.0.8:3080","active":0,"queued":0,"parallelLimit":2,
  "mirror":{"delivered":0,"failed":0,"lagAvgMs":0,"lagMaxMs":0},"reconnects":0,
  "wsDrops":0,"stale":12}`; в логе `bot: меню команд установлено ( 55 шт )`,
  `reconcile: проверено 24 active 12 stale 0`; портал пересобран
  (55 команд, 16 доменов, 15 стеков, code 469 КБ, map 53 КБ).
- Откат: `sudo rm -rf /opt/stacks/tgbridge/app/src && sudo cp -a
  /opt/stacks/tgbridge/app.bak-20261205-115925/src /opt/stacks/tgbridge/app/src`
  и тем же образом `bridge.js`/`package.json`, затем Portainer → `tgbridge` → Restart.
  Состояние откатывать не нужно (схема та же).
- Автозапись скрипта (D11) появилась и проверена; эта запись её дополняет
  (бэкап, рестарт, портал, откат).

## 2026-12-05 — восстановление роли владельца (тест T-03)

- Что случилось: при проверке ролей в проде в `state.roles` осталась запись
  `{"60148637":"viewer"}` — владелец сам себе выдал роль viewer, и бот стал отвечать
  «Ваша роль — только чтение». В `roles.js` роль из `state.roles` имеет приоритет
  над `ALLOWED_USERS`, поэтому «owner из настроек» перестал действовать.
- Что сделали: бэкап `data/state.json.bak-20261205-011500`; контейнер остановлен;
  ключ `60148637` удалён из `state.roles` (пустой объект удалён); контейнер запущен.
- Проверки: `/health` → `ok:true`, `version 1.7.2`, `active 0`, `queued 0`;
  в `state.json` ключа `roles` больше нет → роль берётся из `ALLOWED_USERS` (owner).
- Откат: вернуть `state.json.bak-20261205-011500` при остановленном контейнере.
- Долг (P1): `roleOf()` должен отдавать `owner` для id из `ALLOWED_USERS` с ролью
  owner **до** проверки `state.roles`, чтобы тест T-03 не мог отнять владельца.
- Долг закрыт кодом 2026-12-05: ветка `fix/role-owner-priority` — `roleOf()`
  проверяет `ALLOWED_USERS` раньше `state.roles`, `/role` отказывает на понижение
  владельца с объяснением; тесты `projects/tgbridge/test/roles.test.js`.
  В проде появится со следующим деплоем — тогда же запись выше дополнится
  результатом проверки.

## 2026-12-04 — проверка зеркала web ↔ Telegram (без деплоя)

- Повод: владелец проверял зеркало в обе стороны в теме «Test» (сессия
  `e04f74f1`, привязка `-1003959616343:266`).
- Чем проверяли: `/health` моста (порт 8098 внутри контейнера) и stdout-лог
  контейнера `tgbridge` через Portainer API (`scripts/ct-exec.mjs`, только чтение).
- Результат по логу:
  - `21:11:29` — `mirror: session-e04f74f1 👤 (веб) проверка зеркала web→tg 04.12`;
  - `21:13:11` — `mirror: session-e04f74f1 🤖 (веб) Зеркало web → Telegram проверено…`;
  - `21:29:17` — `mirror: session-e04f74f1 👤 (веб) test`;
  - дублей нет, `failed: 0`, `reconnects: 0`, средняя задержка 277 мс,
    максимум 1,3 с (норма — p95 ≤ 5 с).
- Побочное наблюдение: в логе периодически повторяется
  `getUpdates error: fetch failed` — таймауты long polling, на доставку не влияют.
  Исправлено в 1.7.2 (запись ниже). Прод в ходе проверки не менялся.

## 2026-12-04 — 1.7.2: тихий поллер

- Ветка `feat/log-noise` от `origin/main` (`5fd5e5f`), коммит `a757091`. Файлы:
  `projects/tgbridge/src/lib/log-throttle.js` (новый),
  `projects/tgbridge/src/poll.js`, `projects/tgbridge/src/lib/telegram.js`,
  тест `projects/tgbridge/test/poll-noise.test.js`.
- Что поменялось: транспортные сбои `getUpdates` пишутся одной строкой на окно
  (5 минут) с числом повторов, восстановление — одной строкой; ответы Telegram
  с ошибкой логируются как раньше; у `tg()` появился флаг `quietTransport`.
- Проверки до деплоя: `npm run check` — 35 файлов; `npm test` — 242 теста,
  падений нет.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-04 21:36 UTC; smoke API — `ok`,
  портал пересобран (463 КБ, 55 команд). Бэкап `app.bak-20261204-213626`
  (в нём **1.7.1**). Состояние не менялось.
- Проверка после: `/health` → `"ok":true`, `"version":"1.7.2"`, `active 0`,
  `queued 0`, `mirror.delivered 0` (счётчики с рестарта), в логе
  `bot: меню команд установлено ( 55 шт )`.
- Откат: `app.bak-20261204-213626` поверх `/opt/stacks/tgbridge/app` +
  Portainer → стек `tgbridge` → Restart.

## 2026-12-04 — 1.7.1: 429-ретрай зеркала, тихая сверка, контекст в /usage, /vet

- Ветки: `fix/tgbridge-mirror-429` (#61), `fix/tgbridge-reconcile-noise` (#62),
  `feat/tgbridge-usage-context` (#63), `feat/tgbridge-vet` (#64), релиз
  `chore/tgbridge-1.7.1` (#65). Тег `tgbridge-v1.7.1`.
- Что поменялось: зеркало повторяет доставку при 429 (`retry_after`, до 2 раз);
  `reconcile` повторяет `editForumTopic` один раз на сетевой сбой, пишет одну
  строку `warn` раз в 30 минут и проверяет живость темы раз в 30 минут;
  `/usage` показывает занятость контекста (окно официальных моделей — 1 048 576);
  `/vet <пакет>` ставит агенту задачу прогнать `plugin_vet` (только чтение).
  Меню — 55 команд.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-04 20:46 UTC; бэкап
  `app.bak-20261204-204625` (в нём **1.7.0**); состояние не менялось.
- Проверки: `/health` → `ok:true`, `version 1.7.1`, `active 0`, `queued 0`;
  в логе `bot: меню команд установлено ( 55 шт )`; портал собран (454 КБ, 55 команд).
- Откат: `app.bak-20261204-204625` поверх `app` + Portainer → `tgbridge` → Restart.

## 2026-12-04 — 1.7.0: кнопки «🔗» в /sessions

- PR #60, тег `tgbridge-v1.7.0`. `/sessions` получил нумерацию строк и кнопки
  «🔗 N» со ссылкой `https://agents.offlinenet.io/?session=<id>` (плагин
  `dsh-deeplink`). Меню — 54 команды.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-04 20:36 UTC; бэкап
  `app.bak-20261204-203620` (в нём **1.6.6**).
- Проверки: `/health` → `version 1.7.0`; портал собран; поведение проверено
  владельцем в теме General.
- Откат: `app.bak-20261204-203620` + Restart.

## 2026-12-03 — 1.6.6: /alerts_topic и защита служебных тем

- Коммиты: `2d72b51` (feat(bot): alerts topic command and protected service topics),
  `7977cd6` (bump 1.6.6). Тег `tgbridge-v1.6.6` **не создан** — долг релиза.
- Что поменялось: команда `/alerts_topic` — назначить тему алертов из самой темы;
  служебные темы «Алерты» и «Кросс-тест …» защищены: `src/lib/topics.js`
  (`isProtectedRecord`), `reconcile` их не переименовывает, `/sync`, `/retitle`
  и `/title` их пропускают, в служебной теме не создаётся сессия;
  тесты `test/topics.test.js`. Меню — 54 команды.
- Деплой: файлы приложения обновлены 2026-12-03 12:40–12:47 UTC (по mtime
  `app/package.json` и `app/src/commands.js`), бэкап `app.bak-20261203-124638`;
  контейнер пересоздан 16:54 UTC (по `State.StartedAt`, `RestartCount=0`).
  Логи более раннего прогона недоступны (контейнер пересоздан), поэтому время
  скрипта восстановлено по бэкапу и mtime, а не по логу деплоя.
- Бэкапы: приложение — `/opt/stacks/tgbridge/app.bak-20261203-124638` (**1.6.5**,
  цель отката); состояние — схема `state.json` не менялась, ближайшая
  страховочная копия — `state.json.bak-20261202-221120`.
- Проверки после старта (2026-12-03 16:54 UTC):
  - `/health` → `ok:true`, `version 1.6.6`, `transport: api`, `active:0`, `queued:0`;
  - в логе `bot: меню команд установлено ( 54 шт )`, `reconcile: проверено 19
    active 19 stale 0`;
  - ошибок доставки нет (все `getUpdates error: fetch failed` — сетевые блипы,
    бот продолжает опрос);
  - 2026-12-04 16:57 UTC: `/health` → `mirror.delivered 48`, `mirror.failed 2`,
    `reconnects 58`, `stale 10`.
- Откат: `app.bak-20261203-124638` (1.6.5) поверх `/opt/stacks/tgbridge/app`,
  затем Portainer → `tgbridge` → Restart. Состояние откатывать не нужно.

## 2026-12-02 — 1.6.5: /reconcile, авто-синк из конфига, тихие логи

- PR #40 (`/reconcile`), #41 (таймауты follow не реконнекты), #42 (`AUTO_SYNC_AREAS`
  + тихий `archive list`), #43 (релиз 1.6.5), #44 (Portainer: не терять `Env` стека).
  Ветки влиты в `main`, тег `tgbridge-v1.6.5`.
- Перед деплоем: бэкапы `/opt/stacks/tgbridge/data/state.json.bak-20261202-221120`,
  `secrets/bridge.env.bak-20261202-221120`; в `bridge.env` (600) добавлен
  `AUTO_SYNC_AREAS=/workspace` — седьмой ключ, остальные не тронуты.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-02 22:11 UTC (23:11 CET, 01:11 МСК 3 декабря),
  бэкап приложения `app.bak-20261202-221125`, 30 js-файлов, контейнер перезапущен.
- Проверки: `/health` → `ok:true`, `version 1.6.5`, `mirror.delivered 1`,
  `reconnects 0`, `stale 0`; меню — **53 команды**; `reconcile: проверено 14,
  active 14, stale 0`; в `state.json` `autoSync: ["/workspace"]`;
  за 2 минуты после рестарта в логах нет `archive list` и `таймаут потока`.
- Откат: код — `/opt/stacks/tgbridge/app.bak-20261202-221125`, состояние —
  `data/state.json.bak-20261202-221120`, конфиг — `secrets/bridge.env.bak-20261202-221120`;
  затем Portainer → `tgbridge` → Restart. Версия на проде до отката — 1.6.4.

## 2026-12-02 — портал: «Тесты сервера» и «Тесты безопасности»

- Ветка `feat/portal-tests`, PR #34: `docs/portal/checks_page.py` (общий генератор),
  планы `docs/server-test-plan.md` (S-01…S-21) и `docs/security-test-plan.md`
  (SEC-01…SEC-23), статусы `docs/portal/{server,security}-status.json`,
  новые пункты меню «Тесты» в `build.py`.
- Деплой: `scripts/deploy-tgbridge.sh --portal-only` — 2026-12-02 22:16 UTC
  (00:16 МСК 3 декабря). Код бота не копировался, рестарта не было.
- Проверки: сборка — 12 страниц, `server-tests` 7/21 и `security-tests` 9/23;
  на хосте `server-tests.html` 10 880 байт, `security-tests.html` 11 605 байт;
  ссылки на новые страницы есть в навигации всех страниц;
  `https://core.offlinenet.io/server-tests.html` → 401 без логина (Access List).
- Откат: `git checkout <sha до PR #34> -- docs/portal docs/*-test-plan.md` и
  снова `--portal-only` (или удалить два html-файла). Бот не затрагивается.

## 2026-12-02 — тестовый стек tgbridge-test (L3)

- Ветка `feat/tgbridge-test-stack`, PR #33: `scripts/deploy-tgbridge-test.sh`
  (по умолчанию проверки и план, изменения — с `--apply`), `scripts/portainer-stack.mjs`
  (стек через Portainer API), `infra/tgbridge-test/README.md`.
- Стек создан в Portainer: `Stacks → tgbridge-test` (id 14), контейнер `tgbridge-test`.
  Каталог `/opt/stacks/tgbridge-test`: `app` (код 1.6.4, 30 js-файлов),
  `secrets/bridge.env` (600, 4 ключа), `data`. Прод-стек `tgbridge` не тронут.
- Отдельный бот `@stratum_test_bot`, группа «Stratum test» (`-1005910090603`,
  супергруппа с темами, бот — админ с «Manage topics»),
  `ALLOWED_USERS=60148637,9110540524` (второй — тестовый аккаунт для L4).
- Проверки после старта: логи — `tgbridge: started`, `alerts endpoint on :8098`,
  `bot: меню команд установлено ( 52 шт )`, `reconcile: проверено 0`;
  `/health` изнутри контейнера — `ok:true`, `version 1.6.4`, `transport: api`;
  `state.json` — offset ушёл на `565991019`; владелец подтвердил ответ `/id` в группе.
- Откат: Portainer → Stacks → `tgbridge-test` → Delete; код — из
  `/opt/stacks/tgbridge-test/app.bak-<штамп>` (хранится 3); полное удаление каталога —
  только после подтверждения. Прод не затрагивается ни одним шагом.
- Дальше: L2 — полигон команд (`test/polygon.test.js`) и портал «Тесты»; L4 — E2E.

## 2026-12-01 — портал: вертикальный навигатор

- Ветка `feat/tgbridge-bot-map`, коммит `ce0b118`: верхнее меню заменено деревом
  справа — группы «Панель», «Бот», «Сервер», «Проект», подменю в `<details>`;
  каркас общий для всех страниц, панель стала генерируемой из `index_body.html`.
  Сгенерированные страницы `docs/portal/html` убраны из git (`.gitignore`).
- Деплой: `scripts/deploy-tgbridge.sh --portal-only` — 2026-12-01 22:06 UTC
  (23:06 CET). Код бота не копировался, рестарта не было.
- Проверки: `index.html` — 4 947 байт (`md5 51ea3d0ceca975724464af2e63d57a46`),
  `map.html` — 58 055 байт (`md5 127c29cc6207bb1e9ccb33b66bf1d4fd`); меню есть
  на всех страницах, текущая подсвечена; `https://core.offlinenet.io/` → 401 без
  логина (Access List).
- Откат: `git checkout ce0b118^ -- docs/portal` и пересобрать `--portal-only`;
  бот не затрагивается.

## 2026-12-01 — портал: карта бота и прогресс тестов

- Ветка `feat/tgbridge-bot-map`, коммит `84e78e1`: страница **`/map.html`** —
  блок-схема пути сообщения, подсистемы бота и чек-лист всех проверок из
  `docs/tgbridge-test-plan.md`. Прогресс в шапке считается по
  `docs/portal/test-status.json`; «финальная галка» появляется, когда все
  проверки отмечены `pass`. Источник страницы — `docs/portal/map_page.py`,
  сборка — тот же `build.py`, ссылка «карта» добавлена в навигацию `index.html`.
- Деплой: `scripts/deploy-tgbridge.sh --portal-only` — 2026-12-01 21:40 UTC
  (22:40 CET). Новый флаг обновляет только страницы портала: код бота не
  копировался, рестарта не было.
- Проверки: `/opt/stacks/portal/html/map.html` — 57 291 байт, 113 проверок,
  `md5 f56ae209ef1a902378bb6035395fa7f5`; `https://core.offlinenet.io/map.html`
  → 401 без логина (Access List — так и надо).
- Схема в двух вариантах: широкая (пять обработчиков в ряд) и узкая (один столбец) —
  на телефоне показывается узкая, таблица проверок — в три колонки, чтобы читалась
  без горизонтальной прокрутки.
- Откат: удалить `/opt/stacks/portal/html/map.html`, вернуть `index.html` из
  коммита до `84e78e1` и пересобрать с `--portal-only`. Бот не затрагивается.
- Замечание: в плане не 104, а **113** проверок — T-00.1…T-00.5 и T-01…T-108;
  счётчик страницы считает реальные ID из плана.

## 2026-12-01 — этап 1: модель привязок

- Ветка: `feat/tgbridge-bindings`, коммиты `e3ad9fd` (этап 1), `9e90a4c`
  (`TOPIC_NOT_MODIFIED` + сборка портала), `abe1ff9` (`checkedAt` в reconcile,
  тихий лог `TOPIC_NOT_MODIFIED`) и `235c911` (проверка живости темы в reconcile).
  В `main` не влито.
- Что поменялось: `state.bindings` вместо `threads` (с проекцией для отката),
  `reconcile()` при старте/после `/open`/перед `/sync`/раз в 5 минут, watcher
  с несколькими целями и backoff, догон пропуска по курсору, команды `/rebind`,
  `/unbind`, `/bindings`. B1–B12 закрыты, тесты 48/48.
- Деплой: `scripts/deploy-tgbridge.sh` (полный, с рестартом и порталом), четыре прогона
  2026-12-01: 07:02–07:08 UTC — код, портал, `TOPIC_NOT_MODIFIED`, `checkedAt`;
  14:21 UTC — проверка живости темы (коммит `235c911`); 15:16 UTC — зеркало
  ответов из веба (1.2.0, коммит `4dd722b`).
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-151618` (до пятого),
    `…142106`, `…070726`, `…070407`, `…070252` (до первого, «до этапа 1»);
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-151615`,
    `…142105`, `…070725`, `…070405`, `…070248` (до первого — чистая копия без bindings).
- Проверки после:
  - `/health` → `{"ok":true,"transport":"api",…}`;
  - после последнего деплоя: `reconcile: проверено 5 active 4 stale 0 … удалено тем 1` —
    удалённая тема `#187` снята автоматически, в General ушло уведомление;
  - в `state.json` 4 записи `bindings`, все `active`, `threads` — 4 (проекция);
  - у всех привязок заполнены `checkedAt` и (кроме General) `topicName`;
  - страница кода на портале собрана (357 КБ, `bindings.js` внутри);
  - сессия удалённой темы осталась в вебе — так и задумано: `/unbind` и удаление темы
    не архивируют разговор;
  - зеркало 1.2.0: при старте `reconcile: проверено 4 active`, ошибок нет; ответы
    из веба проверяются владельцем в теме Test2.
- Откат кода:

  ```bash
  sudo rm -rf /opt/stacks/tgbridge/app/src
  sudo cp -a /opt/stacks/tgbridge/app.bak-20261201-070252/src /opt/stacks/tgbridge/app/src
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-070252/bridge.js /opt/stacks/tgbridge/app/bridge.js
  # Portainer → Stacks → tgbridge → Restart
  ```

  Старый код читает `state.threads`; миграция его не удаляет, поэтому темы после
  отката остаются. Откат состояния (только если миграция что-то испортила):

  ```bash
  sudo cp -a /opt/stacks/tgbridge/data/state.json.bak-20261201-070248 /opt/stacks/tgbridge/data/state.json
  ```

- Замечания:
  - первый прогон оставил портал без обновления: новые файлы были с правами `600`,
    хостовый `python3 docs/portal/build.py` не смог их прочитать. Исправлено
    `chmod 644`; файлы в git права не хранят, повторять не нужно.
  - Telegram на первое переименование темы отвечает `TOPIC_NOT_MODIFIED` (имя уже
    такое). С `9e90a4c` это считается успешной синхронизацией: имя сохраняется в
    привязке, и каждые 5 минут API больше не дёргается; с `abe1ff9` строка не
    пишется в лог как ошибка.
  - `checkedAt` обновляется на каждой сверке (раньше у переименованной темы
    оставался «никогда»).
  - живость темы проверяется тем же `editForumTopic`: удалённая тема отвечает
    `TOPIC_ID_INVALID` → привязка снимается за ≤5 минут. Бот теперь считает себя
    хозяином имени темы: ручное переименование вернётся к `область · название сессии`.

## 2026-12-01 — 1.3.0: отчёт о бэкапах (и инцидент с package.json)

- Коммиты: `5b8996f` (версия в `/health`), `ce51eff` (отчёт о бэкапах),
  `9c754e8` (тест команды) и фикс deploy-скрипта (health-gate + `package.json`).
- Что поменялось: `/backup watch` включает ежедневный отчёт в тему после 06:00 МСК;
  `/backup off` выключает; `/health` отдаёт версию.
- Инцидент: первый прогон 1.3.0 в 16:34 UTC ушёл в crash-loop — `approvals.js`
  требует `package.json`, а deploy-скрипт копировал только `src` и `bridge.js`.
  Контейнер перезапускался ~3 минуты. Исправлено: скрипт ставит `package.json`
  и после рестарта проверяет `/health` (падает с подсказкой отката, если нет ответа).
  Состояние не пострадало, привязки не потеряны.
- Бэкапы:
  - приложение: `app.bak-20261201-163439` — рабочий 1.2.0 (цель отката на этот слой);
    `…163512` и `…163536` — промежуточные копии сломанного 1.3.0;
  - состояние: `state.json.bak-20261201-163439`.
- Проверки после восстановления: `running`, `RestartCount=0`,
  `/health` → `{"ok":true,"version":"1.3.0",…}`, `reconcile: проверено 4 active`,
  портал собран (371 КБ, `backup.js` внутри).
- Откат: `app.bak-20261201-163439` (1.2.0) + Restart; состояние откатывать не нужно.

## 2026-12-01 — 1.4.0: очередь и занятость агента

- Ветка: `feat/tgbridge-queue`, коммиты `bffc99b` (очередь, тесты, docs),
  `64d867a` (релиз 1.4.0: версия и CHANGELOG) и `3792382` (фикс деплой-скрипта,
  см. замечания). Тег — `tgbridge-v1.4.0` (на `64d867a`).
- Что поменялось: один ход на тему на обоих транспортах; сообщение в занятую тему
  встаёт в очередь с позицией (`🕒 В очереди: N`), старт из очереди объявляется
  (`▶️ Начинаю`); `/queue` показывает очередь бота и `session/state` агента;
  `/stop` отменяет текущий ход темы и снимает её задачи; `/health` отдаёт `queued`.
  Исправлены два параллельных хода одной темы в режиме `api` и «зависшее» ожидание
  после `session/cancel`. Тесты 64/64. Спецификация — `projects/tgbridge/docs/QUEUE.md`.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-01 17:11–17:12 UTC, полный прогон
  с рестартом (smoke API: 16 сессий, quick ok; `restart: 204`), затем 17:12 UTC
  `--no-restart` — пересборка портала после фикса прав (см. замечания).
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-171158` — рабочий **1.3.0**
    (цель отката); `app.bak-20261201-171248` — копия 1.4.0 перед вторым прогоном.
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-181150`
    (штамп локальный, CET; 17:11:50 UTC). Схема `state.json` не менялась —
    очередь живёт в памяти процесса, миграции нет.
- Проверки после:
  - `/health` → `{"ok":true,"version":"1.4.0","transport":"api","active":0,"queued":0,"parallelLimit":2}`;
  - контейнер `running`, `RestartCount=0`;
  - в проде `app/src/features/queue.js` (29 файлов в `src`), `package.json` 1.4.0;
  - при старте `reconcile: проверено 4 active 4 stale 0`, удалённых тем 0;
  - `state.json`: 4 `bindings`, все `active`; `threads` — 4 (проекция); `inflight` пуст;
    ключа `queue` в состоянии нет (осознанно);
  - страница кода на портале пересобрана (392 КБ, `queue.js` внутри);
  - живая проверка в Telegram — за владельцем: два сообщения подряд в одну тему
    (`🕒 В очереди: 1`, затем `▶️ Начинаю`), `/queue` (обе очереди), `/stop`.
- Откат кода:

  ```bash
  sudo rm -rf /opt/stacks/tgbridge/app/src
  sudo cp -a /opt/stacks/tgbridge/app.bak-20261201-171158/src /opt/stacks/tgbridge/app/src
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-171158/bridge.js /opt/stacks/tgbridge/app/bridge.js
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-171158/package.json /opt/stacks/tgbridge/app/package.json
  # Portainer → Stacks → tgbridge → Restart
  ```

  Состояние откатывать не нужно (схема та же); страховочная копия — `state.json.bak-20261201-181150`.
- Замечания:
  - повтор инцидента 1.3.0 с порталом: новый файл `src/features/queue.js` создан
    с umask 077, хостовый `python3 docs/portal/build.py` не смог его прочитать
    (`PermissionError`). Бот при этом задеплоен и здоров. Исправлено `chmod 644`
    и защитой в `scripts/deploy-tgbridge.sh` (коммит `3792382`): перед сборкой
    портала скрипт делает `chmod -R a+rX` по каталогу проекта. Повторный прогон
    `--no-restart` собрал портал (392 КБ).
  - `archive list: aborted` и таймауты `session/follow` в логах — известный шум
    старого контейнера (`sessions.js:88`), к изменению не относятся: после рестарта
    в логах только старт, подключение к API и `reconcile`.
  - очередь в памяти: после рестарта ожидающие задачи не выполняются (описано
    в `QUEUE.md`); `inflight` был пуст, предупреждать было не о чем.

## 2026-12-01 — 1.5.0: метрики моста

- Ветка: `feat/tgbridge-metrics` (коммит `6ceb522`, PR #7 в `main`), релиз —
  `chore/tgbridge-1.5.0` (`b9a699e`: версия и CHANGELOG), тег `tgbridge-v1.5.0`.
- Что поменялось: `/metrics` — экран метрик (зеркало и задержка, реконнекты и догоны,
  stale-привязки, счётчики очереди и ходов); `/health` отдаёт `mirror`
  (`delivered`, `failed`, `lagAvgMs`, `lagMaxMs`), `reconnects`, `stale`;
  watcher считает реконнекты и задержку доставки, tasks — счётчики очереди.
  Спецификация — `projects/tgbridge/docs/METRICS.md`, тесты 70/70.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-01 17:45 UTC, полный прогон
  (smoke API: 16 сессий, quick ok; `restart: 204`).
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-174552` — рабочий **1.4.0**
    (цель отката);
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-184550`
    (штамп локальный, CET; 17:45:50 UTC). Схема `state.json` не менялась.
- Проверки после:
  - `/health` → `{"ok":true,"version":"1.5.0",…,"mirror":{"delivered":0,"failed":0,"lagAvgMs":0,"lagMaxMs":0},"reconnects":0,"stale":0}`;
  - `getMyCommands` → 50 команд, в списке есть `queue`, `metrics`, `stop`;
  - при старте `bot: меню команд установлено ( 50 шт )`, `reconcile: проверено 4 active`;
  - в проде 30 файлов `src` (добавлен `features/metrics.js`);
  - портал пересобран: `portal built: 50 commands, … code 404 КБ`;
    в `bot.html` есть `/metrics`, подпись «50 команд»;
  - ошибок после рестарта нет (один `getUpdates error: fetch failed` — сетевой блип).
- Откат кода:

  ```bash
  sudo rm -rf /opt/stacks/tgbridge/app/src
  sudo cp -a /opt/stacks/tgbridge/app.bak-20261201-174552/src /opt/stacks/tgbridge/app/src
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-174552/bridge.js /opt/stacks/tgbridge/app/bridge.js
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-174552/package.json /opt/stacks/tgbridge/app/package.json
  # Portainer → Stacks → tgbridge → Restart
  ```

  Состояние откатывать не нужно; страховочная копия — `state.json.bak-20261201-184550`.
- Замечание: владелец не видел `/metrics` в боте до деплоя — команда появилась в меню
  только после рестарта 1.5.0 (`setMyCommands`), это ожидаемо.

## 2026-12-01 — 1.6.0: хвосты этапа 2 (дедуп, кнопки привязок, вложения)

- Ветки: `fix/tgbridge-render-dedup` (`7094c6a`), `feat/tgbridge-bindings-buttons`
  (`a5e638b`), `feat/tgbridge-attachments` (`ba08929`) — три отдельных изменения.
  Для деплоя собраны в один релиз `chore/tgbridge-1.6.0`: merge-коммит `43e71f9`
  (в него же влит релиз 1.5.0 и поднята версия), тег `tgbridge-v1.6.0`.
  Отдельные ветки оставлены как история; конфликтов в README/CHANGELOG при мерже
  по одной не будет — в релизе всё сведено.
- Что поменялось:
  - **дедупликация зеркала**: буфер 500 id при переполнении вытесняет самый старый
    (`SEEN_LIMIT`), а не очищается целиком — повтор кадра из догона не создаёт
    второе сообщение; после рестарта история по-прежнему не переотправляется;
  - **`/bindings` кнопками**: «Сверить» (`reconcile()`), «Отвязать эту тему»,
    «Алиас», снятие stale/orphan, перенос темы на сессию без темы;
  - **вложения**: документы из Telegram (PDF, архивы, тексты) в `/workspace/inbox/`
    с проверкой типа и размера до скачивания (≤ 20 МБ, блэклист исполняемых),
    санитизацией имени и передачей пути агенту.
  Тесты — 81/81. Документация: `docs/MIRRORING.md`, `docs/telegram-bridge.md`
  (разделы «Вложения»), `CHANGELOG` 1.6.0.
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-01 17:54 UTC, полный прогон
  (smoke API: 16 сессий, quick ok; `restart: 204`).
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-175428` — рабочий **1.5.0**
    (цель отката);
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-185426`
    (штамп локальный, CET; 17:54:26 UTC). Схема `state.json` не менялась.
- Проверки после:
  - `/health` → `{"ok":true,"version":"1.6.0",…,"mirror":{…},"reconnects":0,"stale":0}`;
  - контейнер `running`, `RestartCount=0`; при старте `reconcile: проверено 4 active`,
    `bot: меню команд установлено ( 50 шт )`;
  - в проде 30 файлов `src`: `media.js` с `documentRejection`, `commands.js`
    с `bindingsKeyboard`, `watchers.js` с `SEEN_LIMIT`;
  - портал пересобран (419 КБ), в `bot.html` — «привязки и действия кнопками»;
  - ошибок после рестарта нет (один `getUpdates error: fetch failed` — сетевой блип).
- Откат кода:

  ```bash
  sudo rm -rf /opt/stacks/tgbridge/app/src
  sudo cp -a /opt/stacks/tgbridge/app.bak-20261201-175428/src /opt/stacks/tgbridge/app/src
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-175428/bridge.js /opt/stacks/tgbridge/app/bridge.js
  sudo install -m 644 /opt/stacks/tgbridge/app.bak-20261201-175428/package.json /opt/stacks/tgbridge/app/package.json
  # Portainer → Stacks → tgbridge → Restart
  ```

  Состояние откатывать не нужно; страховочная копия — `state.json.bak-20261201-185426`.
- Итог: чек-лист **этапа 2 закрыт** (зеркало, отчёт о бэкапах, очередь, метрики,
  дедуп, кнопки привязок, вложения).

## 2026-12-01 — 1.6.1: страница-инструкция на портале и подсказка /sessions

- Ветка: `docs/tgbridge-guide`, коммиты `4e2ac95` (лонгрид и страница портала),
  `df1fd97` (подсказка в `/sessions` и документация), `6e943a6` (релиз 1.6.1),
  тег `tgbridge-v1.6.1`.
- Портал: новая страница **`/guide.html`** — инструкция к боту (сценарии, все кнопки,
  все команды, нюансы, глоссарий). Источник — `docs/portal/guide.md` (422 строки
  markdown), рендерер — `docs/portal/md.py` (без зависимостей: h2–h4 с якорями и
  содержанием, списки, таблицы, код, цитаты), сборка — `docs/portal/build.py`.
  Ссылки: в навигации всех страниц, на панели (`index.html`) и на странице бота.
  `scripts/deploy-tgbridge.sh` ставит `guide.html` вместе с остальными страницами.
- Бот: исправлена устаревшая подсказка в `/sessions` и два места в
  `docs/telegram-bridge.md` — веб-сессию **можно** привязать к теме (`/open`)
  и продолжить в ней, ответы видны с обеих сторон. Раньше утверждалось обратное
  (это было верно только для старого режима `headless`).
- Деплой: `scripts/deploy-tgbridge.sh` — 2026-12-01 18:20 UTC, полный прогон
  (smoke API quick ok, `restart: 204`), портал пересобран.
- Бэкапы:
  - приложение: `/opt/stacks/tgbridge/app.bak-20261201-182028` — рабочий **1.6.0**
    (цель отката);
  - состояние: `/opt/stacks/tgbridge/data/state.json.bak-20261201-192026`.
- Проверки после:
  - `/health` → `{"ok":true,"version":"1.6.1",…}`; контейнер `running`, `RestartCount=0`;
  - на сервере `/opt/stacks/portal/html/guide.html` — 39 861 байт, 10 разделов,
    оглавление с якорями; ссылки на инструкцию есть в `bot.html` и `index.html`;
  - `https://core.offlinenet.io/guide.html` → 401 без логина (доступ по списку — так и надо);
  - ошибок после рестарта нет.
- Откат: `app.bak-20261201-182028` + Restart; портал — пересобрать из прежнего коммита.
