# Реестр сущностей, 2026-12-03

> Снимок `СВЕРКА-1`. Источник истины — рантайм (S1). Каждая строка — одна сущность
> с каноническим ID; символы по источникам — в `matrix.md`, расхождения — в `gaps.md`.

## Стеки

| ID | Имя | Что | Статус |
|---|---|---|---|
| ST-01 | `infra` | NPM + autoheal | ✅ |
| ST-02 | `monitor` | Kuma + Dozzle | ✅ |
| ST-03 | `code` | VS Code Server | ✅ |
| ST-04 | `dsh` | агент DSH (web) | ⚠️ тег в доке `rc.5`, в рантайме `rc.5-pwm` |
| ST-05 | `tgbridge` | Telegram-мост | ✅ |
| ST-06 | `stt` | Whisper ASR | ⚠️ образ `:latest` |
| ST-07 | `search` | SearXNG | ✅ |
| ST-08 | `search-mcp` | MCP-обёртка поиска | ✅ |
| ST-09 | `beszel` | мониторинг ресурсов | ✅ |
| ST-10 | `portal` | портал `core` | ✅ |
| ST-11 | `stub` | заглушки доменов | ✅ |
| ST-12 | `counter` | счётчик журнала | ⚠️ нет на панели портала |
| ST-13 | `btc` | dashboard + TimescaleDB + collector | ⚠️ в рантайме; PR `feat/btc-integration` готов, в `main` нет |
| ST-14 | `tgbridge-test` | второй экземпляр моста | ✅ стенд, описан в `inventory.md` и `docs/polygon.md` |
| ST-15 | `portainer` | Portainer CE (вне стеков) | ✅ |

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
| DM-08 | `beszel.offlinenet.io` | Beszel | ⚠️ нет в таблице доменов инвентаря |
| DM-09 | `searxng.offlinenet.io` | SearXNG | ✅ |
| DM-10 | `btc.offlinenet.io` | BTC dashboard | ⚠️ в рантайме; PR `feat/btc-integration` готов |
| DM-11 | `counter.offlinenet.io` | счётчик | ⚠️ нет на панели портала |
| DM-12 | `stratum.is` | заглушка, HTTPS (и `www`) | ✅ |
| DM-13 | `stratumuniverse.com` | заглушка, без сертификата | ➖ DNS не переключён |
| DM-14 | `stratumworld.com` | заглушка, без сертификата | ➖ DNS не переключён |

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

Пропущены номера 7 и 11 — удалённые сертификаты, в живых каталогах отсутствуют.

## Таймеры и бэкапы

| ID | Имя | Расписание | Статус |
|---|---|---|---|
| TM-01 | `stratum-backup.timer` | 03:30, restic | ✅ |
| TM-02 | `btc-db-dump.timer` | 03:10, `pg_dump -Fc` | ⚠️ в рантайме; PR `feat/btc-integration` готов |
| TM-03 | `geoip-update.timer` | 1-е число месяца | ❌ не описан |
| BK-01 | офсайт на Яндекс Диск | после restic | ✅ |

## Данные и тома

| ID | Имя | Что | Статус |
|---|---|---|---|
| DT-01 | `btc-db` | TimescaleDB (klines, funding, OI) | ⚠️ в рантайме; PR `feat/btc-integration` готов |
| DT-02 | `counter.db` | SQLite счётчика | ⚠️ бэкап не проверен |
| DT-03 | `btc_btc_data` | том BTC | ⚠️ не используется; данные в `/opt/stacks/btc/pgdata` |
| DT-04 | `portainer_data` | том Portainer | ✅ |
| DT-05 | анонимный том | кеш SearXNG без имени | ⚠️ кеш используется, имя не задано; пустой удалён 2026-12-03 |

## Сети

| ID | Имя | Статус |
|---|---|---|
| NW-01 | `proxy_net` | ✅ |
| NW-02 | `btc_btc_internal` | ⚠️ в рантайме; PR `feat/btc-integration` готов |

## Бот

Код — `projects/tgbridge/src/` (перенесён из `infra/tgbridge/`).

| ID | Группа | Команд | Статус |
|---|---|---|---|
| BT-01 | Проект | 19 | ✅ |
| BT-02 | ИИ | 9 | ✅ |
| BT-03 | Сервер | 11 | ✅ |
| BT-04 | 360 | 5 | ✅ |
| BT-05 | Справка | 2 | ✅ |
| BT-06 | Прочее | 7 | ✅ |
| **итого** | | **53** | ✅ код = доки = портал, 1.6.5 в git |

## Портал

| ID | Страница | Что | Статус |
|---|---|---|---|
| PR-01 | `/` | панель | ⚠️ нет btc и counter |
| PR-02 | `/bot.html` | 50 команд | ✅ |
| PR-03 | `/map.html` | карта бота, прогресс тестов | ✅ |
| PR-04 | `/guide.html` | инструкция | ✅ |
| PR-05 | `/code.html` | код бота | ✅ |
| PR-06 | `/resources.html` | домены и стеки | ⚠️ без btc |
| PR-07 | `/infra.html` | схема | ⚠️ без btc и counter |
| PR-08 | `/incidents.html` | инциденты | ✅ |
| PR-09 | `/journal-tests.html` | тесты журнала | ✅ |
| PR-10 | `/security-tests.html` | тесты доступа | ✅ |
| PR-11 | `/server-tests.html` | тесты сервера | ✅ |
| PR-12 | `/journal-findings.html` | находки журнала | ✅ |

## Документы

| ID | Документ | Роль | Статус |
|---|---|---|---|
| DC-01 | `inventory.md` | инвентарь | ⚠️ нет стека `btc`; 17 мониторов сходятся |
| DC-02 | `architecture-map.md` | карта | ✅ переписана 2026-12-03 |
| DC-03 | `handover.md` | передача | ⚠️ 8 стеков |
| DC-04 | `portal-map.md` | правила портала | ✅ 12 страниц из 12 |
| DC-05 | `telegram-bridge.md` | мост | ✅ 50 команд совпадают с кодом |
| DC-06 | `runbook.md`, `access.md`, `security.md` | эксплуатация | ⚠️ `access.md` без SearXNG, btc и counter |
| DC-07 | `decisions/0001–0008` | ADR | ✅ |
| DC-08 | `docs/server.md`, `docs/ops-runner.md` | хост | ⚠️ без даты обновления |

## Внешние сервисы

| ID | Сервис | Что | Статус |
|---|---|---|---|
| EX-01 | Яндекс 360 | почта, Диск, Календарь, Телемост | ✅ |
| EX-02 | Яндекс 360 Admin | организация, сотрудники | ✅ |
| EX-03 | reg.ru | DNS `offlinenet.io`, почта `alert@` | ✅ |
| EX-04 | Hostkey | VPS, снапшоты | ✅ |
| EX-05 | DeepSeek Platform | API-ключи | ✅ |
| EX-06 | GitHub | репозиторий | ✅ |
| EX-07 | Orangewebsite | домены `stratum.is`, `stratumuniverse/world` | ⚠️ DNS двух доменов не переключён |
