# Плагины DSH: что есть в мире и что имеет смысл нам

Собрано 2026-12-03 по нескольким источникам: GitHub (`awesome-dsh-plugin`,
`walkinglabs/awesome-deepseek-harness-plugins`, topic `dsh-plugin`), реестр
[dshplugin.app](https://dshplugin.app/), каталог
[deepseek-code.com](https://deepseek-code.com/plugins/), замер npm-загрузок
[apimodels.app](https://apimodels.app/dsh-plugins), HN, Habr.

## Масштаб

| Что | Сколько |
|---|---|
| Официальных пакетов в `0.2.2-rc.5` | 282 (в профиле `web` активно 195 строк) |
| Индекс сообщества dshplugin.app | 3 550 |
| Каталог deepseek-code.com | 316 в 8 категориях |
| npm-пакетов с тегом `dsh-plugin` (замер авг. 2026) | 795, скачивали хоть раз — 56 |

Вывод: каталог огромный, живых плагинов — десятки. Звёзды на агрегаторах
недостоверны (приписывают звёзды не того репозитория), поэтому ориентир —
недельные загрузки npm и попадание в задачу.

## Топ по загрузкам npm (замер apimodels, авг. 2026)

`dshmarket` 11 862 · `dsh-pocket` 4 381 · `@liustack/modsearch` 4 097 ·
`dsh-builtin-browser` 1 808 · `dsh-win32` 1 535 · `dsh-better-edit` 1 404 ·
`dsh-find-plugin` 1 198 · `dsh-deepread` 1 130 · `dsh-testkit` 1 027 ·
`dsh-plugin-vetting` 819 · `dsh-remote` 691 · `dsh-plugin-marketplace` 507.

## Витрина

Официальный бандл `@deepseek-ai/dsh-experimental-plugin-market-bundle` включает
вкладку **Discover** на странице Plugins и инструмент `plugin_market`. Индекс
сообщества (проверен 2026-12-03: 200, format 1, ~1,3 МБ):

```
https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
```

Формат индекса и требования — файл `plugin-market.md` в установленном
пакете `@deepseek-ai/dsh` (или в репозитории DSH, тот же путь). Этот индекс
рекомендует автор awesome-списка; `dshmarket` — самая скачиваемая альтернатива
витрины.

## Кандидаты для нас

| Плагин | Зачем именно нам |
|---|---|
| `dsh-plugin-vetting` | плагины исполняются в процессе DSH с полными правами, без песочницы; проверка перед установкой — гигиена |
| `dsh-deeplink` | `?session=<id>` — закрывает записанную дырку «постоянной ссылки на сессию нет» (docs/telegram-bridge.md) |
| `dsh-workspace-archive` | пакетный архив чатов области из меню, скрытие полностью заархивированной области — тот сценарий, который обсуждали 2026-12-03 |
| `dsh-better-edit` | правки с хеш-якорем строки — меньше риск «не туда» в общем репозитории |
| `dsh-command-context`, `dsh-cost-governor` | расход контекста и денег по ходу сессии |

Официальные опциональные бандлы (не третий код, включаются из профиля):
`@deepseek-ai/dsh-experimental-session-search` — `tool-session-query` (поиск
по истории сессий); `@deepseek-ai/dsh-experimental-terminal-bundle` —
`terminal-panel` и `tool-terminal`; `@deepseek-ai/dsh-experimental-tool-worktree` —
worktree на сессию. Включены 2026-12-03 (см. «Установлено»). LSP
(`lsp`/`lsp-stdio`/`tool-lsp`) бандла не имеет — только строкой в патче профиля.

## Чего не ставить

- `dsh-pocket`, `dsh-remote`, `dsh-full-remote` — дубли: у нас Telegram-мост и
  вход через NPM с `--public-url`/`--trusted-host`.
- `dsh-win32`, десктоп-оболочки, TUI — сервер headless.
- Плагины «зрения» (`deepseekeyes`, `dsh-tool-vision`, `dsh-vision-router`) —
  модель уже видит изображения штатно (`read_image`).
- Прокси «бесплатных frontier-моделей» — ToS и безопасность.
- Пет-персонажи, темы, таймеры, табло — шум.
- Всё с пометкой «HTTP routes have no DSH access check» — открытая дверь в
  сервер из любой вкладки.
- Автообновлялки и restart-плагины — риск уронить сессию и мост.

## Политика установки (решение владельца, 2026-12-03)

**Без строгого отбора и проверки безопасности плагины не ставим. Безопасность
приоритетнее функциональности.**

1. Скачиваем артефакт (npm tarball; git-репозиторий только если npm-версии нет —
   и тогда вердикт по умолчанию «нет»), читаем `package.json`: install-скрипты,
   зависимости, `dsh.bundle`, движок.
2. Читаем исходники: сеть (`fetch`, `http(s)`, WebSocket), процессы
   (`child_process`, `spawn`), динамический код (`eval`, `new Function`, `vm`),
   чтение секретов/домашних каталогов, обфускация, запись вне workspace.
3. Пакеты без npm-версии, анонимные репозитории и перепубликации чужих плагинов
   без внятной истории — не ставим.
4. Ставим по одному через `plugin_manager` (штатный установщик), фиксируем версию;
   после установки проверяем веб, бота и `/health`; откат — снять пакет
   из профиля и перезагрузить DSH.
5. Каждый установленный плагин — строка в таблице ниже.

## Стандарт оформления своего плагина

Наши плагины живут в `infra/<имя>` и читаются целиком: аудит исходников не нужен,
но правила те же. Пакет считается оформленным, когда есть всё перечисленное.

| Файл / свойство | Зачем |
|---|---|
| `README.md` | что делает, куда ставится, настройки, проверка, откат — без чтения кода |
| `DETAIL.md` в пакете плагина | механика: схема, события, почему так, а не иначе |
| `CHANGELOG.md` | Keep a Changelog + semver; версия в `package.json` совпадает с последним разделом |
| `LICENSE` | MIT, как у `projects/tgbridge` |
| `package.json` | `name`, `version`, `license`, `type: module`, `exports`, `files`, `scripts.test`, `dsh.bundle.patch` |
| `cordis.patch.yml` | строка профиля с настройками по умолчанию |
| `locale/*.json`, `icon.svg` | чтобы плагин выглядел в Плагинах как остальные |
| `test/*.test.mjs` | `node --test`; слоты — тест на `priority`/`id`, host — на события |

Проверка одного плагина: `cd infra/<имя> && npm test`. Проверка обоих:
`for d in infra/dsh-control infra/approvals-plugin; do (cd $d && npm test); done`.
CI для плагинов — `.github/workflows/plugins-ci.yml`.

## Аудит 2026-12-03

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@deepseek-ai/dsh-experimental-plugin-market-bundle` | 0.2.2-rc.5 | ✅ официальный | тот же релиз, что установка; профиль зафиксирован на 0.2.2-rc.5 (npm по умолчанию тянул старую 0.2.1-alpha.4) |
| `dsh-plugin-vetting` | 0.5.6 | ✅ | нет `fetch`/`child_process`/`eval`; читает установленные пакеты в `$DSH_HOME`, пишет только свой `baseline.json`; без зависимостей |
| `dsh-deeplink` | 0.7.0 | ✅ | host-половина — только секция промпта; клиент 250 строк: нет сети/`eval`, только `history.replaceState` и разбор `?session=`; артефакт — перепубликация `qyw233/dsh-deeplink` (сверили оба) |
| `dsh-command-context` | 0.4.6 | ✅ | только чтение (`ctx.tokenMeter`, `session.requestContext`), нет сети; запись в `~/.dsh/tmp` — под env-флагом, по умолчанию выключена; заявлена проверка на 0.2.1-rc.5 |
| `dsh-better-edit` | 1.4.0 | ⚠️ отложен | нет сети/`eval`; зависимости `zod`/`diff`/`file-type`/`iconv-lite`/`xxhash-wasm`; 147 файлов, ~1 МБ; подменяет `read`/`edit` и умеет sandbox-эскалацию. Ставим отдельным шагом после проверки первых трёх |
| `dsh-workspace-archive` | 0.2.1 | ❌ | нет npm-версии, репозиторий анонимный, один коммит, 0 звёзд, пакет `private` — не ставим |
| `dsh-cost-governor` | — | ❌ | 404 и на npm, и на GitHub — плагина не существует (запись каталога устарела) |

## Аудит 2026-12-07 (кандидаты «Perplexity MCP 2»)

Метод: `node scripts/plugin-audit.mjs <пакет>`, затем распаковка tarball в `/tmp` и
ручное чтение `package.json` / `cordis.patch.yml` / `lib`. Ничего не устанавливалось.
Все четыре — из npm, с историей релизов и публичным репозиторием; свежие версии:
25.09.2026, 05.12.2026, 26.11.2026, 28.11.2026 соответственно.

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `dsh-find-plugin` | 0.4.0 | ✅ LOW — кандидат | Один инструмент `find_dsh_plugin`, маршрутов нет. Сеть только по назначению: `awesome-dsh-plugin.com/plugins.json` (курируемый список, ~3400 записей) и поиск GitHub по теме `dsh-plugin`. Токен GitHub — `GITHUB_TOKEN` из credential-хранилища DSH (`ctx.get('credentials')`), не из `.env` и не из файлов; без токена — анонимный поиск. Кэш — `$DSH_HOME/cache/dsh-find-plugin/registry.json`. Нет `child_process`, `eval`/`new Function`, WebSocket, записи вне `$DSH_HOME`; зависимостей нет. Рекомендация: ставить без GitHub-токена, если не нужен лимит 30 запросов/мин |
| `dsh-context` | 0.91.0 | ⚠️ REVIEW — пауза до решения | Читает проекции **всех** сессий (история контекста, файлы, команды) и отдаёт их в веб: 9 POST-маршрутов `/api/dsh-context/*` через `connection` (в DSH маршруты `connection` — только для владельца; проверка транспорта на Host/Origin и аутентификацию браузера). Клиентская половина — 1,06 МБ минифицированного бандла, клиентские `fetch` — только same-origin `/api/dsh-context/*`. Сеть: `models.dev/api.json` (цены моделей), `raw.githubusercontent.com` + зеркало `gh-proxy.org` (список рекомендаций автора), `registry.npmjs.org` (проверка своей версии), `cdn.simpleicons.org` (иконки). Данные сессий наружу не уходят, но это пять сторонних хостов (плюс `cdn.simpleicons.org` за иконками из браузера) и удалённый контент в интерфейсе; в системный промпт вставляются секции из конфига (по умолчанию пустые). `child_process`/`eval`/WebSocket нет. Решение — за владельцем: плагин удобный, но получает полный обзор истории |
| `dsh-fast` | 0.2.33 | ✅ LOW — кандидат | Чистый: ни `fetch`, ни `child_process`, ни `eval`, ни WebSocket, ни записи файлов. Один инструмент `fast_report` и команда `/fast`; читает проекции сессии (`sessionQuery`, `sessions`), сэмплы складывает в `storage-domain` (своя таблица истории, до 20 сэмплов на сессию). `privacy.includeCwd` по умолчанию `false`. Маршрутов нет. Заявленные возможности: расход контекста, кэш LLM, компакции, спаллы |
| `dsh-codex-port` | 0.4.25 | ⚠️ REVIEW — не ставить без «да» | Четыре инструмента: `codex_list`/`codex_port`/`codex_status`/`codex_health`. Читает `~/.codex` (или `CODEX_HOME`) **вне workspace**, пишет скиллы в `$DSH_HOME/skills` (тоже вне workspace), у инструмента `codex_port` есть параметр `targetDir` — по сути запись туда, куда укажет модель. Зависимость `@stardustlc/dsh-updates` 0.2.11 — встроенный апдейтер: раз в 6 ч проверяет npm/GitHub для списка пакетов автора, может устанавливать обновления через штатный `pluginManager` (автоустановка по умолчанию **выключена**, маршрут `/api/stardustlc/plugin-updates` — owner-only, `child_process` нет). `writeFileSync` — только порт скиллов. Плюс — реальная польза (перенос Codex-скиллов), минус — доступ к домашним каталогам и фоновые проверки обновлений сторонней серии пакетов. **Владелец 2026-12-08: слишком много свободы — не ставим; идея своего плагина — [backlog](backlog.md) (P3, перенос скиллов без targetDir и апдейтера).** |

Итог: в установку без отдельного «да» не идёт ничего. `dsh-fast` и
`dsh-find-plugin` — кандидаты первой очереди (после «да» и по одному пакету);
`dsh-context` — решение владельца по приватности (полный обзор истории сессий);
`dsh-codex-port` — только вместе с решением по апдейтеру и доступу к `~/.codex`.

## Установлено и ждёт перезагрузки DSH

Профиль `web` (`/root/.dsh/profiles/web`), плюс `pnpm` 11.29.0 через `corepack` —
без него штатный установщик не работает (в контейнере его не было).

В `bundles` добавлены: `dsh-plugin-vetting`, `dsh-deeplink`,
`dsh-command-context`, `@deepseek-ai/dsh-experimental-plugin-market-bundle`,
`@deepseek-ai/dsh-experimental-session-search` (инструменты поиска по истории
сессий), `@deepseek-ai/dsh-experimental-terminal-bundle` (терминалы в сайдбаре
и `tool-terminal`), `@deepseek-ai/dsh-experimental-tool-worktree` (worktree
на сессию).

После перезагрузки проверить: страница Plugins открывается и есть вкладка
**Discover**; в Discover добавить индекс `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`;
`/context` в вебе отдаёт отчёт; ссылка `?session=<id>` открывает чат; Telegram-бот
отвечает; `agent_health`. Если что-то из этого сломано — откат:

```sh
# на хосте stratum, в контейнере dsh
dsh plugin --profile web remove dsh-deeplink      # и/или другие пакеты
# затем перезапустить контейнер dsh
```

Официальные бандлы отключаются так же: `plugin_manager` → `set_bundle` с
`enabled: false` (или убрать имя из `dsh.profile.bundles`).

## Что дальше

- `dsh-better-edit` — после того как три плагина отработают перезагрузку.
- LSP (`lsp`/`lsp-stdio`/`tool-lsp`) не входит ни в один бандл: нужна строка
  в патче профиля — отдельным шагом, с перезагрузкой.


## Источники 2026-12-04

Проверены присланные ссылки:

| Источник | Что дал |
|---|---|
| [github.com/topics/dsh-plugin](https://github.com/topics/dsh-plugin) | живой список репозиториев с звёздами; по нему искали аналоги |
| [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) | курируемый каталог (3 550+ записей), он же индекс для Discover |
| [dsh-market](https://github.com/dsh-market/dsh-market) | витрина на 12 000+ плагинов: статический скан прав перед установкой, блокировка build-скриптов, hot-disable через `cordis.patch.yml`, страница восстановления, если DSH не стартует |
| [dshpluginstore.com](https://dshpluginstore.com/) | 79 отобранных вручную плагинов, обзоры, рейтинги |
| deepseek.club/plugins, dsh.deepseek404.com, dsh.so, zimaspace | страницы на JS, без браузера контент не отдают — в анализ не попали |

## Аналоги «архивной области» (найдены 2026-12-04)

| Репозиторий | ★ | Что делает |
|---|---|---|
| `MichengAI/dsh-archive-manager` | 423 | просмотр, восстановление и управление архивными сессиями |
| `hkkz9522/dsh-session-manager` | 150 | менеджер сессий и рабочих областей: архив и видимость областей |
| `Anlerway/dsh-session-navigator` | 48 | проводник по сессиям: категории, метки, заметки, перенос, удаление, архив |
| `Ultroncn/dsh-archived-chats` | 32 | поиск по архивным и неархивным чатам в разных областях |
| `mienfong/dsh-session-mgr` | 12 | перенос, архив, восстановление, бэкап/экспорт |
| `Stijnus/dsh-move-to-workspace` | 5 | «перенос» чата в другую область **копированием истории** — подтверждает: в DSH это копия, оригинал остаётся |

Ничего из этого не установлено: все кандидаты проходят аудит по правилу выше.
Приоритет на проверку — `dsh-archive-manager` и `dsh-session-manager`.

## Что полезно боту

- Свой мост (`projects/tgbridge`) уже даёт то, что предлагают `dsh-im` (3 985★),
  `dsh-bridge` (272★), `dsh-channels`, `dsh-telegram-channel`: темы, зеркало,
  подтверждения, очередь. Менять его на чужой плагин — потеря контроля.
- `THEWOLFWALKER/dsh-notifier` (64★, 28 исходящих каналов) — идея полезна, но у нас
  уже есть уведомления через бота; можно взять как источник идей, не как пакет.
- Реальная польза боту — не «канал», а инструменты: `tool-session-query` (поиск
  по истории), `dsh-deeplink` (ссылка на чат), `/context` (сколько осталось),
  архив-менеджер (когда пройдёт аудит).

## Подозрительное

`mmparko/dsh-purge` (6 535★) — «полный миррор репозитория, который собираются
удалить»: непрозрачная история и высокая привилегированность. Не ставим.

## Что нового для бота (передать в сессию бота, 2026-12-04)

После перезагрузки у агента появляются: `session_search` / `session_event_read` /
`session_trace` (поиск по истории сессий), `terminal_*` (живые терминалы в сайдбаре),
`tool-worktree`, команда `/context`, помимо уже установленного `dsh-deeplink`.

Что из этого стоит дать боту:

1. **Ссылка на сессию.** Бот уже отдаёт id в `/sessions`; добавить кнопку
   «Открыть в вебе» → `https://agents.offlinenet.io/?session=<id>` (нужен
   `dsh-deeplink`, установлен). Закрывает давнюю дырку из docs/telegram-bridge.md.
2. **`/context` в боте.** Команда агента уже есть; боту достаточно пробросить
   `/context` как есть или показывать процент в `/usage`.
3. **Поиск по истории.** Новый инструмент агента позволяет отвечать в теме
   «где мы это обсуждали» без чтения файлов; отдельной команды боту не нужно,
   достаточно не мешать агенту.
4. **Терминалы.** Не для бота: тема и так стримит шаги. Идея на будущее —
   ссылка «смотреть терминал» из темы, но это уже веб.
5. **`/vet`** (сделано в 1.7.1, исправлено 05.12): бот ставит агенту задачу
   прогнать статический аудит `node scripts/plugin-audit.mjs <пакет>` и присылает
   вердикт (`SAFE/LOW/REVIEW/HIGH`, `[REVIEW]`). Инструмент `plugin_vet` из
   `dsh-plugin-vetting` в контуре не работает (плагин отключён — см. ниже),
   поэтому задача ссылается на скрипт, а не на инструмент; тест проверяет, что
   путь из задачи существует в репозитории.

## Проверка после перезагрузки 2026-12-04

- `dsh web` жив, отдаёт 401 без токена — вход работает, токен ротирован.
- Бот: `{"ok":true,"transport":"api","uptimeSec":88673,"reconnects":58,"stale":11}` —
  мост поднялся сам, API доступен. `stale: 11` — привязки тем к архивным сессиям,
  это ожидаемо; разбирать через `/bindings`.
- Установленные бандлы `session-search`, `terminal`, `worktree`, `deeplink`
  подхватились: у агента появились `session_search`/`session_event_read`/
  `session_trace`, `terminal_*`, `create_worktree`, ссылки `?session=`.
- `dsh-plugin-vetting`: плагин загрузился, но его инструмент `plugin_vet` падает
  на строгой схеме rc.5 — в ответе есть поле `noteZh`, которого нет в
  объявленной схеме (`additionalProperties: false`). **Отключён** до исправления
  автором; проверка плагинов остаётся ручной по чек-листу из AGENTS.md.
- `dsh-better-edit` 1.4.0: установлен, применился без перезагрузки (`applied`),
  ошибок в логе нет. Полная проверка — в новой сессии (плагин подменяет
  `read`/`edit` и хукается на `agent/created`).
- `dsh-session-manager` 0.7.13: **не установлен**. Две причины: клиентская часть
  объявляет зависимость `@deepseek-ai/dsh-client-ui-slots`, которой в rc.5 нет;
  и «перенос в область» там реализован перезаписью `cwd` — тот самый хак,
  от которого мы отказались. Идеи (метки, приоритеты, батч-архив) берём,
  пакет — нет.
- LSP (`tool-lsp`) остаётся невключённым: бандла нет, нужна строка в патче профиля.

## Аналоги vetting (поиск 2026-12-04)

`dsh-plugin-vetting` удалён (несовместим со схемой rc.5). Кандидаты на замену:

| Плагин | ★ | Чем интересен |
|---|---|---|
| `shaoshi20/dshscan` | 12 | статический и семантический проход по исходникам плагина |
| `Eligahyu/dsh-sentinel-scanner` | 7 | только чтение: код-выполнение, креды, утечки, обфускация, install-скрипты |
| `nisconder/npm-safe-forDSH` | 5 | проверка npm-пакета **до установки**, 22 правила supply-chain |
| `ateen18/dsh-plugin-security-review` | 4 | гейт перед установкой, статическая проверка |
| `swell05/dsh-whale-tank` | 4 | изолированный `DSH_HOME` — песочница для обкатки плагина до прода (идея сильнее любого сканера) |

План: аудит `npm-safe-forDSH` и `dsh-sentinel-scanner`; при удачном выборе — установка
и проверка на настоящем пакете. Пока правило простое: ни один плагин не ставится
без чтения исходников (наш чек-лист в AGENTS.md).

## Свой статический аудит: `scripts/plugin-audit.mjs`

Внешние сканеры (`dshscan`, `dsh-sentinel-scanner`, `npm-safe-forDSH`,
`dsh-whale-tank`) в npm не опубликованы — по нашему правилу их не ставим,
идеи забрали в свой скрипт:

```sh
node scripts/plugin-audit.mjs dsh-deeplink           # npm-пакет
node scripts/plugin-audit.mjs https://github.com/...  # git-репозиторий
node scripts/plugin-audit.mjs --dir /tmp/audit/sm     # локальный каталог
```

Что делает: скачивает tarball в `/tmp`, читает `package.json` (install-скрипты,
зависимости, `dsh.bundle`) и исходники; ищет запуск процессов, динамический код,
сеть, чтение секретов и домашних путей, запись файлов, base64; считает вердикт
`LOW / REVIEW / HIGH` и печатает примеры `файл:строка`. Ничего не устанавливает
и не исполняет.

Границы: только статика. Динамику (что пакет делает в рантайме) и «доверенность»
репозитория скрипт не видит — поэтому после него всё равно читаются ключевые
файлы руками, а после установки проверяются веб и бот.

Пример (2026-12-04): `dsh-deeplink` — LOW; `dsh-better-edit` — REVIEW (file
writes, homedir; `prepare` только для git, из npm не запускается);
`dsh-session-manager` — REVIEW (сеть к npm-реестру, запись аннотаций).

## Свои компоненты

- **`@stratum/approval-telegram`** — первый свой плагин (подтверждения DSH в Telegram);
  код в `infra/approvals-plugin`, строка `approval-telegram` в профиле. Не путать
  с одноимённым «у нас первый плагин» — он был первым ещё до этой сессии.
- **`scripts/plugin-audit.mjs`** — свой статический аудитор плагинов. Это **скрипт**,
  не плагин: он ничего не монтирует в DSH, а читает пакет до установки.
- Следующий свой плагин (если понадобится панель шагов или архив) делаем по образцу
  `approval-telegram`: отдельный пакет, строка в профиле, тест и запись в реестре.

## `/context` — команда, а не инструмент

`/context` — человеческая слэш-команда из `dsh-command-context`: показывает, сколько
окна занято и из чего состоит промпт. «Якоря» — это `dsh-better-edit` (правки
по хешам строк), другой плагин. Не путать.

## LSP — отложен

`@deepseek-ai/dsh-tool-lsp`, `dsh-lsp`, `dsh-lsp-stdio` опубликованы на npm только
как `0.0.1-rc.1`/`0.0.1-rc.5` (август) — версий под наш `0.2.2-rc.5` нет, а без
language server (`typescript-language-server`, в контейнере отсутствует) инструмент
бесполезен. В контур не ставим до появления релиза под rc.5.

## Что реально стоит в профиле (сверено 2026-12-05)

| Пакет | Строка профиля | Статус |
|---|---|---|
| `@stratum/control` | `@stratum/control` → `link:/workspace/infra/dsh-control` | **установлен и активен**, live-профиль 0.8.1 (17.12: исправлен порядок хуков разбора — карточка снова показывает разбор с первого рендера; 16.12: PR #917 влит, DSH перезагружен, `plugin-ready` 0.8.0); окно одобрения с общим словарём команд (`infra/command-dictionary`), построчным разбором, тремя вопросами, откатом и советом; тесты — `infra/dsh-control/test/` |
| `@stratum/approval-explain` | — | **не установлен**: первый вариант разбора подтверждений; его функции вошли в `@stratum/control` (0.8.0). В профиль не возвращаем, чтобы не было двух регистраций одного слота |
| `@stratum/approval-telegram` | `@stratum/approval-telegram` → `link:/workspace/infra/approvals-plugin` | установлен 0.3.0 (07.12): гонка «веб или Telegram» (`docs/approvals.md`) |
| `@stratum/pwa-brand` | `@stratum/pwa-brand` → `link:/workspace/infra/dsh-pwa` | **0.4.1 (21.12)**: клиентский бренд сайдбара убран, возвращены DeepSeek-лого/надпись; PWA-ассеты остаются. установлен 0.1.0 (06.12), 0.2.0 с 07.12 (favicon вкладки); 0.3.0 (splash iPhone + monochrome Android) с 08.12; **0.4.0 установлен 17.12** (live-цель `/workspace/infra/dsh-pwa`, бэкап `profile-backups/20261217-pwa-brand-040`): `client.js` — Spiral UI в сайдбаре (`sidebar.brand.*`, priority -10); бандл в boot-графе проверен; видно после перезагрузки страницы (`docs/history/2026-12-17-spiral-ui-live.md`) |
| `@stratum/push` | `@stratum/push` → `link:/workspace/infra/dsh-push` | установлен 06.12, `application: applied`; `/sw.js` и `/push/*` живые, `docs/push.md` |
| `@stratum/question-telegram` | `@stratum/question-telegram` → `link:/workspace/infra/questions-plugin` | установлен 0.1.0 (07.12): ответчик `user-questions/request`, вопрос в тему и в браузер одновременно (`docs/questions.md`); сеть только на `tgbridge:8098/question` |
| `@stratum/tags` | `@stratum/tags` → `link:/workspace/infra/dsh-tags` | установлен 0.1.0 (08.12), после мержа PR #270 переустановлен из `main`-дерева: слот `conversation.session.header.actions`, `id: stratum-tags`, `order: 30` (`docs/tags.md` §8); **0.1.1 (A–D) в main (PR #772), live 0.1.0** |
| `@stratum/registry` | `@stratum/registry` → `link:/workspace/infra/dsh-registry` | **установлен 0.1.0 (14.12), `application: applied`**: окно «Реестр тем» в вебе/PWA, слот `conversation.session.header.actions`, `id: stratum-registry`, `order: 50` (40 занят сторожем связи); хост-половина — точный маршрут `/api/stratum-registry/state` (прокси к `GET /registry.json` моста 1.32.0, без токена); тесты — `infra/dsh-registry/test/` (7), шаг в `plugins-ci` |
| `@stratum/spiral-home` | `@stratum/spiral-home` → `link:/workspace/infra/spiral-home` | **0.13.0 (22.12, live, verify ok ts 13:14:09Z pub 401; PR #1191): Stratum API v1 этап 1 (манифест, OpenAPI-агрегатор, read-only фасад); 0.12.2 (22.12, live, verify ok ts 05:55:15Z pub 401; PR #1181): кнопка языка RU/EN в шапке, синхронизация locale DSH; 0.12.1 (22.12, live, рестарт verify ok ts 00:59:20Z pub 401; PR #1179 squash 77be1c26): сайдбар — Spiral UI и «Диспетчерская» одним блоком в рамке, подпись «Очередь и сессии»; 0.12.0 (22.12, live, рестарт verify ok ts 00:06:26Z pub 401; PR #1175 squash 924d15db): кнопка «Диспетчерская» убрана из шапки (панель @stratum/spiral-dispatcher), планетный знак/«Математика внутри», убраны пиктограммы/сервисные кнопки/быстрое меню, вкладки map/noai, каталог скиллов из «Твиков» (22 вкладки), `/i18n?lang=en` → nav 22/Memory/Mathematics Inside, `/state` 0.12.0; 0.11.3 (E6.4, live 21.12, рестарт verify ok ts 18:06:53Z pub 401; PR #1171 squash 8801f74a + фикс #1172 squash 99cf92b8): `loadLocale` читает locale относительно модуля, live `/i18n?lang=en` → lang en/exact true/labels 13/nav 24/hints 8/memory Memory/refresh Refresh/subtitle Project home, `?lang=xx` → ru/Память; **0.11.2 (E6.4, live 21.12 ts 17:51:03Z pub 401; первый live, выявил баг пути locale): языковой пакет locale/{ru,en}.json (24 раздела, сервисные кнопки/меню/подписи), i18n.mjs, API `/i18n?lang=`, переключатель «Русский/English» в «Твиках», ru-фолбэк; ядро/математика не зависят от языка; 0.11.1 в live (21.12, рестарт verify ok, PR #1168 squash 868a5c93): верхние сервисные кнопки «Память/Финансы/Проверки» и левое быстрое меню «Обзор/Задачи/Портал/Журнал/Твики» (ARIA/focus-visible, без новых запросов); 0.11.0 в live (21.12, рестарт verify ok, PR #1163 squash 93e43c67): «Финансы» — бюджет/ROI/аномалии/экспорт CSV/JSON (МСК), `/finance/export`, pricing status; таймер finance-prices (автоцены); 0.10.9 в live (21.12, рестарт verify ok, PR #1161 squash 5bc54261): в «Твиках» секции «Модели по задачам», «Кэш-здоровье», «Каталог скиллов»; API `/models-health`; 0.10.8 в live (21.12, рестарт verify ok, PR #1159 squash 603c31bd): в «Регламенте» блок «Лог-сторож» (последняя проверка, история алертов watch-history.jsonl без сырых строк/секретов); 0.10.7 в live (21.12, рестарт verify ok, PR #1157 squash a1ce88f4): вкладки «Задачи» — «Регламент → скрипты» (таймеры, активные DSH-расписания, кандидаты с юнитом/оценкой/риском и кнопкой draft-PR без дублей), «Экономия» — «Сэкономлено регламентом (оценка)» (прогоны/логи/токены-$, token-report --scheduled до/после, источник/период); маршруты /reglament и /reglament/propose; 0.10.6 в live (21.12, рестарт verify ok, PR #1153 squash c8b5b60a): вкладка «Переход» показывает бюджет из `/api/stratum-session-handoff/state` (контекст/токены/порог 65%/кэш/вердикт) с честной пометкой источника — журнал сессии, DSH не отдаёт `/context/token-meter`; кнопка «Сделать переход» вызывает `make` с `target: 'docs'` и получает карточку `docs/sessions/YYYY-MM-DD-<тема>.md` + короткий промт «Прочитай файл … и продолжай»; **0.10.5 в live (21.12, рестарт verify ok, PR #1149 squash 31929fb2): в «Твики» блок «MCP-серверы шлюза» — тумблеры только управляемых серверов через `/api/stratum-spiral-home/mcp-servers` и `/mcp/toggle` (схема шлюза не меняется, prefix-кэш не сбрасывается, настройка до рестарта шлюза), пресет «Почта-Календарь» (`mail`); 0.10.4 в live (21.12, рестарт verify ok): в «Твики» добавлен персональный GenUI-тир сессии (список сессий из session/list, подтверждение, предупреждение о сбросе prefix-кэша, запись/аудит var/spiral/genui-sessions.*, запросы в @stratum/genui-session); 0.10.3 в live (21.12, рестарт verify ok): авто-хук красного окна (`agent/pre-step`) перенесён из `@stratum/no-ai-window` в Spiral UI — локальное ядро `noai.mjs`, дедуп по `source.kind` держит одну вставку при обоих хуках, галка `stepNoAiSummary` уважается; скрипт удаления четырёх обёрток `scripts/dsh-remove-spiral-wrappers.mjs` (бэкап/проверка/откат), 90 тестов; 21.12 обёртки сняты из live-профиля (PR #1145, squash 9e3e27b3; бэкап inbox/backups/20261221-e622-wrappers-wrappers, --status 0/0/0, verify ok); 0.10.2 в live (21.12; 0.10.0 — E6.22): консольные проверки четырёх обёрток сведены в Spiral UI — маршруты `/api/stratum-spiral-home/gate/{state,run}`, `/diet/state`, `/guards/facts`, `/noai/{state,check}` (модуль `checks.mjs` на ядрах `dsh-one-gate`/`dsh-agent-diet`/`dsh-no-ai-window`), вкладка «Проверки» — «Гейт» + «Красное окно» + «Диета AGENTS» + «Факты стражей»; обёртки сняты из live-профиля 21.12 (в 0.10.3 авто-хук уже перенесён; удаление — `scripts/dsh-remove-spiral-wrappers.mjs`); 0.9.6 (21.12) — вкладки «Правила», «Скилы», «Задачи», в меню только Spiral UI; 81 тест; 0.9.5 — глобальный GenUI-тир в «Твиках»; 0.9.4 — вкладка «Аудит» (read-only снимок `var/context-audit.json`, `scripts/context-audit.mjs`); 0.9.3 — вкладка в URL (?tab=) и кнопка «Повторить» в «Экономии»/«Обновлениях»; 69 тестов; 0.9.2 — live-вкладки (selfdev/scheme/updates/scripts/economy/checks/history/handoff и др.) + «Диспетчерская»/«Редакция» + вкладка «Без ИИ»; 67 тестов**: Spiral UI, маршрут `GET /api/stratum-spiral-home/state` читает план, заявки, заметки, события, плагины, пресеты, финансы и снимок памяти; вкладка «Память» — «Требует внимания» с командами, здоровье одним кольцом, 7 проверок с целями и четыре вкладки типов памяти: «Смысловой индекс», «Карта знаний», «История сессий», «Лёгкая память»; здоровье индексных таблиц (JSON/замок/partial, SQLite `quick_check`/страницы/сироты/дубли/VACUUM, файлы карты/recall), телеметрия сборки, файлы к пересборке, спарклайны истории из `var/state/memory-health.json` (`scripts/memory-health.mjs --record`); `memory.mjs` read-only, кэш 30 с; вкладка «Без ИИ» — правило R-27, инструмент `session-ai-review` и последний итог сессии (read-only); дом проекта в вебе, кнопка `Spiral UI` в `sidebar.panellist` (`order: -10`), `main` key `spiral`; также read-only маршруты `/api/stratum-spiral-home/dispatcher` (квоты, реестр работ с `order` 1..N и `session`, списки `prs`/`claims`/`questions`, кэш 60 с) и `/editorial` (очередь статей `journal/topics-backlog.md`; статья о диспетчере — тема №97); клиент: активные фильтры «Все/PR/Заявки/Вопросы», «Открыть сессию»/двойной клик → `uiWorkspace.openSession` по явному id, без id — ручной выбор из `session/list`; live-дерево объединено с origin/main 0.9.2 (вкладки сохранены, `noAiSnapshot` возвращён), выкладка — `scripts/dsh-spiral-home-deploy.sh --apply` с бэкапом/откатом; журнал `docs/history/2026-12-18-spiral-dispatcher-live.md` и `docs/history/2026-12-18-spiral-live-tabs-main.md`; тесты — `infra/spiral-home/test/`, шаг в `plugins-ci` |
| `@stratum/spiral-dispatcher` | `@stratum/spiral-dispatcher` → `link:/workspace/infra/dsh-spiral-dispatcher` (0.2.6 live 24.12, verify ok ts 18:45:31Z; PR #1258 merge 4662739e: каталог по страницам limit 500, «Показать ещё» догружает следующую, content-visibility — ленивая отрисовка, не виртуализация; установка 20261224-dispatcher-026, бэкап 0.2.5; 0.2.5 live 24.12, verify ok ts 10:01:58Z; PR #1250 squash 2278ca53: серверные `query/domain/workspace/favoritesOnly/offset/limit` 1…500, `total/offset/limit`, клиент страницами по 500, UI `query/domain/favoritesOnly`, `content-visibility:auto` поверх порций 120 + SSE; 0.2.1 live 22.12, verify ok ts 13:28:41Z pub 401; PR #1193: lease мутаций и проверка активности rename; 0.2.0 live 22.12, verify ok ts 13:14:09Z pub 401; PR #1191: манифест/OpenAPI-срез очереди для Stratum API v1; 0.1.3 live 22.12, verify ok ts 07:10:36Z: P2-защита удаления/батчей/каталога/свежести, тесты 119/119; 0.1.2 live 22.12, verify ok ts 06:56:23Z: серверная локализация host /sessions, ошибок и health, тесты паритета ru/en; 0.1.1 live 22.12: полная русская локализация панели и fallback; live с 22.12, рестарт verify ok ts 00:06:26Z pub 401; PR #1175/#1176/#1177 squash 924d15db/238c3fc1/e9460ebd; `dsh-manage-session` удалён из профиля web) | **0.1.0**: форк `dsh-manage-session` 2.1.4 (MIT, LICENSE/NOTICE), панель `spiral-dispatcher` — вкладка «Очередь» (квоты/работы/PR/заявки/вопросы/страж, read-only `/api/stratum-spiral-home/dispatcher`, кнопки фильтров/обновления/открытия сессии) + весь скелет консоли сессий (активные/архив, поиск, избранное, архив/разархив, перенос/переименование, очистка, осмотр); live `POST /spiral-dispatcher/api/session-catalog` → 200 ok true, items 1203, favorites-list/health-status → 200, старый `/manage-session/api/session-catalog` → 405; автопилот не вызывается; тесты 6/6 |
| `@stratum/genui-session` | `@stratum/genui-session` → `link:/workspace/infra/dsh-genui-session` | **0.1.0 в live (21.12, рестарт verify ok, PR #1147 squash 8d2d879f; бэкап inbox/backups/20261221-genui-session-genui-session): персональный GenUI-тир сессии (Off/Mini/Standard/Plus/как глобально)** — хук `system-prompt/assemble` подменяет/убирает секцию `genui:cards` только для сессии с персональным тиром (рендерер `dsh-genui` не меняется); тексты тиров извлекаются из установленного `dsh-genui` (apply с фиктивным ctx), при недоступности — глобальный тир (Off всегда работает); субагенты наследуют тир родителя; хранилище `var/spiral/genui-sessions.json`, аудит `var/spiral/genui-sessions.jsonl`, маршруты `GET /api/stratum-genui-session/state`, `POST /api/stratum-genui-session/set` (`confirm: true`); установка — `scripts/dsh-genui-session-install.mjs --apply <stamp>` (бэкап/проверка/авто-откат), откат — `--rollback <stamp>`; тесты 5 + установщик 2; в Spiral UI 0.10.4 «Твики» — выбор сессии и тира с подтверждением и предупреждением о сбросе prefix-кэша |
| `@stratum/reconnect` | `@stratum/reconnect` → `link:/workspace/infra/dsh-reconnect` (симлинк в профиле, переставлен после мержа PR #343) | **0.1.1 выложено 10.12** (PR #360, squash f34a1e8): симлинк профиля → `/workspace/infra/dsh-reconnect`, граф отдаёт бандл `rev def2d3761392` (17 840 байт), в нём `healJournals` и `inject: [slots, connection, sessions]`. Установлен 0.1.0 09.12 по «да» владельца (`plugin_manager`, `application: applied`); 0.1.1 — починка мёртвого журнала. Сторож связи веба/PWA, чип «переподключаюсь/восстановлена». Хост-половина пустая, весь код в браузере: `connection.state`, `reconnect()` после сна вкладки/bfcache и на застрявшем повторе; 0.1.1 добавляет сервис `sessions` и по `openState: 'error'` зовёт `Session.resync()` по факту наличия (не больше двух попыток на поломку). Страницу не перезагружает. Слот `conversation.session.header.actions`, `id: stratum-reconnect`, `order: 40`. 0.1.2 (17.12): тихий режим по галке `autoContinue` (`@stratum/token-tweaks` 0.2.3) — один same-origin `GET /api/stratum-token-tweaks/state`; при выключенной галке снова показывает чип. Вердикт аудита: наш код, только `React.createElement`, `console` и один same-origin `GET /api/stratum-token-tweaks/state` (галка `autoContinue`); нет `eval`/`new Function`, `child_process`, чтения файлов и записи на диск; `session.resync()` внутри страницы по факту наличия. 0.1.2 установлен 17.12 (live-цель `/workspace/infra/dsh-reconnect`, бэкап `profile-backups/20261217-reconnect-012`). Тесты — `infra/dsh-reconnect/test/` (20); разбор и откат — `docs/reconnect.md` |
| `@stratum/dsh-plane-mcp` | `@stratum/dsh-plane-mcp` → `link:/workspace/infra/dsh-plane-mcp` | **бандл готов, не установлен**: ждёт PAT Plane в `/run/secrets/plane.env`. Config-only: своего кода нет, только запись `@deepseek-ai/dsh-mcp-client` (stdio, `uvx plane-mcp-server==0.3.7`). Аудит 09.12: версия закреплена, токен в конфиг не попадает (`sh` читает файл секрета); статический скан установленного пакета — телеметрии нет, запуск процессов и `eval` нет, внешние хосты в коде — только redirect-список OAuth-режима (`cursor`, `vscode`, `claude.ai`, `chatgpt.com`, `grok.com`), который мы не используем (stdio + API key). Тест — `infra/dsh-plane-mcp/test/bundle.test.mjs` |
| `@stratum/memory-local` | `@stratum/memory-local` → `link:/workspace/infra/dsh-memory-local` | **установлен 0.1.0 (16.12)**: `plugin_manager install_bundle link:/workspace/infra/dsh-memory-local` (`application: applied`), симлинк в профиле; host-плагин и один инструмент `memory_search` поверх `scripts/memory.mjs` (FTS5/BM25 по docs, карточкам, inbox и recall; локально, без сети и ИИ; секреты маскирует скрипт; фиксированный argv, чистое окружение, таймаут 20 с); в `plugins` всех 4 пресетов; ≈129 токенов схемы; пресеты влиты в живой профиль `scripts/dsh-profile-presets.mjs --apply` (бэкап `cordis.patch.yml.bak-presets-2026-12-16T19-48-41`), рестарт DSH — в тихое окно `dsh-restart-guard.mjs --apply`; откат — `plugin_manager remove_bundle @stratum/memory-local` + `--rollback --bak ...`; тесты — `infra/dsh-memory-local/test/` (6); `DETAIL.md` и `LICENSE` (MIT) добавлены 17.12; 17.12 21:01 UTC live `memory_search` через `tool_search` → `docs/offsite-backup.md` (allow пресетов 17/20/20/28) |
| `@stratum/vision-guard` | `@stratum/vision-guard` → `link:/root/.dsh/plugins-live/dsh-vision-guard` | **0.1.1 staged 17.12 (штамп 012), активация ждёт рестарта DSH в тихое окно**: host-барьер vision — после рестарта скрывает `read_image` из схемы, `tools.guard` запрещает вызов и запись агентом в `var/token-tweaks.json`/`*/vision-guard.json`, `agent/pre-step` заменяет новые image-блоки (до записи в журнал) на OCR-текст; история не переписывается; allow — конфиг/файл `/root/.dsh/vision-guard.json`/`POST /api/stratum-vision-guard/allow` (маркер), `GET /api/stratum-vision-guard/state`; галка `visionGuard` в `@stratum/token-tweaks` 0.2.5 (по умолчанию включена). Staging: `dsh-install-plugins.sh 20261217-vision-guard-010 dsh-token-tweaks dsh-vision-guard`, после правок ревью — дозаливка `20261217-vision-guard-011` (бэкапы `profile-backups/20261217-vision-guard-{010,011}`), профиль web — dependency + симлинк + `dsh.profile.bundles` (бэкап `profiles/web/package.json.bak-20261217-vision-guard`), `dsh --profile web --dump-config` видит `stratum-vision-guard`; живой state — после рестарта; откат — восстановить package.json, удалить симлинк и каталог `plugins-live/dsh-vision-guard`, `--rollback 20261217-vision-guard-010 dsh-token-tweaks`; тесты — `infra/dsh-vision-guard/test/` (5) и token-tweaks (8); история — `docs/history/2026-12-17-vision-guard-image.md`, защита 0.1.1 — `docs/history/2026-12-17-step-ai-review.md` |

- **`@stratum/vision-guard` 0.1.2 — в PR (ветка `fix-chat-image-ocr-1217`, НЕ установлено/не активно):** вложения владельца из чата (`role: 'user'`) не вырезаются — image-блок уходит модели; `read_image` и image-блоки не из `user` по-прежнему блокируются/заменяются текстом; строгий режим — `allowUserImages: false`; тесты 7/7. Причина: 0.1.x терял вложение с вопросом владельца («изображение не передано» без пути/OCR).

Проба E0.5: `@stratum/dsh-spike` 0.0.1 установлен 14.12 в живой профиль `web` и снят; откат снимком не проверялся. Это не продукт, строка инцидента — `docs/spiral/incidents/2026-12.jsonl` (S-2026-12-0101).

Проверка профиля: `node scripts/plugin-versions.mjs --live --check` (версии plugins-live) и `dsh --profile web --dump-config` (зависимости и бандлы; запускать скриптом/на хосте). Shell-чтение профиля защищено и ставит ход на approval — файлы профиля через `cat` не читать (21.12). Если в таблице выше и в профиле расхождение — правим таблицу, а не подгоняем профиль.

## Установлено 2026-12-04: разбор подтверждений

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/approval-explain` | 0.1.0 | ✅ наш код | клиентский слой: только `React.createElement` и стили, нет сети, `eval`, `child_process`, записи на диск; host-половина — пустой `apply`; патч вставляет одну строку |

Свой плагин, аудит по правилу выше не требовался: код написан в этом репозитории
(`infra/approval-explain`, ветка `feat/approval-explain`), читается целиком.

Установка: `plugin_manager install_bundle <путь>/infra/approval-explain` →
`application: applied`, строка `include:approval-explain` активна. До мержа ветки
в `main` профиль ссылается на путь в `.worktrees/approval-explain`; после мержа
переустановить из `/workspace/infra/approval-explain`.

Откат: `plugin_manager remove_bundle @stratum/approval-explain` — окно
подтверждения вернётся к штатному виду. Подробности — `docs/control-and-safety.md`.

## Установлено 2026-12-04: контроль и прозрачность (`@stratum/control`)

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/control` | 0.2.0 | ✅ наш код, REVIEW по слоту | клиентская половина: только `React.createElement` и стили, нет сети, `eval`, `child_process`; host-половина пишет только в `docs/audit/`; занимает single-слот `conversation.approval.detail` **с `priority: -1`** — иначе конфликт с встроенным `ui-chat` (приоритет `0`) роняет boot веба |

Профиль `web` ссылается на `link:/workspace/infra/dsh-control` (строка
`@stratum/control` в `bundles`), поэтому правка в `/workspace/infra/dsh-control/client.js`
применяется к живой странице без пересборки — HMR перечитывает файл.

Почему `-1`: слот `single`, а `SlotCore.register()` считает приоритет как
`options.priority ?? 0`. Два одинаковых приоритета — ошибка
`single slot "conversation.approval.detail" already has a registration at priority 0`,
и страница показывает «Failed to load plugins» (инцидент 05.12 — `docs/incidents.md`).

Проверка: `cd infra/dsh-control && npm test` — тест `test/slot-priority.test.mjs`
требует число `priority < 0`, падает на старом коде и проходит на новом.

Откат: `plugin_manager remove_bundle @stratum/control` — окно подтверждения
вернётся к штатному виду.

Где видно: `docs/control-and-safety.md`, `infra/dsh-control/docs/DETAIL.md`.

## Оформлено 2026-12-05: два своих пакета по стандарту

| Пакет | Версия | Что добавилось | Тесты |
|---|---|---|---|
| `@stratum/control` | 0.2.0 | `plugin-ready` в аудите, видимый отказ записи, README по стандарту, `CHANGELOG.md`, `LICENSE` (MIT), `license`/`author`/`files` в `package.json` | 7 |
| `@stratum/approval-telegram` | 0.2.0 | маршрут «сначала веб», `tracePath`, README, `DETAIL.md` в пакете, `CHANGELOG.md`, `LICENSE`, `scripts.test` | 3 |

Что именно проверено перед версией: оба пакета — наш код из `infra/`, читаются целиком;
сети, `eval`, `child_process` нет; `@stratum/control` пишет только в `docs/audit/`,
`@stratum/approval-telegram` — только журнал `/tmp/approval-plugin.log` и запрос
в собственный `tgbridge`.

Прогон: `for d in infra/dsh-control infra/approvals-plugin; do (cd $d && npm test); done`
— 10 тестов, 0 падений (2026-12-05). Версии подняты, потому что поведение изменилось;
в профиле пакеты подключены через `link:`, поэтому переустановка не нужна, но
host-половина вступает в силу только после перезапуска DSH.

## Установлено 2026-12-05: предаудит плагинов (`dsh-plugin-vetting`)

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `dsh-plugin-vetting` | 0.5.6 | ✅ аудит от 03.12, повторно не менялся | нет `fetch`/`child_process`/`eval`; читает установленные пакеты в `$DSH_HOME`, пишет только свой `baseline.json`; без зависимостей |

Установлено штатным установщиком (`install_bundle dsh-plugin-vetting@0.5.6`,
`application: applied`). Даёт инструмент `plugin_vet` — статический скан установленных
плагинов на сеть, доступ к секретам, обфускацию, `child_process`/`eval`, с вердиктами
SAFE/LOW/MEDIUM/HIGH. Официальные `@deepseek-ai/*` проверяются по хешу базовой линии.

Зачем: правило «без аудита не ставим» остаётся, но теперь предаудит есть чем сделать
быстро и повторяемо, а не только скриптом `scripts/plugin-audit.mjs`.

Откат: `plugin_manager remove_bundle dsh-plugin-vetting` и перезапуск DSH.

**Известный дефект (2026-12-05).** В этой версии DSH (`0.2.2-rc.5`) инструмент `plugin_vet`
падает на собственной схеме ответа: пакет возвращает поля `noteZh`, а объявленная схема
запрещает дополнительные свойства (`additionalProperties: false`). Вызов завершается
ошибкой `tool "plugin_vet" returned invalid output`, полезных данных нет. Обходной путь на
сегодня — `node scripts/plugin-audit.mjs`; проверить `plugin_vet` после обновления пакета
или DSH. Если до тех пор он не нужен — снять бандл (команда выше).

## Обновлено 2026-12-05: `@stratum/control` 0.4.0 — страж секретов

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/control` | 0.4.0 | ✅ наш код, без сети и процессов | host-половина подписана на `tools/post-execute` и заменяет `content` маской; новых зависимостей нет, `fetch`/`child_process`/`eval` нет; пишет только в `docs/audit/` |

Что добавилось: маска токенов (`y0__`, `sk-`, `gh[pousr]_`, `xox[baprs]-`,
блок `PRIVATE KEY`, `?token=`, `Authorization: OAuth/Bearer`) в содержимом
результата инструмента, строка «в выводе был секрет, значение скрыто» и событие
`secret-redacted` в файле аудита. Конструкция — `docs/control-and-safety.md` §24,
механика — `infra/dsh-control/docs/DETAIL.md` (раздел «Страж секретов»).

Версия поднята с 0.3.0 до 0.4.0: профиль ссылается на этот каталог через `link:`,
поэтому переустановка не нужна, но **host-половина вступает в силу только после
перезапуска DSH**. Клиентская половина не менялась.

Проверка: `cd infra/dsh-control && npm test` — 30 тестов, 0 падений, из них
10 в `test/secret-guard.test.mjs`; после перезапуска — `version` в `plugin-ready`
в `docs/audit/<месяц>.jsonl` должна стать `0.4.0`.

Откат: `plugin_manager remove_bundle @stratum/control` и перезагрузка страницы;
либо в `index.js` убрать обработчик `tools/post-execute` и перезапустить DSH.

## Обновлено 2026-12-05: `@stratum/control` 0.4.1 — git в списке необратимых

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/control` | 0.4.1 | ✅ наш код, без сети и процессов | добавлены три шаблона в узкий список (git reset --hard, push --force, clean -f*); новых зависимостей нет |

Зачем: 05.12 `git reset --hard origin/main` в общем `/workspace` стёр чужие
незапушенные коммиты. Теперь даже в полном доступе на эти три команды приходит
одна карточка подтверждения; отказ останавливает команду и попадает в аудит
как `irreversible-denied`. Безопасные `git pull --ff-only`, `git merge
--ff-only`, `git push` без `--force`, `git reset --soft` вопросов не вызывают.

Проверка: `cd infra/dsh-control && npm test` — 35 тестов, из них 5 в
`test/irreversible-git.test.mjs`; после перезапуска в `plugin-ready`
`"version":"0.4.1"`. Откат — как выше (снять бандл либо убрать строки из
`IRREVERSIBLE` и перезапустить DSH).

## Готово 2026-12-06: брендинг PWA (`@stratum/pwa-brand`)

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/pwa-brand` | 0.4.0 | ✅ наш код, без сети и процессов | серверная часть — только `node:fs`, `node:path`, `node:crypto`, без сети/процессов; клиентская `client.js` регистрирует `sidebar.brand.mark`/`name` с priority -10 (Spiral UI + «Математика внутри»), без сети и eval |
| `@stratum/pwa-brand` (0.3.0) | 0.3.0 | ✅ было | предыдущая версия: манифест, иконки, splash, имя «Стратум» |

Зачем: PWA на iPhone должна быть «Стратум» со своей иконкой. Штатный DSH отдаёт
`name: DeepSeek Harness`, `short_name: DSH` и логотип DSH; менять это правкой
`node_modules` нельзя (теряется при обновлении). Плагин регистрирует восемнадцать **точных**
маршрутов в `webServer` (они сильнее fallback-места с `dist/`), правит
`apple-mobile-web-app-title` и заменяет штатные `<link rel="icon">` светлой/тёмной
темы на наш знак на отрисовке `index.html` через `tapIndex`.
В 0.4.0 добавлена клиентская часть Spiral UI: слоты `sidebar.brand.mark`/`sidebar.brand.name`
перекрываются с приоритетом -10 (знак `/favicon.svg`, имя «Spiral UI», слоган «Математика внутри»).

0.3.0 установлен 08.12 (splash iPhone + monochrome Android); до него 0.2.0 с 07.12: `https://agents.offlinenet.io/manifest.webmanifest`
(`Стратум`), иконка вкладки во всём интерфейсе агента (`/favicon.svg` и
`/favicon.ico` отдаются плагином), строка `@stratum/pwa-brand` в Plugins,
иконка при «На экран Домой». Плюс 10 экранов запуска iPhone (`apple-touch-startup-image`)
и monochrome-слой для themed icons Android — см. `docs/brand.md`.

Ассеты сгенерированы `scripts/build-brand-icons.sh` (обёртка над `.mjs`) из
`infra/pwa/stratum-icon.svg` и `infra/pwa/stratum-mark.svg` (resvg в `/tmp`,
в репозиторий не проводятся).
Проверка: `cd infra/dsh-pwa && npm test` — 9 тестов; в CI — шаг «Тесты брендинга PWA».
Подробно: `infra/dsh-pwa/README.md`, `infra/dsh-pwa/docs/DETAIL.md`, вход с телефона —
`docs/pwa-ios.md`.

Откат: `plugin_manager remove_bundle @stratum/pwa-brand`; иконку на домашнем экране удалить и добавить заново.

## Готово 2026-12-06: push в агенте (`@stratum/push`)

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/push` | 0.1.0 в профиле; 0.1.2 в репозитории — пересылка видимости в мост и кнопка «Открыть сессию» (Web Push actions), включится после рестарта DSH | ✅ наш код, без сторонних зависимостей | только `node:crypto`, `node:fs`, `node:path`; нет `child_process`, нет `eval`/`new Function`, нет обфускации; **единственная сеть** — исходящий POST на адрес подписки, который владелец сам включил кнопкой на своём устройстве; читает credential-хранилище DSH (`stratum-push/*`), файлов в репозиторий не пишет |

Зачем: уведомления на телефон **без Telegram** (в РФ мессенджер блокирован).
Штатный DSH не отдаёт `/sw.js`, а на iOS push без service worker невозможен;
поэтому плагин регистрирует точный маршрут `/sw.js` (scope `/`), выдаёт VAPID-ключ,
хранит подписки и отправляет Web Push сам — RFC 8291 (`aes128gcm`) и RFC 8292
(VAPID) на `node:crypto`, без пакета `web-push`: по правилу «плагины не ставим без
отбора» своё шифрование дешевле чужой зависимости, а корректность держится
вектором RFC 8291 Appendix A в тестах.

Где видно: Настройки → **Уведомления** (кнопки «Включить», «Проверить», «Отключить»);
`curl https://agents.offlinenet.io/sw.js` → `200 text/javascript`;
`curl https://agents.offlinenet.io/push/vapid` → публичный ключ;
`/push/status` без токена — `403`. Токен подписки вставляется в `index.html`
(страница за cookie-гейтом), поэтому подписаться извне нельзя.

Проверка: `cd infra/dsh-push && npm test` — 35 тестов; в CI — шаг «Тесты push-канала».
Подробно: `infra/dsh-push/README.md`, `infra/dsh-push/docs/DETAIL.md`, `docs/push.md`.

Откат: `plugin_manager remove_bundle @stratum/push` — маршруты и экран исчезают,
service worker в Safari снимается там же; записи `stratum-push/*` в credential-хранилище
остаются и больше не используются.

## Разбор ролика Миллер 2026-12-06

Источник — PDF-расшифровка ролика Вероники Миллер (24:13, дек. 2026) плюс второй
блок того же документа (сводка по YouTube-роликам и «настройки/лайфхаки»). Имена
пакетов в автосубтитрах искажены, поэтому каждое сверено с npm: версия и дата
последнего релиза на 06.12.

| Из ролика | Что это | npm | Вердикт для нас |
|---|---|---|---|
| `dshmarket` | витрина плагинов внутри программы | 1.86.1, 04.12 | не нужно: официальный Discover уже стоит |
| `dsh-chat-import` | импорт истории из 25+ агентов | 0.26.9, 23.11 | не нужно: переезжать не с чего |
| `dsh-free-search` | 43 поисковика вместо встроенного | — | не нужно: есть свой MCP на SearXNG |
| ModLens | «зрение» через внешнюю модель | — | не нужно: модель видит картинки штатно |
| meow-memory | память в SQLite, семь слоёв | 0.33.6, 04.12 | не нужно: контекст живёт в репозитории |
| `dsh-univer-office` | документы и презентации | — | не нужно: office-скиллы встроены |
| `dsh-im` | Telegram/Discord/Slack | — | не нужно: свой мост `tgbridge` |
| `dsh-dcp` | сжатие длинных сессий | **0.0.1, заглушка** | не существует как рабочий пакет; имя занято |
| `dsh-diff-approval` | список правок агента, Keep/Revert | 0.37.6, 01.12 | **кандидат №1**, аудит начат |
| CC Safety Net (`kenryu42`) | внешний страж команд | не npm | только каталог правил — забрали в `@stratum/control` 0.5.0 |
| `dsh-trust-check` | карточка прав плагина | 0.2.8, 27.11 | **кандидат №2**, аудит начат |
| `dsh-clawrouter` | сильная модель проверяет опасный вызов | 0.15.0, 21.11 | идея, не пакет: вызовы уходят третьей модели |
| `dsh-at-file` | `@`-ссылки на файлы | 0.6.3, август | уже встроено |
| `dsh-agent-teams` | команда агентов | в npm нет | уже встроено (`agent-team` активен) |
| Context7 MCP | свежая документация библиотек | — | обсудить отдельно, не срочно |
| GitHub MCP (read-only) | PR, задачи, проверки | — | дублирует `scripts/gh-pr.mjs`, не срочно |

Из 17 пунктов для нас остались два плагина и три идеи. Это хороший результат:
каталог большой, а попадание в задачу — нет.

## Настройки из ролика: что проверено в rc.5

| Совет ролика | Как у нас |
|---|---|
| «Загрузить журнал сеансов» включён по умолчанию — выключить | уже выключен: в профиле `session-log-deepseek: enabled: false` |
| «Список плагинов с версиями уходит в запросах, выключателя нет» | это `plugin-package-inventory-deepseek` (поле `dsh_plugin_packages`), **выключатель есть** — `enabled`; у нас не выставлен, но поле уходит только с официальным API DeepSeek, а мы ходим через OpenRouter. При переключении на официальный ключ — гасить |
| Права «запись в рабочей области» | у нас `workspace-write` по умолчанию |
| Стабильный канал обновлений | версия зафиксирована: `0.2.2-rc.5` |
| Отдельный ключ и небольшой баланс | ключи в профиле/секрет-файлах, разнесены по провайдерам |
| Часы пик и цена кэша | не применимо: OpenRouter/пи-ай, прямой тариф DeepSeek не используем |
| «Сначала план, потом выполнение» | `plan-mode` в профиле выключен; наш принцип «сначала картина, потом правки» — в AGENTS.md |
| Русификатор не нужен с 0.2.2 | верно, интерфейс уже русский |

Вывод: по приватности мы уже впереди ролика, а единственная новая галочка —
`plugin-package-inventory-deepseek` на случай перехода на официальный API.

## Наборы скиллов и промтов из мира Claude (обзор 2026-12-06)

Скиллы — это `SKILL.md` с frontmatter `name`/`description`; формат открытый
(agentskills.io) и совпадает с тем, что читает наш `skill-filesystem`. Переносится
**текст**, а не команды: в наборах часто есть скрипты, установщик `npx skills add`
и ссылки на инструменты Claude. Поэтому правило прежнее: читать папку целиком,
скрипты не запускать.

| Репозиторий | Что внутри | Для нас |
|---|---|---|
| [anthropics/skills](https://github.com/anthropics/skills) | официальные скиллы Anthropic (frontend-design, docx, pptx, xlsx и др.) | office у нас встроен; `frontend-design` — как чек-лист для портала |
| [agentskills.io](https://agentskills.io/home) | открытый стандарт формата и каталог | сверять формат наших скиллов; установщик `npx` — нет |
| [obra/superpowers](https://github.com/obra/superpowers-skills) | методология: TDD, брейншторм, план, ревью | идеи для правил работы; пакет не берём |
| [mattpocock/skills](https://github.com/mattpocock/skills) | инженерные скиллы, `/code-review` в два прохода | идея для ревью PR: правила проекта + соответствие задаче |
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | дизайн-инженерия, анимации | для `core.offlinenet.io` и `recon.html` — как чек-лист |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | дизайн-скилл, тянет направления по сети | только идеи: сеть при каждом запуске |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | `web-design-guidelines` — 100+ правил веба | чек-лист для страниц портала |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | UI/UX-скилл со скриптами Python | нет: скрипты и внешний рантайм |
| [swarmclawai/andrej-karpathy-skills](https://github.com/swarmclawai/andrej-karpathy-skills) | инженерные правила в markdown, без привязки к агенту | можно взять как текст для своих правил |
| awesome-списки: [Composio](https://github.com/ComposioHQ/awesome-claude-skills), [karanb192](https://github.com/karanb192/awesome-claude-skills), [zhuyansen](https://github.com/zhuyansen/awesome-claude-code-skills-collections) | каталоги на сотни записей | источник для поиска, не для установки пакетом |

Ещё три набора, вокруг которых больше всего шума (проверены 06.12):

- [github/spec-kit](https://github.com/github/spec-kit) — spec-driven development:
  спецификация → план → задачи. Идея «сначала спека» близка нашему «сначала картина,
  потом правки», но это CLI-набор со скриптами — только идеи.
- [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/bmad-method) —
  агентный фреймворк планирования (AiDD): роли-агенты, шаблоны, цикл. Тяжёлый,
  ставится в проект скриптами; для нашего репозитория избыточен.
- [davila7/claude-code-templates](https://github.com/davila7/claude-code-templates) —
  каталог ~2000 компонентов (agents, commands, skills, hooks, MCP). Хорош как
  источник, ставить целиком не нужно.

Осторожно с числами: «335 000 звёзд у скиллов Matt Pocock» из ролика — это звёзды
чужого репозитория, приписанные агрегатором (та же ошибка, что в нашем
`docs/dsh-plugins.md` уже отмечена). Ориентир — содержимое `SKILL.md` и дата
последнего коммита.

## Что взято в работу

1. **Каталог правил в `@stratum/control` 0.5.0** — сделано 06.12: `curl|sh`,
   установка пакетов, рекурсивное удаление, запись на диск, чтение секретов из
   шелла, подмена git-хука/CI; плюс защищённые пути для `write`/`edit`
   (`.git/hooks/`, `secrets/`, `.env`, SSH-ключи — всегда; CI и `.git/config` —
   в полном доступе). Подробности — `docs/control-and-safety.md` §25.
2. **`dsh-diff-approval`** — аудит начат (см. ниже), установка ждёт решения.
3. **`dsh-trust-check`** — аудит начат, установка ждёт решения.
4. **Проектные скиллы** — включить официальный `skill-filesystem` и завести
   `.agents/skills/`: `preflight`, `plugin-audit`, `recon`, `deploy-check`.

### Аудит кандидатов (2026-12-06, статический скан + чтение ключевых файлов)

| Пакет | Скан | Что нашли при чтении | Вердикт |
|---|---|---|---|
| `dsh-diff-approval` 0.37.6 | HIGH (6) | HIGH — из-за собранных в бандл библиотек (shiki, marked, dompurify, schemastery): `new Function` и base64 оттуда. `spawn` — только открыть файл в системе (`open`/`explorer`). Сети — один запрос `registry.npmjs.org/dsh-diff-approval/latest` для уведомления об обновлении (кэш, выключателя в патче нет). `writeFile` — своё состояние и откат правок. | REVIEW: ставить можно после решения владельца; знать про egress к npm |
| `dsh-trust-check` 0.2.8 | HIGH (7) | HIGH — собранный клиентский бандл со строками локали. Host сканирует исходники плагинов и пишет подтверждения; HTTP-маршруты `/dsh-trust-check/*` закрыты проверкой loopback/`trusted-host`; «AI-разбор» отправляет фрагменты кода модели. | REVIEW: полезно, но перед установкой решить, допустим ли AI-разбор |

## Установлено 2026-12-06: `dsh-diff-approval` и `dsh-trust-check`

Оба — по «да» владельца, после аудита выше; штатный установщик, по одному,
версия зафиксирована. `application: applied` у обоих — строки появились в профиле
без перезапуска; host-половины и клиентские панели вступают в силу после
перезапуска контейнера.

| Пакет | Версия | Вердикт | Что проверили | Что даёт |
|---|---|---|---|---|
| `dsh-diff-approval` | 0.37.6 | ⚠️ REVIEW → установлен | статический скан HIGH объяснён: shiki/marked/dompurify/schemastery в бандле; `spawn` — только «открыть файл»; сеть — запрос версии на `registry.npmjs.org` (кэш); запись — своё состояние и откат правок | список правок агента с Keep/Revert по файлу; в чат добавляются скилл-подсказки `dsh-diff-approval-annotate` / `-comment` |
| `dsh-trust-check` | 0.2.8 | ⚠️ REVIEW → установлен | статический скан HIGH объяснён собранным клиентом; host читает исходники плагинов и пишет подтверждения; маршруты `/dsh-trust-check/*` за проверкой loopback/`trusted-host` | карточка прав плагина в интерфейсе |

Важно про `dsh-trust-check`: кнопка «AI-разбор» отправляет фрагменты исходников
плагина модели. Если это не нужно — кнопку не нажимать; просмотр фактов работает
без неё.

Проверка после перезапуска: панель правок в сессии (карточки на строках файла),
страница прав плагинов; в `/root/.dsh/web.log` — без «Failed to load plugins»;
бот отвечает, `/health` моста `ok`.

Откат: `plugin_manager remove_bundle dsh-diff-approval` (и/или `dsh-trust-check`),
затем перезапуск DSH.

## Установлено 2026-12-08: `dsh-fast` (0.2.33)

Решение владельца 2026-12-08: «да» на `dsh-fast` и `dsh-find-plugin`;
`dsh-context` и `dsh-codex-port` — «пока нет», безопасность приоритетнее.

**`dsh-fast` установлен** штатным установщиком: `plugin_manager install_bundle dsh-fast@0.2.33`
→ `stage: enable`, `application: applied`; в профиле `include:dsh-fast`, инструмент
`fast_report` и команда `/fast` доступны без перезапуска контейнера (client-половины у
пакета нет). Проверка после установки: бот `/health` — `ok`, версия 1.16.1; веб открывается.
Откат — `plugin_manager remove_bundle dsh-fast`.

**`dsh-find-plugin` 0.4.0 — установка отклонена самим DSH:** peer-требование
`@deepseek-ai/dsh-tools` 0.1.x несовместимо с рантаймом 0.2.2-rc.5 (`incompatible-version`).
Exemption не выдавал — это отдельное решение владельца с риском падений, а его
правило «безопасность приоритетнее функциональности». Более новой версии пакета нет;
вернуться, когда автор выпустит сборку под 0.2.x.

Итог: установлен один пакет (`dsh-fast` 0.2.33); `dsh-find-plugin` не ставится из-за
несовместимости; `dsh-context` и `dsh-codex-port` — не ставим по решению владельца.

## Готово к установке 2026-12-08: `@stratum/tags` (0.1.0)

Окно тегов в вебе/PWA (задание 3 плана тем/тегов). Свой пакет: код в этом
репозитории, читается целиком, аудит по правилу выше.

| Пакет | Версия | Вердикт | Что проверили |
|---|---|---|---|
| `@stratum/tags` | 0.1.0 | ✅ наш код | клиентская половина: только `React.createElement` и стили, единственный сетевой вызов — свой `/api/stratum-tags/*`, нет `eval`, `child_process`, записи на диск; host-половина читает один файл секрета и ходит только на `tgbridge:8098`, ставит два точных маршрута под `/api`, токен в логи и в ответ не попадает |

- **Слот:** `conversation.session.header.actions` (list), `id: stratum-tags`,
  `order: 30` — после встроенных (`agent-preset` −10, `subagent-catalog` 10,
  `job-list` 20) и не в их ячейке; тест слота проверяет и id, и порядок
  (`infra/dsh-tags/test/slot.test.mjs`, в CI `plugins` шаг «Тесты окна тегов»).
- **Сеть и секреты:** браузер видит только `GET /api/stratum-tags/state` и
  `POST /api/stratum-tags/tag`; Bearer-токен моста добавляет хост-половина из
  `/run/secrets/tags-token` (маршруты — `ctx.connection.fetch.register`, точные
  `/api/…`: только владелец с DSH-кукой, не сеть). Без файла токена чтение идёт
  через открытый `/tags/export` (данные видны), запись отвечает 503 — окно только
  читает. Запись идёт от имени владельца (в вебе ролей нет), поэтому в аудите
  `source: 'api'` без `by`; роли и `grant` действуют для пользователей Telegram.
  Значение токена не пишется ни в логи, ни в ответы.
- **Установлено 2026-12-08:** `bash scripts/install-tags-token.sh` (копия секрета в
  `/opt/stacks/dsh/secrets/tags-token`, 600 — в контейнере файл есть), затем
  `plugin_manager install_bundle <путь>/infra/dsh-tags` → `application: applied`.
  Проверено: `GET /api/stratum-tags/state` с кукой владельца → 200,
  `proxy.readOnly: false`, битый `POST` → 400 `bad-target`; токена в ответе нет.
  Кнопка **🏷 Теги** появляется после перезагрузки страницы; после мержа PR
  переустановить пакет из `/workspace/infra/dsh-tags`, чтобы профиль не смотрел
  в рабочее дерево.
- **Откат:** `plugin_manager remove_bundle @stratum/tags` и перезагрузка страницы;
  маршруты и кнопка исчезнут, магазин тегов и токен остаются нетронутыми.

## Установлено 2026-12-12: `dsh-manage-session` 2.1.4 (консоль сессий) — 22.12 заменён на `@stratum/spiral-dispatcher`

**Зачем.** У нас 166+ сессий: архив, удаление в корзину с восстановлением, поиск
по пространствам, периодическое сжатие архива и «проверка здоровья» — всё то,
чего нет в штатном DSH (он умеет архивировать, но не удалять).

| Поле | Значение |
|---|---|
| Пакет | `dsh-manage-session@2.1.4` (npm, MIT, `drscrewdriver`, опубликован 2026-12-10) |
| Совместимость | `engines.dsh >=0.1.0-rc.2 <0.3.0-0`; peer `@deepseek-ai/dsh-session`/`dsh-client-*` включает **0.2.2-rc.5** — наша версия |
| Зависимостей | нет; `postinstall` нет (скрипты только для сборки/публикации) |
| Вердикт | **LOW** (скан `scripts/plugin-audit.mjs`: HIGH 7 — разобрано ниже) |
| Что проверили | `cordis.patch.yml` — один `insert` строки плагина; маршрут `/manage-session/api/*` регистрируется на `ctx.webServer` **с той же host-проверкой, что и нативное `/api`**: loopback или `trustedHosts`, `Sec-Fetch-Site: cross-site` → 403, чужой `Origin` → 403, только `POST`; `node:http` — это он; `homedir()`/`DSH_HOME` — поиск каталога сессий; `mkdirSync`/`rename` — перенос сессий и корзина `~/.dsh/.session-trash/`; `child_process` — только в отдельном CLI `node_modules/dsh-manage-session/scripts/session-purge.mjs`, в рантайм не импортируется; `eval`/`new Function` нет; исходящих запросов нет (только `fetch('/manage-session/api/…')` из клиента) |
| Удаление | по умолчанию `directDelete: false` — сначала корзина, жёсткое удаление отдельной настройкой и вторым кликом |
| Установка | `plugin_manager install_bundle dsh-manage-session@2.1.4` → `application: applied` |
| Проверено живьём | `POST /manage-session/api/session-catalog` с `Host: agents.offlinenet.io` → **200**, 48 КБ каталога; без Host → **403**; неизвестный метод → `ok:false` |
| Где видно | вкладка **Plugins → Manage session** в вебе (страница-консоль сессий) |
| Откат | `plugin_manager remove_bundle dsh-manage-session`; данные сессий не трогаются |

**Риск и границы.** Плагин умеет удалять сессии — по умолчанию в корзину
(`~/.dsh/.session-trash/`), откуда восстанавливается. Массовое удаление
и `directDelete` включаем только по «да» владельца.

## Разбор 2026-12-12: совет «Яндекс Нейро» — что ставить для логики рассуждений

Повод: владелец прислал PDF (12 страниц) с ответами Яндекс Нейро на вопросы «что
поставить для DSH … что-нибудь для логики рассуждений» и «оркестрация логики,
управление скиллами, контроль плагинов». Тот же класс вопроса, что разобран
в [ideas-2026-12-12.md](spiral/ideas-2026-12-12.md) (ответ Google AI Mode).
**Ничего не установлено.**

Как проверяли: каждое имя — в реестр npm (`registry.npmjs.org/<имя>`), автор
и репозиторий — через GitHub API, популярность — `api.npmjs.org/downloads`,
плюс сверка с живым профилем (`plugin_manager list_plugins`), с аудитом выше и с
каталогом Discover — индексом сообщества `dsh-plugin-catalog/index.json` (формат 1,
8 154 записи; проверка по полю `name`). Реестр, GitHub и каталог отвечали 200.

Итог в одну строку: из ~35 названий существуют 20, но **не дублируют штатное
и стоят внимания — три**; остальное — выдуманные имена, заглушки-пустышки или
то, что у нас уже включено.

### Существуют (npm 200)

| Пакет | Версия · дата | Загрузок/нед | Что это на самом деле | Вердикт |
|---|---|---|---|---|
| `dsh-prompt-setting` | 0.3.1 · 11.12 | 1 018 | просмотр, поиск и переопределение итогового системного промпта в настройках веба, с откатом; 32★, автор `zangxx66` | **кандидат №1** — единственное, чего у нас нет |
| `dsh-auto-memory` | 1.13.0 · 04.12 | 12 185 | память в Markdown с состояниями доверия и цитатами-доказательствами, без серверов и эмбеддингов; 146★, `AskTheWay` | кандидат №2, решение владельца |
| `dsh-better-reasoning-effort` | 0.5.4 · 18.10 | 453 | правка reasoning-effort у сторонних моделей; 72★ | только если родного переключателя не хватит |
| `dsh-prompt-manager` | 1.5.3 · 14.11 | 304 | локальная библиотека промптов с инъекцией на уровне сессии; 13★ | избыточно: промпт живёт в `AGENTS.md` |
| `dsh-synapse` | 0.5.13 · 29.11 | 11 469 | визуальная «карта разговоров» (会话、追问与分支), не RAG и не «эволюция скиллов», как обещает совет; репозитория в метаданных нет | интерфейс, а не контроль |
| `dsh-recall` | 0.3.0 · 21.08 | 210 | поиск по истории чатов; 4★ | дубль: `session_search` (SQLite) уже стоит |
| `dsh-sentinel` | 0.15.0 · 13.11 | 388 | пробуждения агента по событиям (файл, процесс, порт) | не «страж сгенерированного кода» |
| `dsh-caveman`, `dsh-auto-task` | 0.1.6 / 1.0.1 | 135 / 100 | «пещерный» стиль ответов; расписания из текста | шум; расписание есть штатное |
| `dsh-orchestrator`, `dsh-auxiliary` | 0.3.0 / 0.3.1 | 80 / 27 | оркестрация субагентов; вспомогательные модели (vision, сжатие) | дубли нативного (см. ниже) |
| `dsh-mcp-mgr`, `dsh-mcp-manager` | 0.3.1 / 0.6.0 | 156 / 152 | менеджер MCP-серверов в настройках | дубль: `@deepseek-ai/dsh-mcp-manager` активен |
| `dsh-forge` | 0.0.1 · 19.08 | 13 | «name reserved; first release» — пустышка | нет |
| `dsh-self-improved` | 0.1.1 | 99 | «самоэволюция» L0–L3, 15★, один коммит 15.08 | отвергнуто ещё 12.12, см. ideas |
| `dsh-telegram` | 0.2.0 | 110 | мост в Telegram; 0★, пакет собран из `Gum97`, а совет ссылается на `xqicxx` (4★) | не нужно: у нас свой мост |
| `dsh-purge` | 0.0.0-stage | — | на npm только заглушка «staged publishing»; на GitHub `kingcharleslzy-ai/dsh-purge` 17 288★, `mmparko` — миррор | нет: бэкап профиля и `@stratum/control` уже есть |
| `dsh-pocket`, `dsh-remote` | 2.13.3 / 1.6.8 | 5 019 / 100 002 | «DSH в кармане» (QR и туннель); SSH-воркспейсы | «не ставить» решением 03.12 |
| `dshmarket` | 1.88.1 | 165 636 | витрина плагинов, репозиторий `dsh-market/dsh-market`, 14 548★ | Discover уже стоит, не нужно |

### Выдумано (в реестре нет)
В каталоге сообщества (8 154 записи) этих имён тоже нет — проверено по полю `name`.
Там же есть только `dsh-auto-memory`, `dsh-prompt-setting`, `dsh-recall`,
`dsh-prompt-manager`, `dsh-pocket`, `dsh-remote`, `dsh-better-reasoning-effort`
и `dshmarket` — то есть каталог и реестр согласны друг с другом.

`dsh-market` (есть только `dshmarket`) · `dsh-plugin-orchestra` ·
`dsh-skills-manager-plugin` · `dsh-plugin-dev-skill` · `dsh-capability-nudge` ·
`dsh-modeltrace` · `dsh-client-ui-mobile-adapt` · `dsh-plugin-telegram-bot` ·
`dsh-mobile-suite` · `dsh-tool-hot-memory` · `agentmemory` · `dsh-darwin` ·
`@deepseek-ai/dsh-auto-approval-review` («встроенный Auto approval review»
из совета — 404; официальные `dsh-agent-team` и `dsh-system-prompt` есть и включены).

Псевдонимы, которые не плагины: `headroom` — «placeholder package to reserve the
name» (0.0.1); `aegis` — npm-пакет 2012 года про ленивые потоки.

GitHub-пути из совета, к которым нет пакета: `jackControls/dsh-telegram-control`
(1★), `dexwebcode/dsh-plugin-telegram-bot` (2★), `april-jk/dsh-mobile-suite`
(21★), `madage/dsh-self-improved` (15★). У `april-jk` и `jackControls` последний
пуш — август–сентябрь.

### Дубли штатного — ставить не надо

- **Системный промпт**: `@deepseek-ai/dsh-system-prompt` уже активен. Не хватает
  не модуля, а редактора — это и есть `dsh-prompt-setting`.
- **MCP**: `@deepseek-ai/dsh-mcp-manager` активен; в профиле семь MCP-серверов
  (`stratum-mcp` — в `failed`, причина записана).
- **Логика и декомпозиция**: субагенты, форк, `workflow`, `agent-team`, глубина
  рассуждений как настройка модели — всё родное.
- **Память между сессиями**: `session_search` / `session_event_search` (SQLite)
  и репозиторий как единственный носитель контекста.
- **Telegram-подтверждения**: `@stratum/approval-telegram`, `@stratum/question-telegram`,
  `@stratum/push` — совет про сторонние мосты опаздывает на полгода.
- **Расписания**: `schedule_create`.

### Опасное в самом совете

1. Готовый bash-блок ставит **семь** пакетов разом через
   `plugin --profile web add github:…` — git-установка без версии, против политики
   03.12 (сначала npm-артефакт, чтение исходников, по одному).
2. Имя профиля `web` может не совпасть с живым — команда промахнётся молча.
3. «Автономная работа без подтверждений» плюс правка `personaPrefix` — прямое
   ослабление границы «деплой только после да». Самый дорогой риск из всего PDF.
4. `dsh-purge` с 17 тыс. звёзд подан как «бэкап и откат»: звёзды на агрегаторах
   недостоверны (см. «Масштаб»), а откат у нас уже есть.
### MCP-часть совета (отдельный вопрос)

Совет предлагает три MCP-сервера для серверной работы. Проверка имён 12.12:

| MCP | В реестре | Вердикт |
|---|---|---|
| `@playwright/mcp` | 200, официальный | единственный, у кого есть настоящая польза: проверка страниц после деплоя «как человек». Но тянет Chromium в контейнер (сотни МБ и память) — отдельным решением |
| `mcp-server-docker` | 200 | нет: сокет Docker — эквивалент root на хосте, а подтверждения `@stratum/control` привязаны к bash и MCP-вызов обходят. Стеки остаются через API Portainer и Portainer UI |
| `mcp-ssh`, `@modelcontextprotocol/server-filesystem` | 200 | нет: доступ к чужим каталогам и чужим хостам — расширение границы; в workspace есть `read`/`write`/`edit` |
| Portainer MCP | 404 (официального нет) | нечего ставить |

Итог по MCP: **ничего не ставим сейчас**; `@playwright/mcp` — единственный,
который стоит обсудить, если понадобится браузерная проверка страниц.

### Что решает владелец
0. **Для логики рассуждений ставить нечего.** Глубина — настройка модели
   (`reasoningEffort` в настройках модели, `reasoning_effort` у субагента),
   декомпозиция — субагенты, форк и `workflow`. Сторонний плагин здесь ничего
   не добавляет; вопрос из совета закрыт родными средствами.

1. `dsh-prompt-setting` — аудит и установка первым? Видно, что реально ушло
   в модель; минус — правка промпта меняет поведение и сбрасывает кэш префикса.
2. `dsh-auto-memory` — вторым, отдельным решением: память в Markdown с доверием
   не противоречит «репозиторий — носитель», но добавляет второе место с правилами.
3. `dsh-better-reasoning-effort` — только если OpenRouter не даст выставить глубину.
4. Остальное — не ставить; на повторный вопрос отвечать этой таблицей.

Правило на будущее: **имя пакета из ответа внешнего ИИ — не факт.** Проверка одна:
`curl -o /dev/null -w '%{http_code}' https://registry.npmjs.org/<имя>`; 404 —
дальше читать нечего.

## Разбор 2026-12-12: обзор видео про плагины (отчёт Perplexity)

Повод: владелец прислал PDF с отчётом Perplexity по видео о плагинах DeepSeek
Harness (9 страниц; сохранённый файл —
`/root/.dsh/attachments/v1/files/64/64423535…/Отчёт по видео про плагины DeepSeek Harness.pdf`).
Отчёт честно называет свои границы: три ролика прочитаны целиком из 25, просмотры
есть только у Shorts, поэтому рейтинг неполный. Проверка 12.12: 17 имён — через
реестр npm и каталог сообщества, живой профиль — через `plugin_manager list_plugins`.

### Что в отчёте верно

- **Плагин работает вне песочницы, с правами агента** — сходится с нашей
  политикой 03.12 и с тем, как устроен профиль.
- **Ставить по полному имени** — подтвердилось на самом отчёте: 5 имён из 17
  на npm — заглушка (`dsh-dcp`) или ничего (`dsh-russian-lang`, `dsh-agent-teams`,
  `archify-dsh`, `dsh-market`).
- **Журнал сессий уходит в DeepSeek** — утверждение верно: `@deepseek-ai/dsh-session-log-deepseek`
  добавляет поле `dsh_session_log` к запросам официального DeepSeek API, и по
  умолчанию (`enabled: true`) оно включено. У нас эта настройка в профиле
  выключена (`config.enabled: false`, строка 12 `cordis.patch.yml`), поэтому
  § «Настройки из ролика» верна и расхождения нет. Сессия идёт через OpenRouter —
  там поле не отправляется в любом случае.
- **Версии предварительные, плагины ломаются после обновлений** — сходится
  с нашим опытом: профиль висит на срезанной версии.

### Имена: как на самом деле

| В отчёте | В реестре | Вердикт |
|---|---|---|
| `cc-safety-net` | 2.9.6 · 12.12 · 61 528/нед | настоящий, но дубль `@stratum/control` |
| `dsh-im` | 1.0.5 · 576/нед | настоящий; у нас свой мост `tgbridge` + `@stratum/*` |
| `dsh-chat-import` | 0.26.10 · 3 347/нед | настоящий; перенос чужих чатов нам не нужен |
| `dsh-context` | 0.94.0 · 100 492/нед | уже в аудите 07.12 — ждёт решения по приватности |
| `dsh-free-search` | 1.0.10 · 31 507/нед | дубль: MCP-поиск (SearXNG) и `web_*` уже есть |
| `dsh-mnemon` | 0.5.66 · 29 043/нед | пока нет: память — вопрос той же природы, что `dsh-auto-memory` |
| `dsh-notify-me` | 1.28.10 · 6 454/нед | дубль: `@stratum/push` + Telegram-темы |
| `dsh-windows-mcp` | 0.2.21 · 16 855/нед | не наша платформа: Linux-сервер без рабочего стола |
| `dsh-dcp` | **0.0.1 «name reserved»**, 29/нед | подмена: настоящий — `@aiwayds/dsh-dcp` 0.15.0 (1 588/нед) |
| `dsh-browser` | 0.1.0 · 1 217/нед | пока нет: `@playwright/mcp` — та же роль, выбор один |
| `dsh-genui` | 0.3.5 · 4 678/нед | настоящий: интерактивные таблицы и графики в чате |
| `dsh-agent-teams` | короткое имя — нет | настоящие: `@nanmicoder/dsh-agent-teams` 0.1.33 (14 955/нед), `@chenxu233/...` (285) |
| `dsh-russian-lang` | короткое имя — нет | настоящий: `@goodandready/dsh-russian-lang` 0.4.51 · 3 030/нед |
| `archify-dsh` | нет | ближайшее — `dsh-archify-projects` 0.2.2 · 235/нед |
| `dsh-market` | нет (есть `dshmarket`) | витрина; Discover уже стоит |
| `office-плагин` | — | у нас официальный `@deepseek-ai/dsh-office-kit` |
| `dsh-trust-check`, `dsh-diff-approval` | — | уже установлены (см. выше) |

### Цифры отчёта против измеренных

«166–186 глобальных плагинов» — у нас в профиле 237 записей (включая
отключённые). «10–35 тыс. плагинов в каталогах» — измерено 8 154 в индексе
Discover и 282 официальных пакета. Наше измерение — ниже нижней границы цифры
отчёта (10 тыс.); верны оба, но считать надо по одному каталогу, иначе цифры
расходятся втрое.

### Что из списка имеет смысл нам

1. `@goodandready/dsh-russian-lang` — только если в интерфейсе остаются
   английские строки: `ru.json` в DSH штатный, полная локализация добавляет
   то, что им не покрыто. Сначала посмотреть живой веб.
2. `dsh-genui` — графики и таблицы в чате; оценка риска будет после
   `plugin-audit.mjs`, до неё слова «дёшево» не имеем права говорить.
3. `dsh-context` — не новый вопрос: решение владельца по приватности висит с 07.12.
4. Остальное — установлено, дублирует наше или не наша платформа.

**Безопасность и «меньше плагинов».** Отчёт в этом прав: плагин живёт с правами
агента, поэтому меньше плагинов — меньше поверхности. Наш собственный ответ тот же
и он в политике 03.12: ставим только то, что закрывает названную дырку, по одному,
после `plugin-audit.mjs` и с откатом. Из этого списка ни одна дырка нами
не названа, кроме решения по `dsh-context` — значит **ставим ноль**; `dsh-genui`
и локализация — вопрос удобства, а не потребности.

### Урок для проверок: `enabled` в `plugin_manager` — не настройка плагина

Сначала показалось, что есть расхождение: в списке плагинов `session-log-deepseek`
стоит `enabled: true, active`, а в § «Настройки из ролика» записано «выключен».
Расхождения нет. Инвентарь отдаёт `enabled: !entry.disabled`
(`dsh-host-plugin-inventory/lib/index.js:139`) — это «запись не отключена
в Loader», а не настройка плагина. Собственный переключатель плагина — `config.enabled`,
и в профиле он `false` (строка 12 `cordis.patch.yml`; проверка через
`grep -n -o 'enabled: [a-z]*'`, без чтения значений). Значит дока верна, отправка
журнала выключена, и решение владельца не нужно.

Правило: если вопрос про **поведение** плагина, а вывод инструмента говорит
«включён», смотреть `config` в профиле, а не флаг инвентаря.

### Сверка с каталогом сообщества

Из 12 имён, совпавших с реестром, 8 есть и в индексе Discover (`cc-safety-net`,
`dsh-chat-import`, `dsh-context`, `dsh-free-search`, `dsh-mnemon`,
`dsh-notify-me`, `dsh-windows-mcp`, `dsh-genui`); `dsh-browser` и `dsh-im`
в индексе отсутствуют, хотя пакеты живые, — каталог неполный. Ни одного из пяти
коротких имён в каталоге нет.

### Следующий шаг

**Решение владельца 12.12: ничего не ставим.** MCP-кандидаты (`@playwright/mcp`,
`mcp-server-docker`, `mcp-ssh`, filesystem) вынесены в отдельное обсуждение.

Ничего не ставим: дырки, которую закрывал бы кто-то из списка, у нас нет.
Владелец называет один кандидат на аудит, если захочет удобство (графики
или локализация) — и тогда порядок обычный: `plugin-audit.mjs`, по одному,
строка в этом файле.

## Проверка имён: `scripts/plugin-verify.mjs` (2026-12-12)

**Зачем.** Аудит `plugin-audit.mjs` начинается с уже скачанного пакета, а половина
вопросов возникает до него: существует ли имя, не заглушка ли это, кто автор, жив ли
проект, сколько качают. До 12.12 это делалось руками и дважды за день
(карточки S-2026-12-0047 и S-2026-12-0051).

**Что даёт.** Одна таблица: пакет, вердикт (`OK` / `MISSING` / `PLACEHOLDER` / `TINY`),
версия, дата публикации, загрузки в неделю, звёзды, дата последнего пуша. Флаги:
`--json` — машинный вывод, `--catalog` — сверка с индексом Discover (8 154 записи),
`--token` или `GITHUB_TOKEN` — свой лимит GitHub. Код выхода 1, если хотя бы одно
имя не найдено, — годится для проверки перед установкой.

**Проверено 12.12.** Восемь юнит-тестов: `node --test scripts/plugin-verify.test.mjs`
(в CI — шаг в `.github/workflows/plugins-ci.yml`). Живой прогон на списке из видео:
`dsh-market` → MISSING, `dsh-dcp` → PLACEHOLDER, `@aiwayds/dsh-dcp` → OK.

**Границы.** Скрипт читает метаданные, а не код: `OK` значит «пакет есть и живой»,
а не «безопасен». Исходники по-прежнему читает `plugin-audit.mjs` и человек.

## MCP-кандидаты: чем платим и что берём (обсуждение 2026-12-12)

Проверено в реестре в день обсуждения. Решения нет — ждёт владельца.

| Кандидат | Реестр | Цена | Что закрывает | Риск |
|---|---|---|---|---|
| `@playwright/mcp` 0.0.87 | 12,5 млн/нед, официальный (`microsoft/playwright-mcp`), пакет 99 КБ | Chromium в контейнере (~170 МБ на диске, сотни МБ RAM на сессию) | браузерная проверка страниц после деплоя: `web_fetch` видит только HTML без JS | браузер ходит в наши внутренние панели; MCP-вызовы **не** проходят через подтверждения `@stratum/control` |
| `mcp-server-docker` 1.0.0 | 528/нед, сторонний, 16 КБ, поднимает свой express-сервер | сокет Docker | управление стеками из чата | эквивалент root на хосте + лишний слушающий порт; стек и так управляется через Portainer |
| `mcp-ssh` 1.0.1 | 119/нед, сторонний, ноябрь 2024 | ключи внутри контейнера | команды на хосте | выход за контейнер; операции хоста у нас идут через Portainer/NPM/Kuma по правилу «сначала интерфейс» |
| `@modelcontextprotocol/server-filesystem` 2.4.3 | 1,4 млн/нед, официальный | — | чтение/запись файлов вне workspace | ломает границу песочницы; внутри workspace уже есть `read`/`write`/`edit` |

**Мой вывод.** Сейчас — ничего. Если браузерная проверка страниц нужна (а после
деплоя она нужна регулярно), то минимальный шаг — только `@playwright/mcp`
с ограничением доменов, без сохранения профиля браузера и без доступа к панелям
администрирования; Docker и SSH — нет, у них есть интерфейс и без MCP.

## Установлено 2026-12-12: `dsh-genui` 0.3.5 (карточки в чате)

**Зачем.** «Визуальный контроль»: превратить ответ из текста в интерфейс — график
с осями, форма с валидацией, калькулятор, у которого кнопки нажимаются, и ответы
из формы возвращаются в диалог.

| Поле | Значение |
|---|---|
| Пакет | `dsh-genui@0.3.5` (npm, MIT, `lhuans`, опубликован 2026-12-11) |
| Размер | 7 файлов, 6,7 МБ (из них `genui-runtime.js` 6,3 МБ — вендорный рендерер OpenTiny) |
| Зависимости | нет; install-скриптов нет (только build/test у автора) |
| Вердикт | **LOW** (статический скан: 2 находки, разобраны) |
| Что проверили | `cordis.patch.yml` — одна строка `insert`; хост-половина регистрирует **три маршрута на своём же сервере**: `/api/dsh-genui/prompt` (состояние режима), `/dsh-genui/runtime.js` и `.map` (свои файлы пакета); клиент делает `fetch` только на этот же origin; `atob` — в вендорном валидаторе JWT, не сеть; `eval`/`new Function` нет ни в одной части; внешние адреса (`res.hc-cdn.com`, `registry.npmmirror.com`, huawei OBS) встречаются только внутри строк-примеров схемы, загрузки по ним в рантайме не найдено |
| Риск | рендерер строит DOM из описания; 72 `innerHTML` — внутренности Vue/рендерера. Значит модель рисует интерфейс, который исполняется в браузере владельца: доверяем источнику ответа, а не плагину |
| Установка | `plugin_manager install_bundle dsh-genui@0.3.5` → `application: applied` |
| Проверено живьём | `GET /dsh-genui/runtime.js` → **200**; профиль: 238 записей (было 237); `/api/health` отвечает 401 без куки — как и раньше |
| Где видно | карточки прямо в ответах чата; страница **Plugins → GenUI** (секция `genui:cards`) |
| Откат | `plugin_manager remove_bundle dsh-genui` + перезагрузка страницы |

| `@stratum/dsh-laptop-mcp` | 0.1.0 | свой (link) | Мост к Perplexity на ноутбуке: `http://172.20.0.1:8410/mcp`, 34 инструмента `pplx_*`; `failOnStartupError: false` — выключенный ноутбук не валит старт |

## Установлено 2026-12-14: `@stratum/session-folders` 0.1.0 (виртуальные папки сессий)

**Зачем.** Штатный «перенос в рабочую область» (`dsh-manage-session`) отказывает
открытым сессиям кодом `session-live`: сессия живёт в памяти хоста. Нужные
сессии (регламент, текущая переписка) как раз открыты, а рабочую папку/cwd им
менять нельзя. Виртуальная папка — метка интерфейса: сессия остаётся на месте,
но в сайдбаре лежит в складной группе.

| Поле | Значение |
|---|---|
| Пакет | `@stratum/session-folders` 0.1.1 (наш код, `infra/dsh-session-folders`, MIT) |
| Что проверили | host-половина пишет только `$DSH_HOME/storages/session-folders.json`, маршруты `/api/stratum-folders/state` и `/action` через `ctx.connection.fetch.register` (кука владельца); сети наружу, `eval`, `child_process` нет; клиент — только `React`/DOM, свой `/api`, читает `data-row-key` штатного сайдбара; тесты 14/14 |
| Установка | live 24.12: `dsh-install-plugins.sh 20261224-plugins-1300 dsh-session-folders` (бэкап 0.1.0), источник `/workspace/infra/dsh-session-folders` (main 57f8098e); 0.1.0 ставился из worktree-65 |
| Проверено живьём | 0.1.0 (14.12): папка «Регламентные сессии» под `workspace` с сессией «Свод долгов регламента»; сворачивание/разворачивание; меню «…» → «В папку» → «Регламентные сессии / Новая папка…»; контекстное меню на строке папки; диалог «Новая папка» открывается и закрывается; без куки API 401; 0.1.1 live 24.12: package `0.1.1`, `GET /api/stratum-folders/state` → 200 ok |
| Где видно | левый сайдбар под рабочей областью; меню сессии «…» → «В папку»; файл `~/.dsh/storages/session-folders.json` |
| Откат | `plugin_manager remove_bundle @stratum/session-folders` и перезагрузка страницы; файл папок можно оставить |

## 2026-12-24: `@stratum/session-folders` 0.1.1 — точное назначение новой сессии

- «Новая сессия в папке» на актуальном DSH вызывает `uiWorkspace.openWorkspace(workspaceId, beforeOpen)` и получает точный `sessionId` в `beforeOpen`; в папку назначается только эта сессия (остаётся в том же workspace, cwd не меняется). Pending этого workspace очищается, назначение повторяется до 2 раз при ошибке, таймер pending снимается при выгрузке плагина.
- Legacy-фолбэк без `openWorkspace` (старый DSH): pending ограничен 20 секундами (было 30 минут) и просроченные заявки удаляются; в этом 20-секундном окне чужая новая сессия того же workspace ещё может попасть в папку.
- Тесты 14/14 (smoke по исходнику: точный id, короткий pending, очистка/повтор/таймер).
- 24.12: Stratum API v1 — `infra/dsh-session-folders/api/{manifest.json,openapi.json}` (read-only, `proxy:true`): `/api/stratum/v1/plugins` показывает `session-folders:0.1.1`, `GET /api/stratum/v1/session-folders/state` → `/api/stratum-folders/state`; live 24.12 после рестарта `20261224-session-folders-api` (guard ok 10:11:35Z, verify ok 10:12:21Z: apiPlugins 7, apiPaths 15=expectedPaths 15, apiProxies 5; прокси → 200 `ok:true`, version 1/storeVersion 1, folders 2).
- 24.12, 0.1.2 live (PR #1255 merge b827dc12; установка 20261224-session-folders-012, бэкап 0.1.1; рестарт guard ok 15:56:13Z, verify ok 15:57:08Z): исправлен контракт версии в ответах `/api/stratum-folders/state` и `/api/stratum-folders/action` — `version` = версия плагина (`0.1.2`), `storeVersion` = версия хранилища (`1`); контракт-тест сверяет `VERSION`, `package.json`, `api/manifest.json` и `api/openapi.json`; живая проба: `/api/stratum/v1/plugins` → `session-folders:0.1.2`, `/api/stratum/v1/session-folders/state` → 200 `version:0.1.2`, `storeVersion:1`, folders 2. Урок: профиль подключает плагин симлинком на `/workspace/infra/dsh-session-folders`, поэтому без обновления main и рестарта остаётся старый код (первый рестарт показал 0.1.1).

## 2026-12-25: Stratum API v1 — только live-плагины (9 плагинов, 17 путей, 7 proxy)

- PR [#1304](https://github.com/vdovets/Stratum/pull/1304) (merge 17cdc130) добавил срезы семи плагинам; после рестарта DSH (`20261225-api-v1-manifests-133`) `verify-stratum-live` показал: 5 из них (`dsh-agent-diet`, `dsh-ai-proxy`, `dsh-no-ai-window`, `dsh-one-gate`, `dsh-spiral-guards`) не активны в live-профиле (обёртки сняты 21.12, их функции — в Spiral UI; `dsh-ai-proxy` не установлен) — upstream-маршруты отдают 404.
- Фикс ([PR #1305](https://github.com/vdovets/Stratum/pull/1305), merge `2909b785`): срезы этих 5 плагинов сняты; остались `dsh-token-tweaks` и `dsh-vision-guard` — их `GET /state` в live отвечает 200. Live 25.12: `verify ok` (`apiPlugins 9, apiPaths 17=expectedPaths 17, apiProxies 7`), портал 1.48.3 перевыложен на `2909b785`; каталог 9 плагинов, OpenAPI 17 путей, 7 proxy-манифестов; `scripts/api-manifest-versions.test.mjs` требует ровно 9 манифестов и проверяет уникальность имени/prefix, версии и маршруты в OpenAPI; `verify-stratum-live.mjs` берёт proxy-пути из `manifest.routes` (тест `proxyApiPaths`).
- Live-каталог после мержа фикса пересчитывается из `infra/*/api` без рестарта; 5 лишних proxy-маршрутов в памяти до следующего рестарта отдают 404 и не анонсируются.

## Готовятся в PR #814 (draft, не установлены)
Аудит 26.12 (перед установкой): `@stratum/spiral-notes` 0.4.0 — **SAFE**, свой локальный код: host `index.js` регистрирует только `POST /api/stratum-notes/transcribe` через `ctx.connection.fetch` (лимит 25 МБ, таймаут 120 с) и ходит только на локальный `STT_URL`/`http://stt:9000`; клиент хранит заметки в `localStorage`, `fetch` только на same-origin `/api/stratum-notes/transcribe` по кнопке «Голос», `navigator.locks`; нет `child_process`, `eval`/`new Function`, чтения файлов/секретов и внешних сетей; тесты `infra/spiral-notes/test` — 9/9.

| Пакет | Версия | Что делает | Строка в профиле |
|---|---|---|---|
| `@stratum/ai-proxy` | 0.1.0 | E3.2 AI-прокси: политика отказа, кэш (по умолчанию off), токены на модуль, отчёт `/api/stratum-ai-proxy/state`; `llm/stream` waterfall | `stratum-ai-proxy` |
| `@stratum/spiral-notes` | 0.4.0 | заметки из выделения + кандидаты в память (карантин, ручное повышение, экспорт с redaction); E6.10 голос → черновик заметки через локальный STT; локально. **Установлен 26.12:** `plugin_manager install_bundle /workspace/infra/spiral-notes` → `@stratum/spiral-notes 0.4.0`, `application: applied`; live-маршрут `POST /api/stratum-notes/transcribe` → 400 «пустое аудио» (активен), GET 404; кнопка «Заметки» — после обновления страницы; откат — `plugin_manager remove_bundle @stratum/spiral-notes`; история — `docs/history/2026-12-26-spiral-notes-and-bot-1.33.7.md` | `stratum-spiral-notes` |
| `@stratum/spiral-bookmarks` | 0.3.0 | закладки/хроношкала/контекст возврата; авто-закладка opt-in; реальные якоря DSH; локально | `stratum-spiral-bookmarks` |
| `@stratum/spiral-home` | 0.3.0 | вкладка «Плагины»: папки плагинов из реестра кода и `package.json`, поиск/фильтр; read-only | `stratum-spiral-home` |

## Live-обновление своих плагинов в plugins-live (16.12.2026)
- 17.12: `@stratum/token-tweaks` 0.2.4 (галка `visionGuard`, по умолчанию true) и `@stratum/vision-guard` 0.1.0 застейджены в `plugins-live` (`scripts/dsh-install-plugins.sh 20261217-vision-guard-010 dsh-token-tweaks dsh-vision-guard`, бэкап `profile-backups/20261217-vision-guard-010`; дозаливка после ревью — штамп `20261217-vision-guard-011`); профиль `web` — dependency `link:/root/.dsh/plugins-live/dsh-vision-guard`, симлинк в `node_modules/@stratum/` и `dsh.profile.bundles` (бэкап `profiles/web/package.json.bak-20261217-vision-guard`); `dsh --profile web --dump-config` видит `stratum-vision-guard`. **Рестарт DSH — в тихое окно** (`node scripts/dsh-restart-guard.mjs --apply`), до него живой процесс на старых модулях;
- 17.12, штамп `20261217-step-ai-012`: `@stratum/token-tweaks` 0.2.5 (галка `stepNoAiSummary`, по умолчанию true), `@stratum/no-ai-window` 0.2.1 (напоминание в красном окне), `@stratum/vision-guard` 0.1.1 (защита файлов состояния); `scripts/dsh-install-plugins.sh 20261217-step-ai-012 dsh-token-tweaks dsh-no-ai-window dsh-vision-guard`, бэкап `profile-backups/20261217-step-ai-012`; активация — тот же тихий рестарт. Spiral UI 0.8.0 (`link:/workspace/infra/spiral-home`) оживает после синхронизации main и рестарта. Дозаливка исправленного vision-guard 0.1.1 — `20261217-step-ai-013` (бэкап `profile-backups/20261217-step-ai-013`). Откат — `--rollback 20261217-step-ai-012` (vision 0.1.1 — как новый файл: каталог из бэкапа) и рестарт. проверка после — `GET /api/stratum-vision-guard/state` → `active:true`, галка в «Экономия». Откат staging — восстановить package.json, удалить симлинк и `plugins-live/dsh-vision-guard`, `scripts/dsh-install-plugins.sh --rollback 20261217-vision-guard-010 dsh-token-tweaks` (каталог нового vision-плагина удалить вручную), рестарт; история — `docs/history/2026-12-17-vision-guard-image.md`.
<!-- 0.2.4 staged 17.12 -->

Профиль `web` уже ссылается на `/root/.dsh/plugins-live/*` через `link:` (`@stratum/token-tweaks`, `@stratum/session-handoff` и др.), поэтому обновление версии — замена файлов в `plugins-live` с бэкапом, строгим `diff -rq` и рестартом DSH; повторная установка через `plugin_manager` не требуется (бандл и строка профиля не меняются, версия фиксируется в `package.json`/`CHANGELOG.md` и здесь).
- `@stratum/token-tweaks` 0.2.2 (таймаут локальной мини-ИИ 30→60 с; explain на CPU идёт ~46 с) и `@stratum/session-handoff` 0.2.1 — в PR #918; live 0.2.1 установлен 16.12 скриптом `scripts/dsh-install-plugins.sh 20261216-local-ai-021 ...` (бэкап `profile-backups/20261216-local-ai-021`), рестарт — `scripts/dsh-restart-dsh.sh`; 0.2.2 ставится тем же скриптом после мержа и рестарта. Аудит: наш код, изменённые файлы — `infra/dsh-token-tweaks/` и `infra/dsh-session-handoff/` (таймауты/num_predict), внешних запросов нет; история — `docs/history/2026-12-16-local-ai-timeouts.md`.
- Откат: `scripts/dsh-install-plugins.sh --rollback 20261216-local-ai-021 dsh-token-tweaks dsh-session-handoff` + рестарт DSH.
- 17.12, «твик с галкой»: `@stratum/token-tweaks` 0.2.3 (установлен 17.12, бэкап `20261217-tweaks-handoff-023`; `/api/.../state` → version 0.2.3, autoContinue=true) — галка `autoContinue` («Тихие рестарты и разрывы», по умолчанию включена); `scripts/prompt-session.mjs` читает её и берёт динамический IP контейнера (после перезагрузки хоста старый 172.20.0.27 стал неверным); `@stratum/reconnect` 0.1.2 прячет чип при включённой галке. Правило — `AGENTS.md` § «Твик с галкой». Установка в `plugins-live`/live-цель и рестарт DSH — после мержа PR.
- `@stratum/session-handoff` 0.2.5 в live (21.12, staging 20261221-handoff-025, рестарт verify ok, PR #1153 squash c8b5b60a): handoff по умолчанию — карточка `docs/sessions/YYYY-MM-DD-<тема>.md` (≤40 строк, проходит `check-session-card`: цель/контракт, сделано, ветка/PR, следующий шаг, не трогать, проверки, дифф, сомнения, публикация «нет», долги; имя — транслит темы, без перезаписи `-2`/`-3`), короткий промт «Прочитай файл … и продолжай», `parseHandoffCard`/`readHandoff` восстанавливают состояние по файлу; `state` помечает `metricSource: 'session-log-usage'`, `tokenMeter: false` (DSH не отдаёт `/context/token-meter`; процент — из последнего usage и `request/context.contextWindow`); старый `inbox/handoff-*.md` — `target: 'inbox'`; клиент/Spiral UI показывают бюджет, порог 65%, источник и кнопку «Сделать переход»; тесты 13 + Spiral UI 95.
- `@stratum/session-handoff` 0.2.4 (21.12): кольцо процента и полоска handoff — в одной строке дока (убран `DOCK_CSS` с `flex-wrap:wrap`/полноширинным баннером); компактная линейная полоска контекста с меткой порога, подпись «пора переносить» только на пороге (причина: контекст/токены/запросы/экономия); для окон ≥500k абсолютный порог 400k токенов, мягкая ступень 250k; `state` отдаёт `verdict/reason/nudge/thresholdPct/largeWindowTimeTokens`; заключение — `docs/decisions/2026-12-21-handoff-indicator.md`; тесты 11/11. В PR, выкладка в plugins-live и рестарт DSH — после «да».
- `@stratum/session-handoff` 0.2.3 (17.12) — установлен 17.12 (бэкап `20261217-tweaks-handoff-023`): рамка «Бюджет сессии» — динамическая высота/перенос по тексту, видимое «попадание в кеш», `[data-composer-dock]` wrap; переход по кнопке (порог 65% / 25 запросов + 80k / экономия 60k), не автоматом. В PR, установка в plugins-live и рестарт DSH после мержа.
- `@stratum/session-handoff` 0.2.2 (17.12): рамка «Бюджет сессии» в `conversation.composer.dock` (порог 65% контекста / 25 запросов + 80k давления / экономия 60k на шаг, кнопка «Сделать handoff и перейти»), маршрут `state` отдаёт `pressure/contextPct/cachePct/savingsPerStep/savingsNext5` из `assistant/message.data.usage` и `request/context.data.contextWindow`. Live установлен 17.12: `scripts/dsh-install-plugins.sh 20261217-session-handoff-022 dsh-session-handoff` (бэкап `profile-backups/20261217-session-handoff-022`), рестарт — `scripts/dsh-restart-dsh.sh` (verify ok); откат — `--rollback 20261217-session-handoff-022 dsh-session-handoff` + рестарт; история — `docs/history/2026-12-17-session-budget-live.md`; тесты `node --test infra/dsh-session-handoff/test/*.test.mjs` (10/10).

## 21.12.2026 — оптимизация правил/скилов/плагинов (PR, не выложено)

- `@stratum/no-ai-window` 0.2.2: стоимость окна — «старт новой сессии DSH» из `docs/tasks/savings-baseline.json` `newSessionPrompt` (≈8,5k) и отдельно «средний запрос 14 дн.» из `totals.avgPrompt` (≈346k); окно не дублируется на следующем шаге того же сообщения. Обновлять baseline: `node scripts/context-budget.mjs --write-baseline`.
- `@stratum/vision-guard` 0.1.3: bash-guard различает чтение и запись (не рубит `2>&1`/`2>/dev/null`/упоминания), снятие выключает фильтр схемы даже при чужом wrapper `tools.definitions`.
- `@stratum/deferred-tools` 0.3.1: то же исправление снятия при чужом wrapper.
- `@stratum/control` 0.8.2: `profiles/*/package.json` и `pnpm-lock.yaml` читаются без вопроса (сверка плагинов), `cordis.patch.yml` и бэкапы защищены.
- Активация: после мержа — `bash scripts/dsh-install-plugins.sh <штамп> dsh-no-ai-window dsh-deferred-tools dsh-vision-guard` (control через `link:` — только рестарт) и тихий рестарт DSH; до рестарта живой процесс на старых модулях. Версии plugins-live расходятся с `infra/` (pwa 0.3.0 vs 0.4.0; vision-guard 0.1.1 vs 0.1.3) — синхронизация после мержа.


## 22.12.2026: `dsh-manage-session` заменён на `@stratum/spiral-dispatcher` (live)
- Live 22.12 00:06:26Z (рестарт verify ok, pub 401): `@stratum/spiral-dispatcher` 0.1.0 в профиле web (`link:/root/.dsh/plugins-live/dsh-spiral-dispatcher`, bundle есть), `dsh-manage-session` удалён из зависимостей/bundles и каталога пакета; `POST /spiral-dispatcher/api/session-catalog` → 200 ok true, items 1203, favorites-list/health-status → 200, старый API → 405; Spiral UI 0.12.0 `/state` 200; бэкапы Spiral 0.11.3 `.cache/backups/20261222-spiral-home-0120/spiral-home` и профиля `/root/.dsh/profile-backups/20261222-spiral-dispatcher-010`.
- Скелет 2.1.4 (MIT) скопирован в `infra/dsh-spiral-dispatcher`, личность `spiral-dispatcher`, панель «Диспетчерская», добавлена вкладка «Очередь»; старый пакет удалён из профиля web после live.
- Данные: `~/.dsh/storages/manage-session-favorites.json`, `~/.dsh/trash/manage-session/`, tombstones и namespace `manage-session` не меняются; откат — восстановить профиль из бэкапа и вернуть `dsh-manage-session` 2.1.4.
- Автопилот `scripts/session-dispatcher.mjs --run` отключён (код 2); очередь/советы/долги/вопросы остались.

- 25.12: поповер «Диспетчерская» в Spiral UI (`client.js`) показывает фильтр «Долги» из того же `data.ledger`; версия 0.22.1 не бампается (клиентская правка), клиент отдаётся после перезагрузки страницы; тесты 132/132.

## 25.12.2026: вкладка «Долги» в Диспетчерской (0.2.7 + Spiral Home 0.22.1, live, verify ok)

- `infra/spiral-home/dispatcher.mjs`: `readLedgerDebts`/`plainDebt` читают `inbox/duty/ledger.md` (openDebtLines) и кладут в `/api/stratum-spiral-home/dispatcher` поле `ledger`; счётчик `quotas.ledgerOpen` берётся из живого ledger.
- `infra/dsh-spiral-dispatcher/lib/client.js`: новая вкладка `dms-tab-debts` «Долги» после «Очереди» — карточки: приоритет/дата/строка, «Что это», «Почему важно», «Подробности и что сделать», «Зачем»; фильтров нет, только обновление; 0 токенов ИИ.
- Тесты: `infra/dsh-spiral-dispatcher/test` 15/15, `infra/spiral-home/test/dispatcher.test.mjs` 14/14; версии: dispatcher 0.2.7, Spiral Home 0.22.1; live-файлы установлены 25.12 05:57Z с бэкапом 20261225-dispatcher-debts-027; после рестарта владельцем 25.12 verify ok: spiral 0.22.1, plugin 0.2.7, state 0.22.1, API 15/15, dispatcher ledger 50, портал внутренне 3×200; откат — 0.2.6/0.22.0 + `inbox/backups/plugins-source-20261225T055725Z.tar.gz`; журнал — `docs/history/dispatcher-debts-tab-2026-12-25.md`.

## 02.01.2027: LiveShare (owner-слой) + self-hosted relay dsh-liveshare-relay 0.1.0 (live, ожидает DNS)

- Стек `liveshare-relay` в Portainer (id 25): `node:24-alpine`, `dsh-liveshare-relay@0.1.0` (MIT, TecFancy/dsh-liveshare-relay; зависимость `@deepseek-ai/dsh-experimental-liveshare-protocol@0.2.2-rc.5` — точное совпадение с DSH) распакован в `/srv/stratum/volume/var/liveshare-relay/app` (npm install блокировался стражем «postinstall чужого кода» — вручную тарболл + копия protocol/ws из установки DSH, без запуска скриптов); секреты `/srv/stratum/volume/secrets/liveshare-relay` (600: relay.env, users.yaml с owner/viewer scrypt-хешами, credentials.txt — в чат не печатать); данные `/srv/stratum/volume/var/liveshare-relay/data/relay.db`. Сеть только `proxy_net`, порт наружу не публикуется (health из dsh-контейнера: `http://liveshare-relay:8787/__liveshare/health` → ok v0.1.0 protocol 1; анонимный `POST /__liveshare/owner-authorize` → 401).
- Профиль web: `scripts/liveshare-enable.mjs --apply 20270102-liveshare-relay` добавил `@deepseek-ai/dsh-experimental-liveshare` в `dsh.profile.bundles` и конфиг-строку `liveshare-share-host` (`ownerIdentityProvider: relay`, `ownerIdentityTenant: default`, `ownerIdentitySubject: owner`, `allowedSubjectIds: []`, `ownerStateFile: /root/.dsh/liveshare/owner-shares.json`); бэкап `/root/.dsh/profile-backups/20270102-liveshare-relay` (+ rollback.sh). Рестарт DSH скриптом `scripts/liveshare-restart.sh` (verify ok 2027-01-02T20:06:13+01:00: relay ok, web 401, композиция liveshare-share-host=1).
- Ожидает: DNS A-запись `liveshare.offlinenet.io → 82.23.177.216` (reg.ru, 2FA — делает владелец), затем `sudo bash scripts/liveshare-npm-host.sh` на хосте (NPM-хост `liveshare-relay:8787` + Let's Encrypt + ssl_forced/http2), затем e2e: Share-диалог (вход owner из credentials.txt), шара `view`, вход viewer по ссылке `https://liveshare.offlinenet.io/?shareId=…`.
- Проверка: `ssh … 'sudo -n docker exec dsh node /workspace/scripts/verify-liveshare.mjs'`; `node scripts/liveshare-enable.mjs --status`; `node scripts/portainer-stack.mjs status liveshare-relay`. Откат: `node scripts/liveshare-enable.mjs --rollback 20270102-liveshare-relay` + рестарт; стек — `node scripts/portainer-stack.mjs delete liveshare-relay --backup <dir>`; NPM — Proxy Hosts/Certificates удалить в UI. Риски/решение — `docs/decisions/2027-01-02-liveshare-relay.md`; журнал — `docs/history/2027-01-02-liveshare-relay.md`.

## 03.01.2027: `@stratum/public-session-link` 0.1.0 — кнопка «Публичная ссылка» (live, HMR)
- Собственный DSH Web-плагин (`infra/dsh-public-session-link/`): host-маршруты `/api/stratum-public-link/create|list|revoke` под cookie владельца DSH (анонимно 401) + клиентская кнопка «🔗 Публичная ссылка» в шапке сессии (`conversation.session.header.actions`, рядом с «Поделиться»). Панель: срок 1 ч / 24 ч / 7 дней, создать, копировать HTML/TXT, список ссылок текущей сессии, отозвать. Генерация — `scripts/liveshare-public-snapshot.mjs --session <id> --json` (без ИИ; секреты маскируются).
- Установлен `plugin_manager install_bundle /workspace/infra/dsh-public-session-link` в профиль `web` → `application: applied` (HMR); клиентский бандл `@stratum/public-session-link/client.js` уже в combo-URL страницы DSH (нужно обновить страницу). Проверено вживую: создание → анонимный HTML 200 → `revoke` → 404; `list` владельца 200 и видит существующую ссылку; анонимный list → 401. Тесты плагина 15/15; метаданные RU/EN, иконка — `locale/*.json`, `icon.svg`; визуальная проверка кнопки в браузере — за владельцем.
- Откат: `plugin_manager remove_bundle @stratum/public-session-link` или отключить + обновить страницу. Документация — `infra/dsh-public-session-link/README.md`, `docs/DETAIL.md`; журнал — `docs/history/2027-01-02-liveshare-public-snapshot.md` (раздел «Кнопка в DSH»).
