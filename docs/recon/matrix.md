# Матрица сверки, 2026-12-06

> `✅` есть и совпадает · `⚠️` есть, расходится · `❌` нет · `➖` неприменимо · `❓` не проверено.
> Источники: S1 рантайм · S2 бот · S3 журнал · S4 портал · S5 карта · S6 документация · S7 внешние.

## Стеки

| ID | S1 | S2 | S3 | S4 | S5 | S6 | S7 | Замечание |
|---|---|---|---|---|---|---|---|---|
| ST-01 `infra` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-02 `monitor` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-03 `code` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-04 `dsh` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-05 `tgbridge` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-06 `stt` | ✅ | ➖ | ➖ | ✅ | ✅ | ✅ | ➖ | digest v2.0.1 |
| ST-07 `search` | ✅ | ✅ | ➖ | ✅ | ✅ | ✅ | ➖ | `:latest` |
| ST-08 `search-mcp` | ✅ | ✅ | ➖ | ✅ | ✅ | ✅ | ➖ | |
| ST-09 `beszel` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-10 `portal` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-11 `stub` | ✅ | ➖ | ✅ | ➖ | ✅ | ✅ | ➖ | |
| ST-12 `counter` | ✅ | ➖ | ➖ | ✅ | ✅ | ✅ | ➖ | |
| ST-13 `btc` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-14 `tgbridge-test` | ✅ | ✅ | ➖ | ✅ | ✅ | ✅ | ➖ | стенд |
| ST-15 `portainer` | ✅ | ➖ | ✅ | ✅ | ✅ | ✅ | ➖ | |
| ST-16 `stratum-mcp` | ✅ | ➖ | ➖ | ✅ | ✅ | ✅ | ➖ | стек 15, healthz 200, 2026-12-07 |
| ST-18 `plane` | ✅ | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ | стек 17, HTTPS 200, 2026-12-08 |
| ST-19 `plane-hook` | ✅ | ➖ | ➖ | ➖ | ✅ | ✅ | ➖ | стек 18, health 200, доставка в тему идёт |
| ST-20 `spiral-site` | ✅ | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ | стек 19, HTTPS 200, 2026-12-09 |
| ST-21 `ollama` | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | стек 21, `bge-m3`; 13.12 лимиты `cpus: 4` и запрет свопа (`infra/ollama/README.md`) |
| ST-22 `school` | ✅ | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ | стек 22, HTTPS 401 (Access List 1), 2026-12-16 |
| ST-23 `x-ui` | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | стек 24, панель 2053 loopback, Xray 8443/REALITY, inbound id 1 (4 UUID), 17.12; с ноутбука/телефона ждёт владельца |
| ST-24 `xrdp` | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | хост-сервис; active/enabled, только 127.0.0.1:3389, ufw 3389 нет, 17.12 |
| ST-25 `ingress` | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | стек ingress; приёмник событий, 25.12 заведён по P-04 |
| ST-26 `liveshare-relay` | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | стек 25 Up, health ok v0.1.0 protocol 1, 2027-01-02; HTTPS ждёт DNS liveshare.offlinenet.io |

## Домены

| ID | S1 | S3 | S4 | S5 | S6 | Замечание |
|---|---|---|---|---|---|---|
| DM-01 `nginx` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-02 `infra` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-03 `status` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-04 `core` | ✅ | ➖ | ✅ | ✅ | ✅ | карта исправлена 2026-12-03 |
| DM-05 `logs` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-06 `code` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-07 `agents` | ✅ | ✅ | ✅ | ✅ | ✅ | |
| DM-08 `beszel` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-09 `searxng` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-10 `btc` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-11 `counter` | ✅ | ➖ | ✅ | ✅ | ✅ | |
| DM-12 `stratum.is` | ✅ | ✅ | ✅ | ✅ | ✅ | |
| DM-13 `stratumuniverse.com` | ✅ | ✅ | ✅ | ✅ | ✅ | HTTPS, `npm-15` |
| DM-14 `stratumworld.com` | ✅ | ✅ | ✅ | ✅ | ✅ | HTTPS, `npm-16` |
| DM-15 `mcp.offlinenet.io` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM host 15, cert 17 |
| DM-16 `plane` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM host 17, серт 18, HTTPS 200 |
| DM-17 `onestratum.com` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.com`, HTTPS после маршрута |
| DM-18 `onestratum.ru` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.ru`, HTTPS после маршрута |
| DM-19 `onestratum.tech` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.tech`, HTTPS после маршрута |
| DM-20 `onestratum.pro` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.pro`, HTTPS после маршрута |
| DM-21 `onestratum.net` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.net`, HTTPS после маршрута |
| DM-22 `onestratum.org` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.org`, HTTPS после маршрута |
| DM-23 `onestratum.io` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.io`, HTTPS после маршрута |
| DM-24 `onestratum.space` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts onestratum.space`, HTTPS после маршрута |
| DM-26 `stratumtasks.com` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts stratumtasks.com`, HTTPS после маршрута |
| DM-27 `stratumtasks.ru` | ✅ | ➖ | ➖ | ➖ | ✅ | домен куплен; проверка — `getent hosts stratumtasks.ru`, HTTPS после маршрута |
| DM-28 `one.stratum.is` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM 18, серт 19, HTTPS 200 |
| DM-29 `docs.stratum.is` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM 19, серт 19, HTTPS 200 |
| DM-30 `api.stratum.is` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM 21, `/healthz` 200 |
| DM-31 `ai.stratum.is` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM 20, серт 19, HTTPS 200 |
| DM-32 `spiral.stratum.is` | ✅ | ➖ | ➖ | ✅ | ✅ | NPM 22, серт 20, HTTPS 200 |
| DM-33 `bot.spiral.stratum.is` | ✅ | ➖ | ➖ | ➖ | ⏳ | запись `bot.spiral` есть; маршрут и серт позже |
| DM-34 `hooks.offlinenet.io` | ✅ | ➖ | ➖ | ➖ | ✅ | NPM-маршрут и серт npm-22 (25.12); приёмник `ingress` (ST-25) |
| DM-35 `ai-school.offlinenet.io` | ✅ | ➖ | ➖ | ✅ | ✅ | A→`82.23.177.216` (16.12); NPM 24, серт 23, Access List 1, HTTPS 401 |
| DM-36 `vpn.offlinenet.io` | ✅ | ➖ | ➖ | ➖ | ✅ | ⏸ waived владельцем 25.12: A→`82.23.177.216`; NPM/серта нет; Xray/3x-ui на 8443, панель loopback |
| DM-37 `desktop.offlinenet.io` | ✅ | ➖ | ➖ | ➖ | ✅ | A→`82.23.177.216` (16.12); NPM/серта нет; Guacamole не разворачивается до замера |
| DM-38 `liveshare.offlinenet.io` | ✅ | ➖ | ➖ | ➖ | ✅ | A→`82.23.177.216` (02.01); NPM 25, серт 26, HTTPS health ok; e2e проверен (owner+viewer; тестовая шара остановлена) |

## Сертификаты

| ID | S1 NPM | S6 инвентарь | Замечание |
|---|---|---|---|
| CR-01 `npm-1` | ✅ | ✅ | nginx · до 2027-02-25 |
| CR-02 `npm-2` | ✅ | ✅ | infra · до 2027-02-25 |
| CR-03 `npm-3` | ✅ | ✅ | status · до 2027-02-25 |
| CR-04 `npm-4` | ✅ | ✅ | core · до 2027-02-25 |
| CR-05 `npm-5` | ✅ | ✅ | code · до 2027-02-25 |
| CR-06 `npm-6` | ✅ | ✅ | agents · до 2027-02-26 |
| CR-07 `npm-8` | ✅ | ✅ | beszel · до 2027-02-27 |
| CR-08 `npm-9` | ✅ | ✅ | logs · до 2027-02-27 |
| CR-09 `npm-10` | ✅ | ✅ | stratum.is · до 2027-02-27 |
| CR-10 `npm-12` | ✅ | ✅ | searxng · до 2027-02-28 |
| CR-11 `npm-13` | ✅ | ✅ | btc · до 2027-02-28 |
| CR-12 `npm-14` | ✅ | ✅ | counter · до 2027-03-02 |
| CR-13 `npm-15` | ✅ | ✅ | universe · до 2027-03-03 |
| CR-14 `npm-16` | ✅ | ✅ | world · до 2027-03-03 |
| CR-15 `npm-17` | ✅ | ✅ | mcp · до 2027-03-06 |
| CR-16 `npm-18` | ✅ | ✅ | plane · до 2027-03-08 |
| CR-17 `npm-19` | ✅ | ✅ | четыре имени | выпущен 09.12, до 2027-03-09 |
| CR-18 `npm-20` | ✅ | ✅ | spiral.stratum.is | выпущен 09.12, до 2027-03-09 |
| CR-19 `npm-22` | ✅ | ✅ | hooks.offlinenet.io | NPM host 23 (ingress, ST-25), 25.12 |
| CR-20 `npm-23` | ✅ | ✅ | ai-school.offlinenet.io | NPM host 24 (school, ST-22), 25.12 |

Автопродление Let's Encrypt включено; Kuma предупреждает за 21 день.

## Таймеры, данные, сети

| ID | S1 | S6 | Замечание |
|---|---|---|---|
| TM-01 `stratum-backup` | ✅ | ✅ | |
| TM-02 `btc-db-dump` | ✅ | ✅ | |
| TM-03 `geoip-update` | ✅ | ✅ | описан в inventory и runbook |
| TM-04 `stratum-antivirus-reminder` | ✅ | ✅ | ежедневно 09:00 CET, пинг Kuma id 20 |
| TM-05 `stratum-token-rotation` | ✅ | ✅ | 08.12: таймер `enabled/active`, dry-run чистый; 09.12: монитор Kuma id 22 и секрет на хосте, ручной пинг 200 (`docs/kuma-rotation.md`) |
| TM-06 `plane-engine` | ❌ | ✅ | 13.12: файлы готовы (`infra/plane/engine/`), таймер ждёт «да» владельца (SES-5) |
| BK-01 офсайт на Диск | ✅ | ✅ | 13.12: частями по 250 МБ + манифест, 7 комплектов; проверка `--verify` |
| TM-07 `backup-freshness` | ✅ | ✅ | 13.12: `max()` по снимкам, порог 36 ч, push в Kuma «Свежесть бэкапа», 10 тестов |
| TM-08 `memory-search` | ✅ | ✅ | 13.12: таймер установлен и отработал ночь; `*.partial` + монитор 29 — в PR, таймаут 6 ч — после мержа |
| TM-09 `backup-drift` | ❓ | 🕓 | 13.12: файлы и монитор 30 готовы; таймер устанавливается после мержа |
| TM-10 `memory-freshness` | ✅ | ✅ | 15.12: монитор 31 UP (age-17h), таймер enabled/active, ручной прогон up; 8 тестов |
| TM-11 `token-tweaks-ab-remind` | 🕓 | 🕓 | 2026-12-16: скрипт/тест/юниты напоминания A/B готовы; установка после «да» |
| DT-01 `btc-db` | ✅ | ✅ | описана в карте |
| DT-02 `counter.db` | ✅ | ✅ | restore проверен 2026-12-03 |
| DT-04 `portainer_data` | ✅ | ✅ | |
| DT-05 `search_cache` | ✅ | ✅ | именованный том; безымянные удалены |
| DT-06 `stratum-mcp/data` | ✅ | ✅ | аудит в restic, восстановление проверено 08.12 (19 строк) |
| DT-07 `crypto/data/research` | ➖ | ✅ | заметок ещё нет — восстановление не проверялось; широкий путь `/srv/stratum/volume` проверяется скриптом |
| DT-08 `plane_pgdata` | ✅ | ✅ | тома стека `plane` в restic; восстановление не проверялось отдельно |
| DT-09 `plane_redisdata` | ✅ | ✅ |  |
| DT-10 `plane_rabbitmq_data` | ✅ | ✅ |  |
| DT-11 `plane_uploads` | ➖ | ✅ | вложения задач: восстановление не проверялось |
| DT-12 `plane_logs_api` | ✅ | ✅ | логи, ценности не несут |
| DT-13 `plane_logs_worker` | ✅ | ✅ |  |
| DT-14 `plane_logs_beat-worker` | ✅ | ✅ |  |
| DT-15 `plane_logs_migrator` | ✅ | ✅ |  |
| DT-16 `plane_proxy_config` | ✅ | ✅ |  |
| DT-17 `plane_proxy_data` | ✅ | ✅ |  |
| DT-18 MinIO стека `plane` | ➖ | ✅ | имя задаёт Docker; том держит вложения и используется контейнером |
| DT-19 `ollama_ollama-models` | ✅ | ✅ | модели Ollama (ST-21), 25.12 по P-04 |
| NW-01 `proxy_net` | ✅ | ✅ | |
| NW-02 `btc_btc_internal` | ✅ | ✅ |
| NW-03 `plane_default` | ✅ | ✅ | сеть стека `plane` и приёмника `plane-hook` | |
| NW-04 `ollama_default` | ✅ | ✅ | сеть стека `ollama` (ST-21), 25.12 |
| NW-05 `x-ui_xui_net` | ✅ | ✅ | сеть стека `x-ui` (ST-23), 25.12 |

## Бот

| ID | S2 код | S3 журнал | S4 портал | S6 доки | Итог |
|---|---|---|---|---|---|
| BT-01 Проект (23) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-02 ИИ (13) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-03 Сервер (12) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-04 360 (5) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-05 Справка (2) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-06 Прочее (7) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-08 Теги (7) | ✅ | ✅ | ✅ | ✅ | ✅ |
| BT-07 HTTP-приёмник :8098 (5 старых + 5 `/tags*` + `/tags/export` + `/registry.json` + 3 `/inventory*`) | ✅ | ✅ | ✅ | ✅ | ✅ |

Сходится всё: `BOT_COMMANDS` = таблица в `telegram-bridge.md` = `bot.html` = 69 команд
(1.8.0 — `/archive_sync`, 1.12.0 — `/plan`, 1.14.0 — `/topics` и `/dashboard`, 1.15.0 — `/inbox`,
1.18.0 — `/find`, 1.26.0 — `/registry`).
BT-07 — HTTP-приёмник `:8098`: 15 маршрутов (5 старых + 5 `/tags*` в 1.17.0 +
`GET /tags/export` в 1.18.0 + `GET /registry.json` в 1.32.0 + 3 `/inventory/*` в 1.33.2),
в сумму команд не входит, проверяется отдельно.
1.20.0 в проде с 2026-12-09 00:14 UTC (67 команд, группы по областям + инструменты
Telegram, 46 страниц портала — 1.13.0).

## Портал

| ID | S1 развёрнуто | S6 `portal-map.md` | Итог |
|---|---|---|---|
| PR-01 `/` | ✅ | ✅ | ✅ |
| PR-02 `/bot.html` | ✅ | ✅ | ✅ |
| PR-03 `/map.html` | ✅ | ✅ | ✅ |
| PR-04 `/guide.html` | ✅ | ✅ | ✅ |
| PR-05 `/code.html` | ✅ | ✅ | ✅ |
| PR-06 `/resources.html` | ✅ | ✅ | ✅ |
| PR-07 `/infra.html` | ✅ | ✅ | ✅ |
| PR-08 `/incidents.html` | ✅ | ✅ | ✅ |
| PR-09 `/journal-tests.html` | ✅ | ✅ | ✅ |
| PR-10 `/security-tests.html` | ✅ | ✅ | ✅ |
| PR-11 `/server-tests.html` | ✅ | ✅ | ✅ |
| PR-12 `/journal-findings.html` | ✅ | ✅ | ✅ |
| PR-13 `/recon.html` | ✅ | ✅ | ✅ |
| PR-14 `/dns.html` | ✅ | ✅ | ✅ |
| PR-15 `/payments.html` | ✅ | ✅ | ✅ |
| PR-16 `/recovery.html` | ✅ | ✅ | ✅ |
| PR-17 `/sitemap.html` | ✅ | ✅ | ✅ |
| PR-18 `/recipes.html` | ✅ | ✅ | ✅ |
| PR-19 `/dsh.html` | ✅ | ✅ | ✅ |
| PR-20 `/models.html` | ✅ | ✅ | ✅ |
| PR-21 `/repositories.html` | ✅ | ✅ | ✅ |
| PR-22 `/control.html` | ✅ | ✅ | ✅ |
| PR-23 `/plugins.html` | ✅ | ✅ | ✅ |
| PR-24 `/mobile.html` | ✅ | ✅ | ✅ |
| PR-25 `/documents.html` | ✅ | ✅ | ✅ |
| PR-26 `/security.html` | ✅ | ✅ | ✅ |
| PR-27 `/monitoring.html` | ✅ | ✅ | ✅ |
| PR-28 `/backup.html` | ✅ | ✅ | ✅ |
| PR-29 `/backlog.html` | ✅ | ✅ | ✅ |
| PR-30 `/sessions.html` | ✅ | ✅ | ✅ |
| PR-31 `/polygon.html` | ✅ | ✅ | ✅ |
| PR-32 `/crypto.html` | ✅ | ✅ | ✅ |
| PR-33 `/journal.html` | ✅ | ✅ | ✅ |
| PR-34 `/second-opinion.html` | ✅ | ✅ | ✅ | выложено 2026-12-07, 34 страницы |
| PR-35 `/mcp.html` | ✅ | ➖ | ✅ | ➖ | ➖ | ✅ | ➖ | выложена 08.12 23:38 МСК, 35 страниц, v1.5.0 |
| PR-36 `/claims.html` | ✅ | ✅ | ✅ | слито в `/sessions.html` (PR-37), переход сохранён |
| PR-37 `/tags.html` | ✅ | ✅ | ✅ | 1.18.0 выложена 2026-12-08 21:19 UTC: страница с JS, данные `/tags/export` раз в минуту; с 15.12 JS также у `/inventory.html` (PR-69) |
| PR-38 `/github.html` | ✅ | ✅ | ✅ | выложено 2026-12-09 02:16 МСК, 38 страниц, v1.7.0 |
| PR-39 `/improvements.html` | ✅ | ✅ | ✅ | выложено 2026-12-09 02:29 МСК, 39 страниц, v1.8.0 |
| PR-40 `/portal-loop.html` | ✅ | ✅ | ✅ | выложено 2026-12-09 (1.12.0), 13 985 байт |
| PR-41 `/spiral.html` | ✅ | ✅ | ✅ | выложено 2026-12-09 (1.12.0), 27 817 байт; панель модулей и событий — в 1.27.0, выкладка ждёт «да» |
| PR-42 `/agent.html` | ✅ | ✅ | ✅ | выложено 2026-12-09 (1.12.0), 31 122 байт |
| PR-43 `manifest.html` | ✅ | ✅ | ✅ | 200, текст владельца; с 1.13.0 — в группе «Stratum One» |
| PR-44 `mysli.html` | ❌ | ➖ | снята 2026-12-11: файл удалён из прода, 46 страниц |
| PR-45 `/one.html` | ✅ | ✅ | выложено 2026-12-11, портал 1.13.0 (`c7bedf3`) |
| PR-46 `/one-engine.html` | ✅ | ✅ | выложено 2026-12-11, портал 1.13.0 |
| PR-47 `/one-road.html` | ✅ | ✅ | выложено 2026-12-11, портал 1.13.0 |
| PR-48 `/versions.html` | ✅ | ❓ | выложено 2026-12-11, портал 1.15.0; все сайты — 1.16.0 ждёт мержа |
| PR-49 `/mail.html` | ✅ | ✅ | выложено 2026-12-11, портал 1.15.0 |
| PR-50 `/plane.html` | ✅ | ✅ | выложено 2026-12-11, портал 1.15.0 |
| PR-54 `/catalog.html` | ✅ | ✅ | 2026-12-12: каталог и страницы записей, проверка — сборка портала в CI |
| PR-53 `/analytics.html` | ✅ | ✅ | 2026-12-12: восемь графиков и подстраницы, проверка — сборка портала в CI |
| PR-52 `/knowledge.html` | ✅ | ✅ | 2026-12-12: страница карты знаний, проверка — сборка портала в CI |
| PR-51 `/perplexity.html` | ✅ | ✅ | выложено 2026-12-12, портал 1.17.0 |
| PR-55 `/tasks.html` | ✅ | ✅ | 2026-12-12: страница задач в PAGES, номер и сверка — `node scripts/portal-map-check.mjs` |
| PR-71 `/engine.html` | ✅ | ✅ | 2026-12-16: страница «Движок и задачи» в PAGES; сборка, `test_portal`, `portal-map-check` проверены |
| PR-72 `/rules.html` | ➖ | ✅ | 2026-12-16: обновляемая «Карта правил» из `docs/rules/registry.json`; проверка — `rules-map --check`, `portal-map-check`, `portal-sync --check` |
| PR-73 `/scripts.html` | ➖ | ✅ | 2026-12-16: вкладка «Скрипты» — каталог 321 файла и 24 выключателя; проверка — `scripts-catalog --check`, `portal-map-check`, `test_portal`, `scripts-api.test.js` |
| PR-74 `/dispatcher.html` | ➖ | ✅ | 2026-12-17: live-диспетчерская в PAGES, JS-исключение; проверка — `test_portal`, `portal-map-check`; сборка/выкладка из workspace |
| PR-56 `/commands.html` | ✅ | ✅ | 2026-12-12: страница команд в PAGES, номер и сверка — `node scripts/portal-map-check.mjs` |
| PR-57 `/deploy.html` | ✅ | ✅ | 2026-12-13: страница в PAGES, данные — журнал `/opt/stacks/journal/deploys.jsonl`; проверка — сборка портала в CI |
| PR-58 `/memory.html` | ➖ | ➖ | ➖ | ✅ | ✅ | 13.12: страница памяти — слои, таймер, качество; сборка портала проверена |
| PR-60 `/coordination.html` | ✅ | ✅ | 2026-12-13: страница «сессии без помех» в PAGES, схема coordination.svg; проверка — `portal-map-check` и сборка портала в CI |
| PR-61 `/program-about.html` | ❌ | ✅ | ❌ |
| PR-62 `/program.html` | ❌ | ✅ | ❌ |
| PR-63 `/program-map.html` | ❌ | ✅ | ❌ |
| PR-64 `/program-log.html` | ❌ | ✅ | ❌ |
| PR-65 `/program-school.html` | ❌ | ✅ | ❌ |
| PR-66 `/registry.html` | ✅ | ✅ | 2026-12-14: выложено, портал 1.29.0 (`c0e30c4f`), 63 страницы; 122 строки и 105 ссылок `t.me/c` в снимке 04:10 МСК |
| PR-59 `/releases.html` | ✅ | ✅ | 2026-12-13: страница в PAGES, снимок из git-тегов и CHANGELOG; проверка — шаг CI «Релизы — снимок совпадает с тегами» и сборка портала |

## Плагины DSH (ST-04)

| ID | Версия | Слот/тест | Замечание |
|---|---|---|---|
| PL-01 `market-bundle` | 0.2.2-rc.5 | ✅ | витрина Discover |
| PL-02 `session-search` | 0.2.2-rc.5 | ✅ | поиск по истории |
| PL-03 `terminal-bundle` | 0.2.2-rc.5 | ✅ | терминалы |
| PL-04 `tool-worktree` | 0.2.2-rc.5 | ✅ | worktree на сессию |
| PL-05 `deeplink` | 0.7.0 | ✅ | ссылки `?session=` |
| PL-06 `command-context` | 0.4.6 | ✅ | команда `/context` |
| PL-07 `better-edit` | 1.4.0 | ✅ | правки по хеш-якорям |
| PL-08 `plugin-vetting` | 0.5.6 | ⚠️ | ждёт 0.5.7; `scripts/plugin-audit.mjs` |
| PL-09 `session-manager` | 0.7.13 | ⏸ | не ставим |
| PL-10 `@stratum/pwa-brand` | 0.1.0 | ✅ | установлен 06.12, иконка на iPhone |
| PL-11 `@stratum/control` | 0.4.1 | ✅ | панель, бюджеты, страж секретов, git-страж |
| PL-12 `@stratum/approval-telegram` | 0.3.0 | ✅ | гонка «веб или Telegram», выложено 07.12 |
| PL-13 `@stratum/push` | 0.1.0 | ✅ | push на телефон: `/sw.js`, VAPID, 32 теста |
| PL-14 `@stratum/question-telegram` | 0.1.0 | ✅ | вопросы в тему и в браузер, выложено 07.12 |
| PL-15 `@stratum/tags` | 0.1.0 | ✅ | окно тегов: слот `conversation.session.header.actions`, id `stratum-tags`, прокси без токена в браузере; установка ждёт деплоя |
| PL-17 `@stratum/registry` | 0.1.0 | ✅ | окно «Реестр тем»: слот `conversation.session.header.actions`, id `stratum-registry`, `order: 50`, прокси `/api/stratum-registry` без токена в браузере; 7 тестов; установлен 14.12, мост 1.32.0 выложен |
| PL-16 `@stratum/reconnect` | 0.1.1 | ✅ | сторож связи: сон вкладки/bfcache/залипший повтор, чип в шапке, починка мёртвого журнала; 19 тестов; в графе `rev def2d3761392` с `healJournals`; PWA-прогон 10.12 шёл на 0.1.0 (связь, не журнал) |
| PL-18 `@stratum/spiral-home` | 0.7.0 | 🕓 | Spiral UI: вкладки «Обзор», «Живая схема», «Память» (кольца здоровья, 4 типа памяти, таблицы, телеметрия, «Требует внимания», спарклайны), «Плагины», «Финансы», «Твики → Пресеты»; `/api/stratum-spiral-home/state` отдаёт `presets` и `memory`; тесты 35; PR feat/spiral-ui-memory-1217; в профиле 0.6.0 до рестарта DSH |
| PL-19 `@stratum/session-folders` | 0.1.0 | ✅ | виртуальные папки сессий в сайдбаре; кнопки «＋ Папка» и «＋ Сессия», меню «В папку»; живое назначение сессии папке проверено; PR #797 |
| PL-20 `@stratum/spiral-notes` | 0.2.2 | 🕓 | заметки/кандидаты; redaction sync, валидация/дубли, promote проверяет id, свежий экспорт, storage sync; localStorage не граница доверия; 6 тестов, ревьюер после прогона |
| PL-21 `@stratum/spiral-bookmarks` | 0.3.1 | 🕓 | закладки/хроношкала; автоматический последний визит (без затирания bookmark-контекста), открытие чужой сессии через `uiWorkspace`, синхронизированный redaction (тест обеих копий), поведенческие тесты 9/9; ревьюер после прогона |
| PL-22 `@stratum/approval-explain` | 0.1.0 | ⏸ | код `infra/approval-explain`; не установлен, функции вошли в `@stratum/control` |
| PL-23 `@stratum/dsh-laptop-mcp` | 0.1.0 | ✅ | MCP-мост к сенсору ноутбука; установлен (link) по `docs/dsh-plugins.md` |
| PL-24 `@stratum/dsh-plane-mcp` | 0.1.0 | ⏸ | код `infra/dsh-plane-mcp`; бандл готов, не установлен (ждёт PAT Plane) |
| PL-25 `@stratum/dsh-stratum-mcp` | 0.1.0 | ❓ | MCP-мост Stratum; код `infra/dsh-stratum-mcp`; установка не подтверждена |
| PL-26 `@stratum/ingress` | 0.2.0 | ❓ | дверь внешних событий; код `infra/ingress`; установка/деплой не подтверждены |
| PL-27 `@stratum/spiral-adapter` | 0.1.0 | ❓ | контракт Spiral↔DSH и boundary.js; код `infra/spiral-adapter`; установка в профиль не подтверждена |
| PL-28 `stratum-mcp` | 0.2.0 | ❓ | read-only MCP-сервер Stratum; код `infra/stratum-mcp`; установка не подтверждена |
| PL-29 `@stratum/spiral-finance` | 0.1.0 | 🕓 | финансовый плагин-вкладка (E6.2); ядро 0.1.0 + вкладка/маршрут/прайсы/балансы в Spiral UI 0.4.0 (PR #853, #863); тесты 10+13; живой рестарт/балансы и автоцены — долг/следующий срез |
| PL-30 `@stratum/no-ai-window` | 0.2.0 | ✅ | авто-окно хуком pre-step + сайдбар/маршруты; 0 токенов на расчёт |
| PL-31 `@stratum/agent-diet` | 0.1.0 | 🕓 | страж AGENTS.md: маршрут `/api/stratum-agent-diet/state`; CLI-отчёт; пакет `infra/dsh-agent-diet`; установка — долг |
| PL-32 `@stratum/deferred-tools` | 0.3.0 | 🕓 | deferred loading для Flash: hot + `tool_search` + твики; 7/7; установка/рестарт — долг |
| PL-33 `@stratum/spiral-guards` | 0.1.0 | 🕓 | live-плагин; маршрут фактов ok после синхронизации /workspace |
| PL-34 `@stratum/token-tweaks` | 0.2.0 | 🕓 | галки экономии + вкладка «ИИ-разгрузка»: handoff/долги/факты/объяснения/отчёт, таймаут/фолбэк; live после мержа |
| PL-35 `@stratum/session-handoff` | 0.2.5 | ✅ | handoff-карточка docs/sessions ≤40 строк + короткий промт, бюджет 65% (источник — журнал; token-meter нет), restore по файлу; тесты 13/13; в live 21.12 (PR #1153) |
| PL-36 `@stratum/one-gate` | 0.1.0 | 🕓 | один вызов на все локальные проверки, без модели; пакет `infra/dsh-one-gate`; установка/рестарт — после мержа |
| PL-37 `@stratum/memory-local` | 0.1.0 | ✅ | инструмент `memory_search`: локальный FTS5/BM25 по docs/карточкам/inbox/recall; пакет `infra/dsh-memory-local`, в пресетах; установлен 16.12, `DETAIL.md`/`LICENSE` — 17.12; живой `memory_search` — после рестарта DSH |
| PL-38 `@stratum/vision-guard` | 0.1.0 | 🕓 | runtime-барьер vision: read_image скрыт/запрещён, image-блоки → OCR-текст, allow файл/маршрут/галка visionGuard; тесты 5/5; staging, активация в тихое окно |
| PL-39 `@stratum/genui-session` | 0.1.0 | 🕓 | персональный GenUI-тир сессии: хук system-prompt/assemble, рендерер не тронут, аудит/подтверждение в Spiral UI 0.10.4; тесты 5/5 + установщик 2/2; выкладка после мержа PR #1147 |
| EN-01 `scripts/inventory.mjs` | 0.1.0 | ✅ | движок инвентаризации: скан, PL-модули, версии, sha256, снимок/отчёт; гейт `inventory --check`; PR #814 (draft) |
| EN-02 `scripts/preset-report.mjs` | 0.1.0 | 🕓 | цена пресетов в токенах схемы; каталог `presets/catalog.json`, `--check` |
| EN-03 `scripts/context-budget.mjs` | 0.1.0 | 🕓 | токен-бюджет: AGENTS + скиллы + ядро/MCP; `--check` в CI |
| EN-05 `scripts/memory-accept-check.mjs` | 0.1.0 | 🕓 | гейт приёмки лёгкой памяти в `pr-ready`; тесты 3/3; force без recall 6/8, с recall 5/8 |
| EN-04 `scripts/session-dispatcher.mjs` | 0.1.0 | 🕓 | диспетчер сессий: `--inventory/--advice/--check/--questions` (автопилот отключён 22.12), долги с исходом, вопросы с TTL; тесты 13/13 |

## Документы

| ID | S6 | Замечание |
|---|---|---|
| DC-01 `inventory.md` | ✅ | 14 стеков, 18 мониторов, btc на месте |
| DC-02 `architecture-map.md` | ✅ | переписана 2026-12-03 |
| DC-03 `handover.md` | ✅ | 14 стеков, домены, 18 мониторов |
| DC-04 `portal-map.md` | ✅ | 24 страницы из 24 |
| DC-05 `telegram-bridge.md` | ✅ | 68 команд совпадают с кодом |
| DC-06 runbook / access / security | ✅ | |
| DC-07 ADR 0001–0019 | ✅ | |
| DC-08 server.md / ops-runner.md | ✅ | дата 2026-12-03 |
| DC-09 agent-bots-research.md | ✅ | обзор рынка и паттернов, 2026-12-04 |
| DC-10 2026-12-05-plugin-vet-notezh.md | ✅ | отчёт автору, комментарий к PR #8 |
| DC-11 github-rules.md | ✅ | ruleset main без обхода, squash, required checks |
| DC-12 `dns-map.md` | ✅ | зона reg.ru, 48 записей |
| DC-13 `payments.md` + `payments.json` | ✅ | 8 обязательств, даты ждут владельца |
| DC-23 `stratum-mcp.md` | ✅ | в PR #130, сервер и бандл в коде |
| DC-14 `recovery.md` | ✅ | шаги и restic |
| DC-15 `recipes.json` | ✅ | 10 рецептов RC-01…RC-10 |
| DC-16 `portal/dsh.md` | ✅ | возможности агента |
| DC-17 `portal/models.md` | ✅ | модели без цен |
| DC-18 `repositories.md` | ✅ | три репозитория, резервные имена |
| DC-19 `push.md` | ✅ | `@stratum/push` 0.1.0, включён 06.12 |
| DC-24 `share-sheet-ios.md` | ✅ | Share Sheet и копирование ссылки, 2026-12-07 |
| DC-26 `branch-guard.md` | ✅ | версии/T-ID/числа/свежесть: скрипт, preflight `3e`, CI-job `versions`, 2026-12-07 |
| DC-27 `prompts/branch-version-guard.md` | ✅ | промт сессии; результат — DC-26, 2026-12-07 |
| DC-28 `reports/2026-12-07-parallel-sessions-picture.md` | ✅ | картина 3–4 сессий: аудит GH, инциденты, PR, деревья, 10 классов поломок |
| DC-29 `prompts/parallel-sessions-hardening.md` | ✅ | ТЗ: аллокация, мерж, уборка, генерация `active.md` |
| DC-21 `prompts/portal-ui-sweep.md` | ✅ | порог P1/P2/P3, деление на две сессии |
| DC-22 `triplex.md` | ✅ | утверждено 07.12; этапы 0–1 выложены |
| DC-20 `skills.md` | ✅ | 10 скиллов: goal-plan, spiral, preflight, plugin-audit, recon, deploy-check, code-review, second-opinion, ui-review, tags |
| DC-25 `brand.md` | ✅ | 07.12 выложено: заглушка, портал, журнал, BTC, DSH 0.2.0; ручные шаги TG/GitHub — в документе |
| DC-30 `plan-and-goal.md` | ✅ | правило в `AGENTS.md`, скилл `goal-plan`, 4 задачи `new_once`, свод долгов вс 20:00, 2026-12-07 |
| DC-31 `alice-yandex360.md` | ✅ | 2026-12-08: тарифы 360 для бизнеса, лимиты «Задач», плагины, промты, сценарии; проверено MCP и справкой Яндекса |
| DC-32 `n8n.md` | ✅ | 2026-12-08: карта применения (вход событий), цена, триггеры, пилот; не включено |
| DC-33 `tags.md` | ✅ | 2026-12-08: теги tgbridge — модель, права, авто-теги, аудит, индекс, API, лимиты, откат, окно (Telegram/портал/веб); 1.18.0 |
| DC-34 `stratum-mcp-tokens.md` | ✅ | 2026-12-08: окно ротации, таймер `TM-05`, порядок применения; установка ждёт «да» |
| DC-35 `reports/2026-12-09-parallel-metrics.md` | ✅ | 2026-12-09: снимок 3 дня (98 PR, медиана 0 ч, 18 переписано, 9 деревьев), сравнение с «до», решение про мерж-капитана |
| DC-36 `kuma-rotation.md` | ✅ | 2026-12-09: монитор id 22 установлен, пинг проверен, откат описан |
| DC-37 `github/loop.md` | ✅ | 2026-12-09: схема и симуляция, `pr-update-all` с тестом, авто-мерж с предохранителями, почта `[GH]/[GH-IDEA]` |
| DC-38 `self-improvement.md` | ✅ | 2026-12-09: анализ практик, модель блока, симулятор, решение «плагин — позже», план P1–P3; P1 — DC-39 |
| DC-39 `rules/README.md` | ✅ | 2026-12-09: реестр 21 правило, `rules-check` (4 теста) в preflight, GH-01…GH-11 сходятся |
| DC-40 `github/portal.md` | ✅ | 2026-12-09: шапка/цикл/12 сценариев/действия и откат; таблица правил из реестра при сборке |
| DC-41 `improvements.json` | ✅ | 2026-12-09: 11 записей (G-01…G-06, I-01…I-05), статусы и даты для страницы |
| DC-42 `recon/PORTAL-LOOP.md` | ✅ | 2026-12-09: предложение цикла, ждёт решений владельца |
| DC-43 `recon/loop/CHARTER.md` | ✅ | 2026-12-09: устав P1, границы и анти-игра |
| DC-44 `recon/loop/PROMPT.md` | ✅ | 2026-12-09: 8 фаз, команды, письмо [CORE] |
| DC-45 `recon/loop/model.md` | ✅ | 2026-12-09: схема, 10 «что сломается», 9 сценариев |
| DC-46 `recon/loop/state.json` | ✅ | 2026-12-09: база, решения null, запреты |
| DC-47 `reports/portal-loop/2026-12-09-baseline.md` | ✅ | 2026-12-09: находка P-01, метрики |
| DC-48 `reports/portal-loop/2026-12-09-run-1.md` | ✅ | 2026-12-09: 14 расхождений Plane, P-02 |
| DC-49 `groups.md` | ✅ | 2026-12-09: `GROUPS`, тема в группе области, `/topics` по всем группам, Community руками; 1.19.0→1.33.5 в проде |
| DC-50 `telegram-tools.md` | ✅ | 2026-12-09: ephemeral с fallback, реакции 👀/👍/🤔/👎 (набор Bot API), цвета тем, инлайн, меню-флаг, Mini App «позже»; 1.33.5 в проде |
| DC-51 `plane-sessions.md` | ➖ | ✅ | ТЗ, черновик: проверка — согласование владельцем |
| DC-52 `portal-pulse.md` | ➖ | ✅ | правило: проверка — наличие счётчика на `pulse.html` после выката |
| DC-53 `mail-routes.md` | ➖ | ✅ | справочник: тег `[ALERT][kuma]` подтверждён письмом 09.12 |
| DC-54 `planedhs.md` | ➖ | ✅ | концепция: проверка — согласование roadmap и первых двух фаз |
| DC-55 `reconnect.md` | ✅ | 2026-12-10: сторож связи, чип, починка мёртвого журнала, 19 тестов; прогоны вкладки 09.12 и PWA 10.12, консоль и скриншот в документе |
| DC-56 `prompts/bot-split-2.md` | ➖ | ✅ | промпт: проверка — сессия открыта по нему |
| DC-57 `spiral/README.md` + charter + protocol | ➖ | ✅ | P0: контур, три стража, протокол и устав; страница собрана |
| DC-58 `spiral/prompt.md` + state.json | ➖ | ✅ | Виток поставлен на 13.12 19:00 (калибровка), пульс — нет; `next.loop` в state |
| DC-59 `spiral/incidents/` + toolbox.md | ➖ | ✅ | журнал: схема, 4 карточки; toolbox: 11 строк |
| DC-60 `spiral-stratum.md` | ➖ | ✅ | Plane-пульт: проект SPIRAL, контракт, AI, имена; страница /agent.html |
| DC-61 `manifest.md` | ➖ | ✅ | манифест: проверка — согласование текста владельцем |
| DC-62 `prompts/bot-workspaces-1.md` | ➖ | ✅ | промпт: проверка — сессия открыта по нему |
| DC-63 `prompts/journal-mysli-1.md` | ➖ | ✅ | промпт: проверка — сессия открыта |
| DC-64 `prompts/planedhs-next-1.md` | ➖ | ✅ | промпт: проверка — сессия открыта |
| DC-65 `prompts/index.md` | ➖ | ✅ | указатель: проверка — список совпадает с файлами |
| DC-66 `dsh-upstream/` | ➖ | ✅ | 2026-12-13: issue и патч `resync()` в `ISession` готовы; `git apply --check` на 0.2.2-rc.5; по решению владельца ждут триггера (обновление DSH или поломка `resync`) |
| DC-67 `prompts/planedhs-next-2.md` | ➖ | ✅ | 2026-12-11: промпт «Планер: Stratum One 4» готов; проверка — сессия открыта и строки промпта сходятся с состоянием |
| DC-68 `portal/plane.md` | ➖ | ✅ | 2026-12-11: страница «Планер» собрана в PR-50; проверка — страница `plane.html` и API-запросы из неё |
| DC-69 `bot-as-mini-computer.md` | ➖ | ✅ | 2026-12-12: разбор ~50 идей «бот как мини-компьютер»; проверка — §2 факт-чек по релизу и §5 четыре пункта с ценой и риском |
| DC-74 `ingress.md` | ➖ | ✅ | 2026-12-12: проект входа событий (три двери, контракт v1, карантин); проверка — §2 контракт и §8 проверки подписи/повтора/лимита |
| DC-75 `prompts/ingress-receiver-1.md` | ➖ | ✅ | 2026-12-12: промт сессии «События: приёмник 1»; проверка — шаги 0–8 с критерием готовности и откатом |
| DC-70 `iphone-in-contour.md` | ➖ | ✅ | 2026-12-12: три роли и граница; проверка — таблица адресов (200/200/200/302) и §2 «Ограничения» |
| DC-71 `open-mobileui.md` | ➖ | ✅ | 2026-12-12: оценка клиента Open MobileUI по исходникам; проверка — раздел «Как проверить самому», вердикт и три условия |
| DC-72 `perplexity-navigator.md` | ✅ | 2026-12-12: разбор навигатора Perplexity; проверка — §2.2 (два MCP-сервера) и §5 (что не проверено) |
| DC-73 `perplexity-computer.md` | ✅ | 2026-12-12: Computer MCP по тарифу; проверка — §5 (безопасность) и §7 (что не проверено); страница PR-51 |
| DC-76 `knowledge-map.md` | ➖ | ✅ | 2026-12-12: карта знаний на 205 документов; проверка — `--check` 205/205 и `--accept` 20/20 в первые три, 11/20 первым |
| DC-77 `decisions/0020-project-memory.md` | ➖ | ✅ | 2026-12-12: решение «память — карта, а не база» с замерами и откатом; проверка — §«Как проверить» и §«Откат» |
| DC-78 `webui-clients.md` | ✅ | 2026-12-12: сравнение 5 клиентов; проверка — раздел «Как проверить самому» и threat model пуша Conduit |
| DC-83 `prompts/spiral-index-1.md` | ✅ | ✅ | 2026-12-13: `memory-search.mjs` — индекс и топ-5 через серверный Ollama; проверка — `--bench` и 12 тестов |
| DC-85 `history/backup-memory-2026-12-13.md` | ➖ | ✅ | 2026-12-13: итог выкладки и уборка; проверка — файл есть, ссылки живые |
| DC-84 `terminal-paste.md` | ➖ | ✅ | 2026-12-12: вставка в терминал; проверка — `bind -v` и `ask-secret` на коротком значении |
| DC-79 `recall.md` | ➖ | ✅ | 2026-12-12: выжимка истории сессий; проверка — `node scripts/recall.mjs --build && --stats` и `node --test scripts/recall.test.mjs` |
| DC-80 `plane-engine.md` | ➖ | ✅ | 2026-12-12: движок статусов и зеркала; проверка — `node --test scripts/plane-engine.test.mjs` (21) и живой прогон `--apply --task SES-15` |
| DC-81 `reports/2026-12-12-plane-logic-audit.md` | ➖ | ✅ | 2026-12-12: сквозная проверка связки; проверка — `plane-reconcile.mjs --dry-run`, `health` приёмника и логи контейнера |
| DC-82 `plane-laws.md` | ➖ | ✅ | 2026-12-13: одна страница «Законы» в SES (общие правила сессий); проверка — GET pages 200 с сессией агента и `node scripts/plane-laws.mjs` |
| DC-86 `memory-quality.md` | ➖ | ✅ | 13.12: метрики Hit@1/Hit@5/MRR и порог; прогон `node scripts/memory-quality.mjs` |
| DC-87 `spiral/events.md` | ➖ | ✅ | 2026-12-13: контракт 5 событий, журнал `var/spiral/events.jsonl`, тест; панель — в 1.27.0, выкладка ждёт «да»; проверка — `node --test scripts/spiral-events.test.mjs` и `node scripts/spiral-event.mjs stats` |
| DC-90 `local-dsh-laptop.md` | ➖ | ✅ | 2026-12-14: влит PR #655 (`aeb42d1`); проверка — CI (10/10) и `node --test infra/dsh-laptop/test/*.test.mjs` (26/26), изолированный `DSH_HOME`; живой прогон на T490 за владельцем |
| DC-91 `norma/contract.md` | ➖ | ✅ | 2026-12-14: контракт сканера корпуса (N0, только чтение); проверка — `node --test scripts/norma.test.mjs` (12/12) и `node scripts/norma.mjs --check` в `pr-ready` |
| PR-67 `/tools.html` | ➖ | ✅ | 2026-12-14: страница «Инструменты» в меню портала, 1.30.0; проверка — `portal-map-check` и `portal-sync --check` |
| PR-68 `/code-review.html` | ➖ | ✅ | 2026-12-14: страница «Реестр кода» в PAGES; проверка — `portal-map-check` и `portal-sync --check` |
| PR-75 `/admin.html` | ➖ | ✅ | 2026-12-17: страница «Админ» в PAGES (Live JSON от host-сборщика), JS-исключение; проверки — test_portal, portal-map-check |
| PR-76 `/mechanics.html` | ➖ | ✅ | 2026-12-18: страница «Механика «Зодчий»» в PAGES; проверки — portal-map-check, portal-sync, test_portal |
| PR-69 `/inventory.html` | ➖ | ✅ | 2026-12-15: страница «Инвентаризация» в PAGES, JS-исключение; проверка — `portal-map-check`, `portal-sync --check` |
| PR-70 `/inventory-engine.html` | ➖ | ✅ | 2026-12-15: страница «Движок инвентаризации» в PAGES; проверка — `portal-map-check`, `portal-sync --check` |
| DC-92 `laptop-bridge.md`, `decisions/0022-laptop-mcp-bridge.md` | ➖ | ✅ | 2026-12-14: мост работает — живой вызов 0,8–1,8 с, отказ 82 мс; проверка — `node infra/laptop-bridge/probe.mjs --tools` и 21 тест |
| DC-93 `dgs-clean-install.md` | ➖ | ✅ | 2026-12-14: dgs переустановлен, три плагина поставлены приложением; проверка — записи установки в самом документе |
| DC-94 `windows-desktop.md` | ➖ | ✅ | 2026-12-14: памятка по Windows; проверка — тест BOM в `scripts/windows-plugins.test.mjs` |
| DC-95 `dsh-upgrade-0.3.md` | ➖ | ✅ | 2026-12-14: разбор 0.3.0-rc.1; проверка — `npm view` и распакованный пакет |
| DC-96 `laptop-sensor-lazy.md`, `infra/laptop-proxy` | ➖ | ✅ | 2026-12-14: прокси и тесты; проверка — `node --test infra/laptop-proxy/test/*.test.mjs` (10) |
| DC-97 `experiments/dsh-spike.md`, `dsh-adapter-contract.md`, `docs/experiments/dsh-spike-probe` | ✅ | 2026-12-14: DSH 0.2.2-rc.5; probe 2/2; lifecycle, session/event, approvals, снимок/rollback, config-HMR и канарейка; E0.5 закрыт |
| DC-98 `e1-pilot.md` | ❓ | 2026-12-14: E1.1 выбран `@stratum/tags`; 13 тестов; E0.5 закрыт, E1.2 выполнен |
| DC-99 `experiments/e1-tags-lifecycle.md` | ✅ | 2026-12-14: E1.2 lifecycle; S0 по хешам; живой профиль не тронут |
| DC-100 `experiments/e2-bundle-semver.md` | ✅ | 2026-12-14: E2.1; 0.1.1 add/remove изолированно; живой профиль не тронут |
| DC-101 `experiments/e2-canary.md` | ✅ | 2026-12-14: run 49297623777; upstream 0.3.0-rc.2 event green, adapter unverified; pin не меняли |
| DC-124 `reports/2026-12-18-session-inventory.md` | ✅ | 2026-12-18: инвентаризация 266 карточек, 7 PR, 20 ready; гейт `session-dispatcher --inventory` |
| DC-125 `decisions/2026-12-18-spiral-dispatcher-ui.md` | ✅ | 2026-12-18: кнопка «Диспетчерская» (квоты/работы) и вкладка «Редакция»; read-only /dispatcher и /editorial; в живом дереве с 11:42 UTC, рестарт DSH 11:45:12 UTC (проверено: 200/200) |

## Внешние сервисы

| ID | S1 адрес | S6 доки | S7 кабинет | Замечание |
|---|---|---|---|---|
| EX-01 Яндекс 360 | ✅ | ✅ | ❓ | mail.yandex.ru отвечает |
| EX-02 Яндекс 360 Admin | ✅ | ✅ | ❓ | admin.yandex.ru отвечает |
| EX-03 reg.ru | ✅ | ✅ | ❓ | DNS, почта, хостинг журнала |
| EX-04 Hostkey | ✅ | ✅ | ❓ | VPS, снапшоты, 2FA |
| EX-05 DeepSeek Platform | ✅ | ✅ | ❓ | 403 Cloudflare, но отвечает |
| EX-06 GitHub | ✅ | ✅ | ❓ | `vdovets/Stratum` |
| EX-07 Orangewebsite | ✅ | ✅ | ❓ | три домена |
| EX-08 Google AI Studio | ✅ | ✅ | ❓ | ключ Gemini |
| EX-09 Telegram | ✅ | ✅ | ❓ | бот, группа, канал |
| EX-10 Telegram · Stratum One | ✅ | ➖ | ➖ | ➖ | ✅ | канал и группа публичные; боты созданы, к мосту не подключены |
| EX-11 Telegram · Spiral | ✅ | ➖ | ➖ | ➖ | ✅ | четыре имени, канал/группа публичные; к мосту не подключены |
| EX-12 Hostkey NL · `21258` | ❓ | ✅ | ❓ | ❓ | ➖ | узел заказан, не введён; SSH 7.6 мс с прода |

S7 — ручной вход в кабинет: раз в месяц, 9 сервисов, отметка здесь.

## Покрытие карты

Полосы выше считаются из этих таблиц — цифры не пишутся руками. Карта покрывает
стеки, домены, сертификаты, таймеры и бэкапы, данные, сети, бота, портал, документы
и внешние сервисы. Внешние сервисы проверяются по S7 только вручную — это осознанное
решение (`PROMPT.md`), а не пробел.


## Рецепты

| ID | S2 код | S4 портал | S6 источник | Замечание |
|---|---|---|---|---|
| RC-01 | ✅ | ✅ | ✅ | `/new`, `/area`, `/bindings` |
| RC-02 | ✅ | ✅ | ✅ | `/sessions`, `/open` |
| RC-03 | ✅ | ✅ | ✅ | `/title` |
| RC-04 | ✅ | ✅ | ✅ | `/unbind` |
| RC-05 | ✅ | ✅ | ✅ | `/status`, `/alerts`, `/certs`, `/logs` |
| RC-06 | ✅ | ✅ | ✅ | `/backup` |
| RC-07 | ✅ | ✅ | ✅ | deploy-tgbridge.sh |
| RC-08 | ✅ | ✅ | ✅ | --portal-only |
| RC-09 | ✅ | ✅ | ✅ | DNS + NPM + реестр |
| RC-10 | ✅ | ✅ | ✅ | restic dump |


| DC-102 `decisions/0024-boundary-before-expansion.md` | ✅ | 2026-12-14: порядок после второго мнения: E2.4 границы, затем guards/E4/E3/E5 |
| DC-103 `experiments/e2-slice.md` | 📝 | 2026-12-14: real DSH A/B journal, C/D approval; reject/none без effect; timeout/reload открыты |
| DC-104 `experiments/e2-control-disassembly.md` | 📝 | 2026-12-14: разбор диспетчерской; host-логика сохраняется; панель снимается отдельным шагом |
| DC-105 `experiments/e2-boundary.md` | 📝 | 2026-12-14: E2.4.2 WAL/binding/unknown/recovery; 28 тестов; PR #804 draft |
| DC-106 `experiments/e2-guards.md` | 📝 | 2026-12-14: замер 10 карточек только по числу находок; польза/ложные тревоги и change record открыты |
| DC-107 `changes/2026-12-14-e2-guards.json` | 📝 | 2026-12-14: канон change record; проекции и 10 оценок открыты |
| DC-108 `mathematics.md` | 📝 | 2026-12-14: маткарта стека; источники внешние; 2 мнение позже |
| DC-109 `memory-contracts.md` | 🕓 | 2026-12-14: контракты памяти Search/Embed/IndexSnapshot/Provider; локальный провайдер, внешние отложены; тесты `memory-search.test.mjs` |
| DC-110 `history/memory-module-2026-12-15.md` | ✅ | 2026-12-15: итог памяти (P1–P3, Kuma 31, покрытие/кэш, гибрид); smoke 8/12; откат |
| DC-111 `inventory-system.md` | ✅ | 2026-12-15: правила/механика инвентаризации, уровни L0–L3, точка сборки; страница PR-69 |
| DC-112 `inventory-engine.md` | ✅ | 2026-12-15: движок инвентаризации, отчёт/регламент/безопасность; страница PR-70 |
| DC-113 `finance-plugin.md` | 🕓 | 2026-12-16: ядро P0 и вкладка/маршрут/прайсы/балансы влиты (PR #853, #863); 10+13 тестов; осталось автоцены/бюджет/ROI/алерты/экспорт и рестарт DSH |
| DC-114 `history/2026-12-16-inventory-deploy.md` | ✅ | 2026-12-16: выложены инвентаризация и SMTP; PR #814/#846/#847, portal 1.39.0, tgbridge 1.33.2; письмо/Telegram проверены |
| DC-115 `spiral-ui-plan.md` | 🕓 | 2026-12-16: глобальный план Spiral UI по двум файлам владельца; блоки A–L, фазы, приёмка, разбор и долги; встраивание в Spiral UI |
| DC-116 `token-budget.md` | 🕓 | 2026-12-16: бюджет контекста и ленивые скиллы; 4004→2709 симв. каталога, ≈16,0k с MCP-шлюзом; проверка `context-budget --check` |
| DC-117 `history/2026-12-16-software-first-readers.md` | 📝 | 2026-12-16: софт-читалки web-text/image-info, правило «сначала софт»; тесты 8/8; PR #936 |
| DC-118 `history/2026-12-16-software-first-rule-ocr.md` | 📝 | 2026-12-16: правило R-26 «сначала софт» + OCR tesseract; страж software-first-check; тесты 12/12; [PR #943](https://github.com/vdovets/Stratum/pull/943) |
| DC-119 `vpn-xray-xrdp.md` | 📝 | 2026-12-17: развёрнуто (x-ui id 24, inbound 8443/REALITY, 4 UUID; XRDP 0.10.1 loopback:3389); журнал `history/2026-12-17-vpn-xray-xrdp.md` |
| DC-120 `history/2026-12-16-scripts-catalog-switches.md` | 📝 | 2026-12-16: вкладка «Скрипты», каталог 321 файла и 24 выключателя; API/nginx; глобальное правило OCR/JS/read_image |
| DC-121 `history/2026-12-17-vision-guard-image.md` | 📝 | 2026-12-17: runtime-барьер vision и образ DSH pwm3 с tesseract; тесты 5/5 + 8/8; staging, активация в тихое окно |
| DC-122 `history/2026-12-17-vpn-xray-xrdp.md` | 📝 | 2026-12-17: выкладка Xray/3x-ui и XRDP; inbound 8443/REALITY (4 UUID), XRDP loopback:3389; ждут RDP-пароль и проверку с ноутбука/телефона |
| DC-123 `history/2026-12-17-step-ai-review.md` | ✅ | 2026-12-17: R-27, session-ai-review, твик, вкладка «Без ИИ», vision-guard 0.1.1; PR #981, портал 1.44.4 |
| DC-126 `architecture/zodchy.md` | 📝 | 2026-12-18: протокол «Зодчий» — уровни, правила, блок-схема, карта, бюджет; страница /mechanics.html (PR-76) |
| DC-127 `architecture/map.yaml` | 📝 | 2026-12-18: стартовая карта spiral-ui: продукт L1, лимиты глубины 4/детей 7 |
| DC-128 `architecture/idea-card.md` | 📝 | 2026-12-18: карточка идеи «Зодчий» (сырьё, проверки, вердикт) |
| DC-129 `architecture/new-project-prompt.md` | 📝 | 2026-12-18: промт внедрения протокола в новый проект |
| DC-130 `decisions/0026-zodchy-mechanics.md` | 📝 | 2026-12-18: решение принять протокол; карта L0→L1 без L2 |
| DC-131 `architecture/map-template.yaml` | 📝 | 2026-12-18: шаблон карты нового проекта: продукт L1, лимиты глубины 4/детей 7 |

| DC-132 `history/2026-12-18-spiral-live-tabs-main.md` | ✅ | 2026-12-18: live-вкладки Spiral UI + noAi в main, 0.9.2, 65/65 |

| PL-40 `@stratum/spiral-dispatcher` | 0.1.0 | ✅ | Диспетчерская: очередь работ + консоль сессий (скелет dsh-manage-session 2.1.4), панель spiral-dispatcher; live 22.12 (verify ok ts 00:06:26Z pub 401): state 0.12.0, catalog 200/items 1203, favorites/health 200, старый API 405, works 5; старый менеджер удалён из профиля web; автопилот не вызывается; тесты 6/6 (всего 128/128) |
| PL-41 `@stratum/ai-proxy` | 0.1.0 | 🕓 | E3.2 AI-прокси: `llm/stream` — политика отказа, кэш (по умолчанию off), токены на модуль, отчёт /state; 6 тестов; в PR |
| PL-42 `@stratum/vscode-dsh-sessions` | 0.1.8 | 🕓 | companion VS Code: деревья DSH Sessions/Плагины/Расширения, exclusive-архив, session/list + workspace/follow; 0 токенов ИИ; в ветке, установка после мержа |
| PL-43 `@stratum/public-session-link` | 0.1.0 | ✅ | кнопка «Публичная ссылка» в шапке сессии: снимок любой сессии для Perplexity без входа; маршруты /api/stratum-public-link; live-маршруты проверены (анонимно 401, HTML 200, revoke 404); тесты 15/15; установлен в профиль web (HMR) |
| PR-77 `/vscode.html` | VS Code в Stratum: страница `vscode_page.py`, портал 1.48.0; live 22.12, PR/мерж для воспроизводимости в этой ветке |
