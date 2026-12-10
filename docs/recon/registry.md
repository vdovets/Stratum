# Реестр сущностей, 2026-12-06

> Снимок `СВЕРКА-1`. Источник истины — рантайм (S1). Каждая строка — одна сущность
> с каноническим ID; символы по источникам — в `matrix.md`, расхождения — в `gaps.md`.

## Стеки

| ID | Имя | Что | Статус |
|---|---|---|---|
| ST-01 | `infra` | NPM + autoheal | ✅ |
| ST-02 | `monitor` | Kuma + Dozzle | ✅ |
| ST-03 | `code` | VS Code Server | ✅ |
| ST-04 | `dsh` | агент DSH (web) | ✅ `rc.5-pwm` |
| ST-05 | `tgbridge` | Telegram-мост | ✅ |
| ST-06 | `stt` | Whisper ASR | ✅ digest v2.0.1 |
| ST-07 | `search` | SearXNG | ✅ digest 2026.11.30 |
| ST-08 | `search-mcp` | MCP-обёртка поиска | ✅ |
| ST-09 | `beszel` | мониторинг ресурсов | ✅ |
| ST-10 | `portal` | портал `core` | ✅ |
| ST-11 | `stub` | заглушки доменов | ✅ |
| ST-12 | `counter` | счётчик журнала | ✅ |
| ST-13 | `btc` | dashboard + TimescaleDB + collector | ✅ |
| ST-14 | `tgbridge-test` | второй экземпляр моста | ✅ стенд |
| ST-15 | `portainer` | Portainer CE (вне стеков) | ✅ |
| ST-16 | `stratum-mcp` | read-only MCP данных Stratum (perplexity, dsh) | ✅ стек 15, 2026-12-07 |
| ST-18 | `plane` | стенд задач: Plane CE (web/api/MCP) | ✅ стек 17, HTTPS 2026-12-08 |
| ST-19 | `plane-hook` | приёмник вебхуков Plane → тема Telegram | ✅ стек 18, 2026-12-09 |
| ST-20 | `spiral-site` | публичная витрина Spiral Stratum | ✅ стек 19, HTTPS 200, 2026-12-09 |

## Домены и маршруты

| ID | Домен | Куда | Статус |
|---|---|---|---|
| DM-01 | `nginx.offlinenet.io` | NPM | ✅ |
| DM-02 | `infra.offlinenet.io` | Portainer | ✅ |
| DM-03 | `status.offlinenet.io` | Kuma | ✅ |
| DM-04 | `core.offlinenet.io` | портал | ✅ карта исправлена 2026-12-03 |
| DM-05 | `logs.offlinenet.io` | Dozzle | ✅ |
| DM-06 | `code.offlinenet.io` | Code Server | ✅ |
| DM-07 | `agents.offlinenet.io` | DSH web | ✅ |
| DM-08 | `beszel.offlinenet.io` | Beszel | ✅ |
| DM-09 | `searxng.offlinenet.io` | SearXNG | ✅ |
| DM-10 | `btc.offlinenet.io` | BTC dashboard | ✅ |
| DM-11 | `counter.offlinenet.io` | счётчик | ✅ |
| DM-12 | `stratum.is` | заглушка, HTTPS (и `www`) | ✅ |
| DM-13 | `stratumuniverse.com` | заглушка, HTTPS | ✅ |
| DM-14 | `stratumworld.com` | заглушка, HTTPS | ✅ |
| DM-15 | `mcp.offlinenet.io` | stratum-mcp (MCP-коннектор) | ✅ NPM host 15, сертификат 17 |
| DM-16 | `plane.offlinenet.io` | Plane CE (стенд) | ✅ NPM host 17, серт 18 до 2027-03-08 |
| DM-17 | `onestratum.com` | главный домен проекта Stratum One | ➖ куплен 09.12; A → 95.163.244.138 (хостинг reg.ru), маршрут не настроен |
| DM-18 | `onestratum.ru` | RU-витрина | ➖ куплен 09.12; DNS пока не отвечает (куплен 09.12) — маршрут позже |
| DM-19 | `onestratum.tech` | журнал/бортжурнал | ➖ куплен 09.12; A → 95.163.244.138, маршрут не настроен |
| DM-20 | `onestratum.pro` | защита марки | ➖ куплен 09.12; A → 95.163.244.138 |
| DM-21 | `onestratum.net` | защита марки | ➖ куплен 09.12; A → 95.163.244.138 |
| DM-22 | `onestratum.org` | защита марки | ➖ куплен 09.12; A → 95.163.244.138 |
| DM-23 | `onestratum.io` | защита марки | ➖ куплен 09.12; A → 95.163.244.138 |
| DM-24 | `onestratum.space` | запасной публичный | ➖ куплен 09.12; A → 95.163.244.138 |
| DM-26 | `stratumtasks.com` | второе написание, защита | ➖ куплен 09.12; A/AAAA → хостинг reg.ru |
| DM-27 | `stratumtasks.ru` | второе написание, защита | ➖ куплен 09.12; DNS не отвечает |
| DM-28 | `one.stratum.is` | вход в Stratum One (витрина-заглушка) | ✅ NPM host 18, серт 19, HTTPS 200 |
| DM-29 | `docs.stratum.is` | документация (портал) | ✅ NPM host 19, серт 19, HTTPS 200 |
| DM-30 | `api.stratum.is` | MCP-мост stratum-mcp | ✅ NPM host 21, серт 19, `/healthz` 200 (0.2.0) |
| DM-31 | `ai.stratum.is` | ИИ-сервисы (заглушка до появления) | ✅ NPM host 20, серт 19, HTTPS 200 |
| DM-32 | `spiral.stratum.is` | сайт Spiral Stratum | ✅ NPM host 22 → spiral-site:80, серт 20, HTTPS 200 |
| DM-33 | `bot.spiral.stratum.is` | бот Spiral | ⏳ запись `bot.spiral` есть; маршрута и сертификата пока нет |

## Сертификаты

| ID | Имя | Хост | Статус |
|---|---|---|---|
| CR-01 | `npm-1` | nginx | ✅ |
| CR-02 | `npm-2` | infra | ✅ |
| CR-03 | `npm-3` | status | ✅ |
| CR-04 | `npm-4` | core | ✅ |
| CR-05 | `npm-5` | code | ✅ |
| CR-06 | `npm-6` | agents | ✅ |
| CR-07 | `npm-8` | beszel | ✅ |
| CR-08 | `npm-9` | logs | ✅ |
| CR-09 | `npm-10` | stratum.is, www | ✅ |
| CR-10 | `npm-12` | searxng | ✅ |
| CR-11 | `npm-13` | btc | ✅ в `inventory.md` |
| CR-12 | `npm-14` | counter | ✅ |
| CR-13 | `npm-15` | stratumuniverse.com, www | ✅ |
| CR-14 | `npm-16` | stratumworld.com, www | ✅ |
| CR-15 | `npm-17` | mcp.offlinenet.io | ✅ до 2027-03-06 |
| CR-16 | `npm-18` | plane.offlinenet.io | ✅ до 2027-03-08, выпущен 08.12 |
| CR-17 | `npm-19` | one/docs/api/ai.stratum.is | ✅ до 2027-03-09, выпущен 09.12 |
| CR-18 | `npm-20` | spiral.stratum.is | ✅ до 2027-03-09, выпущен 09.12 |

Пропущены номера 7 и 11 — удалённые сертификаты, в живых каталогах отсутствуют.

## Таймеры и бэкапы

| ID | Имя | Расписание | Статус |
|---|---|---|---|
| TM-01 | `stratum-backup.timer` | 03:30, restic | ✅ |
| TM-02 | `btc-db-dump.timer` | 03:10, `pg_dump -Fc` | ✅ |
| TM-03 | `geoip-update.timer` | 1-е число месяца | ✅ inventory + runbook |
| TM-04 | `stratum-antivirus-reminder.timer` | ежедневно 09:00 CET (10:00 МСК), пинг Kuma id 20 | ✅ 06.12, `docs/kuma-antivirus.md` |
| TM-05 | `stratum-token-rotation.timer` | ежедневно 04:20 CET (05:20 МСК), ротация токенов моста с окном; пинг Kuma id 22 на любом исходе | ✅ 08.12: таймер `enabled/active`, dry-run чистый; 09.12: монитор 22 и секрет на хосте, ручной пинг 200; `docs/stratum-mcp-tokens.md`, `docs/kuma-rotation.md` |
| BK-01 | офсайт на Яндекс Диск | после restic | ✅ |

## Данные и тома

| ID | Имя | Что | Статус |
|---|---|---|---|
| DT-01 | `btc-db` | TimescaleDB (klines, funding, OI) | ✅ |
| DT-02 | `counter.db` | SQLite счётчика | ✅ restore проверен 2026-12-03 |
| DT-04 | `portainer_data` | том Portainer | ✅ |
| DT-05 | `search_cache` | кеш SearXNG | ✅ именованный том; безымянные удалены |
| DT-06 | `/opt/stacks/stratum-mcp/data/audit.jsonl` | журнал аудита моста (без содержимого запросов) | ✅ в restic; 08.12 восстановлен, контракт полей сверен |
| DT-07 | `/srv/stratum/volume/projects/crypto/data/research` | research-заметки (`/inbox`), в git не попадают | ➖ заметок ещё нет: проверять нечего; широкий путь в снапшоте проверяется скриптом |
| DT-08 | `plane_pgdata` | Postgres Plane (задачи, проекты) (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-09 | `plane_redisdata` | Redis Plane (кеш, очереди) (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-10 | `plane_rabbitmq_data` | RabbitMQ Plane (очереди воркеров) (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-11 | `plane_uploads` | вложения задач Plane (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-12 | `plane_logs_api` | логи api (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-13 | `plane_logs_worker` | логи worker (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-14 | `plane_logs_beat-worker` | логи beat-worker (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-15 | `plane_logs_migrator` | логи migrator (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-16 | `plane_proxy_config` | конфиги прокси Plane (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-17 | `plane_proxy_data` | данные прокси Plane (сертификаты внутри стека) (стек `plane`, ST-18) | ✅ в restic-снапшоте |
| DT-18 | «анонимный» том MinIO стека `plane` — `172ff71ac8cf…d3c0` | вложения задач; Docker выдал имя хешем (compose без имени тома), переименовать нельзя — поэтому номер по хешу | ✅ используется `plane-plane-minio-1`; второй безымянный том 09.12 удалён как неиспользуемый |

## Сети

| ID | Имя | Статус |
|---|---|---|
| NW-01 | `proxy_net` | ✅ |
| NW-02 | `btc_btc_internal` | ✅ |
| NW-03 | `plane_default` | ✅ сеть стека `plane` (ST-18) и `plane-hook` (ST-19) |

## Бот

Код — `projects/tgbridge/src/` (перенесён из `infra/tgbridge/`).

| ID | Группа | Команд | Статус |
|---|---|---|---|
| BT-01 | Проект | 22 | ✅ |
| BT-02 | ИИ | 12 | ✅ |
| BT-03 | Сервер | 12 | ✅ |
| BT-04 | 360 | 5 | ✅ |
| BT-05 | Справка | 2 | ✅ |
| BT-06 | Прочее | 7 | ✅ |
| BT-08 | Теги | 7 | ✅ 1.18.0: `/tag`, `/untag`, `/tags`, `/find`, `/tag_grant`, `/tag_revoke`, `/tag_access` |
| BT-07 | HTTP-приёмник `:8098` | — (маршруты, не команды) | ✅ 11 маршрутов: старые `/health`, `/question`, `/approval`, `/notify`, `/alert`; с 1.17.0 — 5 `/tags*`; с 1.18.0 — `GET /tags/export` (read-only, без Bearer) |
| **итого** | | **67 команд** | 1.20.0 в проде с 2026-12-09 (группы по областям + инструменты Telegram); + 11 маршрутов BT-07 |

## Портал

| ID | Страница | Что | Статус |
|---|---|---|---|
| PR-01 | `/` | панель | ✅ |
| PR-02 | `/bot.html` | 66 команд с 1.17.0 (группа «Теги» в сборщике; до фикса страница показывала 60) | ✅ |
| PR-03 | `/map.html` | карта бота, прогресс тестов | ✅ |
| PR-04 | `/guide.html` | инструкция | ✅ |
| PR-05 | `/code.html` | код бота | ✅ |
| PR-06 | `/resources.html` | кабинеты, домены, стеки | ✅ |
| PR-07 | `/infra.html` | схема | ✅ |
| PR-08 | `/incidents.html` | инциденты | ✅ |
| PR-09 | `/journal-tests.html` | тесты журнала | ✅ |
| PR-10 | `/security-tests.html` | тесты доступа | ✅ |
| PR-11 | `/server-tests.html` | тесты сервера | ✅ |
| PR-12 | `/journal-findings.html` | находки журнала | ✅ |
| PR-13 | `/recon.html` | сверка: реестр, матрица, пробелы | ✅ |
| PR-14 | `/dns.html` | DNS-карта | ✅ |
| PR-15 | `/payments.html` | продления и деньги | ✅ |
| PR-16 | `/recovery.html` | восстановление | ✅ |
| PR-17 | `/sitemap.html` | карта портала и версия | ✅ |
| PR-18 | `/recipes.html` | рецепты для /ask | ✅ |
| PR-19 | `/dsh.html` | возможности агента | ✅ |
| PR-20 | `/models.html` | ИИ-модели | ✅ |
| PR-21 | `/repositories.html` | наши репозитории | ✅ |
| PR-22 | `/control.html` | контроль и аудит DSH | ✅ |
| PR-23 | `/plugins.html` | наши плагины | ✅ |
| PR-24 | `/mobile.html` | с телефона, вход и PWA | ✅ |
| PR-25 | `/documents.html` | индекс документов (121 файл) | ✅ |
| PR-26 | `/security.html` | безопасность: доступы, 2FA, правила | ✅ |
| PR-27 | `/monitoring.html` | мониторинг: снимок Kuma, Beszel, алерты | ✅ |
| PR-28 | `/backup.html` | бэкапы: расписание и проверки | ✅ |
| PR-29 | `/backlog.html` | бэклог: долги и очередь | ✅ |
| PR-30 | `/sessions.html` | параллельные сессии: активные и журнал | ✅ |
| PR-31 | `/polygon.html` | полигон tgbridge (стенд) | ✅ |
| PR-32 | `/crypto.html` | BTC-проект | ✅ |
| PR-33 | `/journal.html` | журнал offlinenet.tech | ✅ |
| PR-34 | `/second-opinion.html` | второе мнение: сценарии и границы | ✅ выложено 2026-12-07, commit 6acee9f |
| PR-35 | `/mcp.html` | мост Stratum: данные проекта по MCP для Perplexity и агента | ✅ выложено 2026-12-08 23:38 МСК, портал 1.5.0 |
| PR-36 | `/claims.html` | сессии и претензии: кто в работе, занятые версии и T-ID | ✅ выложено 2026-12-09 00:41 МСК, портал 1.6.0 |
| PR-37 | `/tags.html` | теги: облако, фильтры, темы и сниппеты, аудит; единственная страница с JS (данные `/tags/export` раз в минуту) | ✅ выложена 2026-12-08 21:19 UTC, nginx портала ходит в `tgbridge:8098` |
| PR-38 | `/github.html` | GitHub: что происходит само, правила из реестра, сценарии и действия владельца | ✅ выложено 2026-12-09 02:16 МСК, портал 1.7.0 |
| PR-39 | `/improvements.html` | улучшения: что ждёт решения и история изменений (дата, область, статус) | ✅ выложено 2026-12-09 02:29 МСК, портал 1.8.0 |
| PR-40 | `/portal-loop.html` | портал-цикл: состояние, решения, улучшения, модель | ⏳ 2026-12-09: собрана, 1.11.0, ждёт деплоя |
| PR-41 | `/spiral.html` | спираль: стадия, три стража, журнал инцидентов, Виток, решения | ⏳ 2026-12-09: собрана, 1.11.0, ждёт деплоя |
| PR-42 | `/agent.html` | агент: контур Plane-пульт, git-ДНК, DSH-руки, Спираль, портал; контракт, AI, имена | ⏳ 2026-12-09: собрана, 1.11.0, ждёт деплоя |
| PR-43 | `manifest.html` | Манифест Stratum One (с 1.13.0 — группа меню «Stratum One», раньше отдельная группа «Манифест»), источник `docs/manifest.md` | ✅ 2026-12-09: портал 1.12.0; 10.12 — группа сменилась (1.13.0) |
| PR-44 | `mysli.html` | «Мысли» — раздел владельца; снят с портала 2026-12-10 | ⛔ снята 1.13.0: раздел уезжает в Журнал (`docs/prompts/journal-mysli-1.md`), документ `docs/mysli.md` остаётся |
| PR-45 | `/one.html` | «Карта» Stratum One: схема проекта, пространства DSH=Plane, «где что видно» (из `docs/planedhs.md` §1–2) | ⏳ 2026-12-10: собрана, 1.13.0, ждёт мержа и деплоя |
| PR-46 | `/one-engine.html` | «Движок»: правила синхронизации в три стороны, архив с окном 5 минут, шина событий (из `docs/planedhs.md` §3, §9, §10) | ⏳ 2026-12-10: собрана, 1.13.0, ждёт мержа и деплоя |
| PR-47 | `/one-road.html` | «Дорога»: фазы 0–6 и вопросы владельцу (из `docs/planedhs.md` §6–7) | ⏳ 2026-12-10: собрана, 1.13.0, ждёт мержа и деплоя |

## Документы

| ID | Документ | Роль | Статус |
|---|---|---|---|
| DC-01 | `inventory.md` | инвентарь | ✅ 14 стеков, 18 мониторов, btc на месте |
| DC-02 | `architecture-map.md` | карта | ✅ переписана 2026-12-03 |
| DC-03 | `handover.md` | передача | ✅ 14 стеков |
| DC-04 | `portal-map.md` | правила портала | ✅ 24 страницы из 24 |
| DC-05 | `telegram-bridge.md` | мост | ✅ 67 команд совпадают с кодом |
| DC-06 | `runbook.md`, `access.md`, `security.md` | эксплуатация | ✅ |
| DC-07 | `decisions/0001–0017` | ADR | ✅ 0017 — модель тегов tgbridge |
| DC-08 | `docs/server.md`, `docs/ops-runner.md` | хост | ✅ дата 2026-12-03 |
| DC-09 | `docs/agent-bots-research.md` | обзор ботов для агентов | ✅ 2026-12-04 |
| DC-10 | `docs/reports/2026-12-05-plugin-vet-notezh.md` | отчёт автору `dsh-plugin-vetting` | ✅ отправлен 05.12, комментарий к PR #8 |
| DC-11 | `github-rules.md` | правила GitHub: ruleset, PR, мерж | ✅ 2026-12-06 |
| DC-12 | `dns-map.md` | DNS-зона | ✅ 48 записей, 12 резервных имён |
| DC-13 | `payments.md` + `payments.json` | продления | ✅ 8 обязательств, даты ждут владельца |
| DC-14 | `recovery.md` | восстановление | ✅ шаги, restic, RTO |
| DC-15 | `recipes.json` | рецепты /ask | ✅ RC-01…RC-10 |
| DC-16 | `portal/dsh.md` | страница DSH | ✅ |
| DC-17 | `portal/models.md` | страница моделей | ✅ |
| DC-18 | `repositories.md` | реестр репозиториев | ✅ 2026-12-06 |
| DC-19 | `push.md` | уведомления агента на телефон (push) | ✅ включён 06.12, `@stratum/push` 0.1.0 |
| DC-21 | `prompts/portal-ui-sweep.md` | промт сплошного среза портала | ✅ порог P1/P2/P3, две сессии, формат находок |
| DC-22 | `triplex.md` | ТЗ триплекса: веб, PWA, Telegram — карта синхронизации, требования, этапы | ✅ утверждено 07.12; этапы 0–1 выложены |
| DC-20 | `skills.md` | скиллы проекта (`.agents/skills`) | ✅ 10 скиллов (goal-plan, spiral, preflight, plugin-audit, recon, deploy-check, code-review, second-opinion, ui-review, tags), провайдер `skill-filesystem` включён 06.12 |
| DC-23 | `stratum-mcp.md` | read-only MCP-мост: сервер, бандл, модули, second-opinion | ✅ развёрнут 2026-12-07, стек 15 |
| DC-24 | `share-sheet-ios.md` | iPhone: Share Sheet и штатное «копировать ссылку» → `/inbox` | ✅ 2026-12-07 |
| DC-25 | `brand.md` | бренд: пиктограмма, favicon/PWA, где стоит и что осталось | ✅ выложено 2026-12-07: вкладки портала, журнала, BTC, заглушки, DSH |
| DC-26 | `branch-guard.md` | проверка ветки: версия выше `main` и не занята, T-ID, числа, свежесть базы | ✅ 2026-12-07: скрипт + preflight `3e` + CI-job `versions` |
| DC-27 | `prompts/branch-version-guard.md` | промт сессии защиты версий и ID | ✅ выполнен 07.12, результат — DC-26 |
| DC-28 | `reports/2026-12-07-parallel-sessions-picture.md` | полная картина параллельных сессий 3–4: аудит, инциденты, PR, деревья | ✅ 2026-12-07: 10 классов поломок, причины, ответ на «так ли понимаю» |
| DC-29 | `prompts/parallel-sessions-hardening.md` | ТЗ: аллокация чисел, порядок мержа, уборка, один писатель `active.md` | ✅ 2026-12-07: P0 владельцу + P1/P2 сессиям |
| DC-30 | `plan-and-goal.md` | цель и план сессии, «простыми словами», регламентные сессии и очередь долгов | ✅ 2026-12-07: правило в `AGENTS.md`, скилл `goal-plan`, 4 задачи на `new_once`, свод долгов вс 20:00 |
| DC-31 | `alice-yandex360.md` | Алиса в Яндекс 360 для бизнеса: тарифы, лимиты, интеграции, навыки, промты, сценарии для контура | ✅ 2026-12-08: проверено MCP-администрированием (состав орг) и справкой Яндекса |
| DC-32 | `n8n.md` | n8n в контуре: место — вход внешних событий, цена, риски, триггеры, порядок пилота | ✅ 2026-12-08: идея на будущее, не включено |
| DC-33 | `tags.md` | теги tgbridge: модель, права, авто-теги, аудит, индекс, API, лимиты, откат, окно тегов (Telegram/портал/веб) | ✅ 2026-12-08: 1.18.0 — окно, `/find`, `/tags/export`, портал, плагин `@stratum/tags`; ADR 0017 |
| DC-34 | `stratum-mcp-tokens.md` | токены моста: выдача, окно ротации, расписание, шаги владельца, откат | ✅ 2026-12-08: код и таймер готовы, установка ждёт «да» |
| DC-35 | `reports/2026-12-09-parallel-metrics.md` | измерения параллельной работы: PR→мерж, rebase, деревья/ветки, висящие PR | ✅ 2026-12-09: снимок и сравнение с «до» |
| DC-36 | `kuma-rotation.md` | Kuma-монитор ротации токенов: push из скрипта, порядок выката, проверка, откат | ✅ 09.12: установлено — монитор id 22, секрет 600, ручной пинг 200 |
| DC-37 | `github/loop.md` | GitHub-цикл: схема, симуляция, авто-мерж, `pr-update-all`, ежедневный прогон и рекурсивные предложения | ✅ 2026-12-09: авто-мерж `feat/fix` с предохранителями, почта `github@`, цикл 09:30 |
| DC-38 | `self-improvement.md` | самосовершенствование правил: практики, модель блока, симулятор, плагин/не плагин, план P1–P3 | ⏳ 2026-12-09: P1 утверждён и сделан (DC-39), P2 ждёт первого отчёта цикла |
| DC-39 | `rules/README.md` | реестр правил: `registry.json`, проверка `rules-check.mjs`, как добавить правило | ✅ 2026-12-09: 21 правило (11 GH, 8 script, 1 test, 1 manual), проверка в preflight |
| DC-40 | `github/portal.md` | страница «GitHub: правила и цикл»: шаги цикла, правила, 12 сценариев, действия владельца, откат | ✅ 2026-12-09: выложена в PR-38, портал 1.7.0 |
| DC-41 | `improvements.json` | реестр улучшений: идеи, решения, сделанное, статусы | ✅ 2026-12-09: выложен в PR-39, портал 1.8.0 |
| DC-42 | `recon/PORTAL-LOOP.md` | регламент «Портал-цикл»: фазы, модель, сценарии, реестр, почта, предохранители | ⏳ 2026-12-09: предложение; P1-черновик — DC-43…46, база — DC-47 |
| DC-43 | `recon/loop/CHARTER.md` | устав цикла: роль, что можно самому, что только владелец, анти-игра, память | ✅ 2026-12-09: черновик P1 |
| DC-44 | `recon/loop/PROMPT.md` | текст недельного задания: 8 фаз, команды, письмо, границы | ✅ 2026-12-09: черновик P1 |
| DC-45 | `recon/loop/model.md` | модель портала: источники → страницы → проверки, «что сломается, если» | ✅ 2026-12-09: 39 страниц, 9 сценариев |
| DC-46 | `recon/loop/state.json` | память цикла: база 09.12, решения (null), прогоны, запреты | ✅ 2026-12-09: база снята |
| DC-47 | `reports/portal-loop/2026-12-09-baseline.md` | базовый прогон: метрики и первая находка P-01 | ✅ 2026-12-09: журнал 1.4.0 против прода 1.8.0 |
| DC-48 | `reports/portal-loop/2026-12-09-run-1.md` | прогон 1: 14 расхождений Plane, причины, P-02 | ✅ 2026-12-09: ручной прогон, письма нет |
| DC-49 | `groups.md` | группы по проектам: `GROUPS`, маршрутизация тем, Community/папки руками, проверка, откат | ✅ 2026-12-09: tgbridge 1.19.0 (PR #307), T-214…T-219; с 1.20.0 в проде |
| DC-50 | `telegram-tools.md` | инструменты Telegram: ephemeral, реакции-статусы, цвета тем, инлайн, меню-кнопка, решение по Mini App, откат флагами | ✅ 2026-12-09: tgbridge 1.20.0 (PR #309), T-220…T-228; в проде с 00:14 UTC |
| DC-51 | `plane-sessions.md` | ТЗ «сессия ↔ задача Plane»: нумерация `Plane:(ND-123)`, жизненный цикл, комментарии-блоки, отдельное пространство, вопросы к владельцу | ✅ 2026-12-09: черновик согласован на обсуждение |
| DC-52 | `portal-pulse.md` | правило «пульс»: круг в шапке страницы, индексы (система → портал → страницы), контроль полноты, план выката | ✅ 2026-12-09: правило, выкат по шагам |
| DC-53 | `mail-routes.md` | справочник почты: адреса, алиасы, теги `[ALERT][kuma]`/`[GH]`/`[CORE]`, маршруты «откуда → куда» | ✅ 2026-12-09: тег `[ALERT][kuma]` проверен письмом |
| DC-54 | `planedhs.md` | концепция PlaneDHS: одно пространство, синхронизация в две стороны, дерево через `parent`, плагин вместо «Диспетчерской», дорожная карта из 7 фаз, риски | ✅ 2026-12-09: концепция и roadmap на согласовании |
| DC-55 | `reconnect.md` | связь веба/PWA после рестарта `dsh`: что установлено по коду, плагин `@stratum/reconnect`, починка мёртвого журнала, проверка и откат | ✅ 10.12: прогоны вкладки 09.12 и PWA 10.12 записаны, пример консоли со скриншотом в документе, тесты 19/19 |
| DC-56 | `prompts/bot-split-2.md` | промпт отдельной сессии: разделение бота на два контура (рабочий и алертный), третий резерв | ✅ 2026-12-09: готов к передаче |
| DC-57 | `spiral/README.md` + `charter.md` + `protocol.md` | Спираль: контур, три стража, протокол сессии, устав и конверт A/B/C | ⏳ 2026-12-09: P0, страница собрана, ждёт мержа и деплоя |
| DC-58 | `spiral/prompt.md` + `state.json` | задание Витока, память и стадия S0 | ⏳ 2026-12-09: Виток поставлен на 13.12 (калибровка), пульс — нет |
| DC-59 | `spiral/incidents/` + `toolbox.md` | журнал карточек инцидентов и экономика инструментов | ✅ 2026-12-09: схема, 4 карточки, таблица инструментов |
| DC-60 | `spiral-stratum.md` | Spiral Stratum: Plane-пульт, git-ДНК, DSH-руки, контракт полей, AI, имена, дорога | ✅ 2026-12-09: проект Plane создан, страница `/agent.html` собрана |
| DC-61 | `manifest.md` | манифест Stratum One: зачем, человек нового типа, принципы, границы; раздел «Слово владельца» | 📝 2026-12-09: черновик v1, ждёт согласования текста |
| DC-62 | `prompts/bot-workspaces-1.md` | промпт сессии: рабочие пространства и темы в боте — привязка темы к пространству, создание пространства командой, архив с окном 5 минут | ✅ 2026-12-10: готов к передаче |
| DC-63 | `prompts/journal-mysli-1.md` | промпт сессии: манифест и раздел «Мысли» в Журнале, убрать «Мысли» с портала | ✅ 2026-12-10: готов к передаче |
| DC-64 | `prompts/planedhs-next-1.md` | промпт следующей сессии проекта: меню «Stratum One» на портале, пространства Plane, проверка движка, расхождения | ✅ 2026-12-10: готов к передаче |
| DC-65 | `prompts/index.md` | указатель промптов сессий: что в каком файле и в каком порядке открывать | ✅ 2026-12-10 |
| DC-66 | `dsh-upstream/README.md` + `session-resync-issue.md` + `0001-expose-session-resync.patch` | долг DSH: `Session.resync()` в публичное лицо `ISession` — текст issue и проверенный патч против 0.2.2-rc.5 | ⏳ 2026-12-10: артефакт готов, отправка — за владельцем |

## Внешние сервисы

| ID | Сервис | Что | Статус |
|---|---|---|---|
| EX-01 | Яндекс 360 | почта, Диск, Календарь, Телемост | ✅ |
| EX-02 | Яндекс 360 Admin | организация, сотрудники | ✅ |
| EX-03 | reg.ru | DNS `offlinenet.io`, почта `alert@` | ✅ |
| EX-04 | Hostkey | VPS, снапшоты | ✅ |
| EX-05 | DeepSeek Platform | API-ключи | ✅ |
| EX-06 | GitHub | репозиторий | ✅ |
| EX-07 | Orangewebsite | домены `stratum.is`, `stratumuniverse/world` | ✅ DNS и HTTPS |
| EX-08 | Google AI Studio | ключ Gemini для агента и бота | ✅ `access.md`, env стеков `dsh` и `tgbridge` |
| EX-09 | Telegram | бот `@stratumagent_bot`, группа-форум, канал `@stratum_ai` | ✅ токен в `bridge.env`, темы = сессии |
| EX-10 | Telegram · Stratum One | канал `@mystratum`, группа `@onestratum` (публичные), боты `@onestratum_bot`, `@onestratum_alert_bot`, `@onestratum_agent_bot` | ➖ созданы 09.12 владельцем; боты не подключены к мосту (токены не заведены) |
| EX-11 | Telegram · Spiral | username `@spiral_stratum`, канал `@spiral_stratum_one`, группа `@spiral_stratum_my`; боты `@Spiral_stratum_bot`, `@Spiral_agent_bot`, `@Spiral_alert_bot`, `@Spiral_mini_bot` | ✅ все имена заняты 10–11.12 без Premium; боты не подключены, к Spiral — пауза |

## Плагины DSH (в составе ST-04)

| ID | Плагин | Версия | Что | Статус |
|---|---|---|---|---|
| PL-01 | `@deepseek-ai/dsh-experimental-plugin-market-bundle` | 0.2.2-rc.5 | витрина Discover, «Откройте для себя» | ✅ вкладка есть, индекс не добавлен |
| PL-02 | `@deepseek-ai/dsh-experimental-session-search` | 0.2.2-rc.5 | поиск по истории сессий | ✅ инструменты выданы |
| PL-03 | `@deepseek-ai/dsh-experimental-terminal-bundle` | 0.2.2-rc.5 | терминалы в сайдбаре | ✅ |
| PL-04 | `@deepseek-ai/dsh-experimental-tool-worktree` | 0.2.2-rc.5 | worktree на сессию | ✅ |
| PL-05 | `dsh-deeplink` | 0.7.0 | ссылки `?session=` | ✅ |
| PL-06 | `dsh-command-context` | 0.4.6 | команда `/context` | ✅ |
| PL-07 | `dsh-better-edit` | 1.4.0 | правки по хеш-якорям | ✅ на контроле |
| PL-08 | `dsh-plugin-vetting` | 0.5.6 | скан плагинов | ⚠️ установлен, `plugin_vet` падает на своей схеме (`noteZh` при `additionalProperties: false`; у автора issue #7 и PR #8, выпуска 0.5.7 пока нет) — обходной путь `scripts/plugin-audit.mjs` |
| PL-09 | `dsh-session-manager` | 0.7.13 | менеджер сессий | ⏸ не ставим: нет `dsh-client-ui-slots`, move через перезапись `cwd` |
| PL-10 | `@stratum/pwa-brand` | 0.1.0 | манифест «Стратум», иконки 192/512/maskable, apple-touch-icon, метка домашнего экрана | ✅ установлен 06.12, владелец проверил на iPhone |
| PL-11 | `@stratum/control` | 0.4.1 | панель «Диспетчерская», бюджеты, страж секретов, вопрос перед git reset/force/clean, суточный аудит | ✅ установлен, `link:/workspace/infra/dsh-control` |
| PL-12 | `@stratum/approval-telegram` | 0.3.0 | подтверждения DSH из Telegram и веба — гонка «кто первый», карточка в обоих местах | ✅ 0.3.0 установлена и активна 07.12 |
| PL-13 | `@stratum/push` | 0.1.0 | push на телефон без Telegram: `/sw.js`, VAPID, подписки, экран «Уведомления» | ✅ установлен 06.12, `link:/workspace/infra/dsh-push` |
| PL-14 | `@stratum/question-telegram` | 0.1.0 | вопросы `ask_user_question` в тему и в браузер одновременно, шаги 1-2-3, мультивыбор | ✅ установлен и активен 07.12, `link:/workspace/infra/questions-plugin` |
| PL-15 | `@stratum/tags` | 0.1.0 | окно тегов в вебе/PWA: слот шапки, облако/поиск/страницы тегов, запись через серверный прокси без токена в браузере | ✅ готово в `infra/dsh-tags`, установка — шаг деплоя 1.18.0 |
| PL-16 | `@stratum/reconnect` | 0.1.1 | сторож связи веба/PWA: форс новой генерации после сна вкладки/bfcache и застрявшего повтора, чип «переподключаюсь/восстановлена», починка мёртвого журнала (`openState: 'error'` → `Session.resync()`); страницу не перезагружает | ✅ 0.1.1 выложено 10.12 (PR #360, squash f34a1e8): `link:/workspace/infra/dsh-reconnect`, граф отдаёт бандл `rev def2d3761392` (17 840 байт) с `healJournals`; тесты 19/19; PWA-прогон 10.12 шёл на 0.1.0 — доказывает восстановление связи, не починку журнала |

## Рецепты (/ask)

Ответы, которые проверяются как объекты. Источник — `docs/recipes.json`;
каждая команда в рецепте должна быть в `BOT_COMMANDS` (`--static` это проверяет).

| ID | Вопрос | Объекты | Статус |
|---|---|---|---|
| RC-01 | новая тема в области Crypto project | BT-01, PR-03 | ✅ |
| RC-02 | привязать тему к идущей сессии | BT-01, PR-03 | ✅ |
| RC-03 | переименовать тему и сессию | BT-01 | ✅ |
| RC-04 | отвязать тему, не потеряв сессию | BT-01 | ✅ |
| RC-05 | понять, что сломалось | BT-03, PR-01 | ✅ |
| RC-06 | проверить бэкап | TM-01, BK-01 | ✅ |
| RC-07 | выложить бота после слияния | ST-05, BT-01 | ✅ |
| RC-08 | выложить портал | ST-10, PR-01 | ✅ |
| RC-09 | добавить новый домен | DM-01, CR-01 | ✅ |
| RC-10 | достать файл из бэкапа | TM-01, BK-01, DT-02 | ✅ |
