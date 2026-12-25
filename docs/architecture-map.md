# Карта проекта Stratum

Обновлено: 2026-12-03. Источник фактов — живой контур (Portainer, NPM, Kuma,
`systemctl`) и `docs/inventory.md`. Это карта того, что **работает сейчас**;
планы и долги — в `docs/backlog.md`, подробный инвентарь — в `docs/inventory.md`.

## Что это

Stratum — личный сервер и контур вокруг него: один вход снаружи, стеки под
Portainer, агент DSH с веб-интерфейсом и Telegram-ботом, свой поиск, распознавание
речи и внутренний портал владельца. Рантайм — якорь: если документ и сервер
расходятся, прав сервер.

## Схема

```mermaid
flowchart TB
    U[Интернет] -->|80 / 443| NPM[Nginx Proxy Manager]
    U -->|2222| SSH[SSH, только ключ]

    subgraph HOST[сервер stratum · Ubuntu 26.04 · 6 vCPU / 12 ГБ / 160 ГБ]
        subgraph NET[proxy_net]
            NPM
            PA[Portainer]
            KU[Uptime Kuma]
            DZ[Dozzle]
            PORTAL[портал core]
            CODE[code-server]
            DSH[dsh web]
            TG[tgbridge]
            TGT[tgbridge-test]
            SRCH[SearXNG]
            MCP[search-mcp]
            STT[whisper]
            BES[beszel]
            STUB[stub]
            CNT[counter]
            BTC[BTC dashboard]
        end
        subgraph BTCNET[btc_btc_internal]
            BTCDB[(TimescaleDB)]
            BTCC[collector]
        end
        BESA[beszel-agent]
    end

    NPM --> PA
    NPM --> KU
    NPM --> DZ
    NPM --> PORTAL
    NPM --> CODE
    NPM --> DSH
    NPM --> BES
    NPM --> SRCH
    NPM --> BTC
    NPM --> CNT
    NPM --> STUB
    TG --> DSH
    MCP --> SRCH
    BTC --> BTCDB
    BTCC --> BTCDB
    BESA --> BES
```

Схема на портале (`docs/portal/infra.svg`) — упрощённая; полный состав стеков —
в таблице ниже.

## Сервер

| Параметр | Значение |
|---|---|
| Провайдер | Hostkey, Германия |
| IP | 82.23.177.216 |
| Конфигурация | 6 vCPU / 12 ГБ RAM / 160 ГБ SSD |
| ОС | Ubuntu 26.04.1 LTS, hostname `stratum` |
| Часовой пояс | Europe/Berlin |
| Docker | 29.10.1, `live-restore` включён, сеть `proxy_net` |
| SSH | порт 2222, пользователь `agent`, только ключ |
| Публичные порты | 80/443 (NPM) и 2222 (SSH); остальное — только внутри Docker-сетей |

## Точки входа

Все домены `*.offlinenet.io` смотрят A-записью на 82.23.177.216 (reg.ru).
Маршруты и сертификаты — в Nginx Proxy Manager (`nginx.offlinenet.io`).

| Домен | Куда | Доступ | Сертификат |
|---|---|---|---|
| `nginx.offlinenet.io` | NPM `:81` | логин NPM | `npm-1` |
| `infra.offlinenet.io` | Portainer `:9443` | логин Portainer | `npm-2` |
| `status.offlinenet.io` | Kuma `:3001` | логин Kuma | `npm-3` |
| `core.offlinenet.io` | портал `:80` | Access List | `npm-4` |
| `logs.offlinenet.io` | Dozzle `:8080` | Access List | `npm-9` |
| `code.offlinenet.io` | code-server `:8080` | пароль code-server | `npm-5` |
| `agents.offlinenet.io` | dsh web `:3080` | вход DSH | `npm-6` |
| `beszel.offlinenet.io` | Beszel `:8090` | логин Beszel | `npm-8` |
| `searxng.offlinenet.io` | SearXNG `:8080`; `/history` → search-mcp `:8080` | Access List | `npm-12` |
| `btc.offlinenet.io` | BTC dashboard `:8099` | Access List | `npm-13` |
| `counter.offlinenet.io` | counter `:8080` | публичный, без Access List | `npm-14` |
| `stratum.is`, `www.stratum.is` | stub `:80` | — | `npm-10` |
| `stratumuniverse.com`, `www` | stub `:80` | — | `npm-15` |
| `stratumworld.com`, `www` | stub `:80` | — | `npm-16` |

`core` — это портал, `logs` — Dozzle. Раньше карта называла `core` Dozzle: это
была ошибка, исправлена 2026-12-03.

## Стеки

14 стеков в Portainer плюс Portainer вне стеков. Compose-файлы стеков хранятся
в Portainer (Stacks); на хосте — данные и, у части стеков, копия compose
в `/opt/stacks/<имя>/docker-compose.yml`.

| Стек | Контейнеры и образы | Назначение | Данные |
|---|---|---|---|
| `infra` | `npm` `jc21/nginx-proxy-manager:2.17.1`, `autoheal` `willfarrell/autoheal:1.2.0` | вход, TLS, автооздоровление контейнеров | `/opt/stacks/infra/npm` |
| `monitor` | `kuma` `louislam/uptime-kuma:2.5.12`, `dozzle` `amir20/dozzle:v8.14.12` | мониторинг и логи | `/opt/stacks/monitor/kuma` |
| `code` | `code` `codercom/code-server:4.146.0` | VS Code Server | `/opt/stacks/code` |
| `dsh` | `dsh` `stratum/dsh:0.2.2-rc.5-pwm` | агент DSH, веб-интерфейс | `/opt/stacks/dsh/home`, `/srv/stratum/volume` |
| `tgbridge` | `tgbridge` `stratum/dsh:0.2.2-rc.5-pwm` | Telegram-мост (тонкий клиент) | `/opt/stacks/tgbridge/{app,data}` |
| `tgbridge-test` | `tgbridge-test` `stratum/dsh:0.2.2-rc.5-pwm` | полигон бота, второй экземпляр | `/opt/stacks/tgbridge-test/{app,data}` |
| `stt` | `stt` `onerahmet/openai-whisper-asr-webservice:v2.0.1` (digest, faster-whisper small) | распознавание речи | `/opt/stacks/stt/cache` |
| `search` | `search` `searxng/searxng:2026.11.30-ac80ddb03` (digest) | метапоиск | `/opt/stacks/search/config` |
| `search-mcp` | `search-mcp` `node:22-alpine` | MCP-поиск и история запросов | `/opt/stacks/search-mcp/data` |
| `beszel` | `beszel` `henrygd/beszel:0.21.2`, `beszel-agent` `henrygd/beszel-agent:0.21.2` | ресурсы сервера | `/opt/stacks/beszel/{data,agent_data}` |
| `portal` | `portal` `nginx:1.27-alpine` | портал `core` | `/opt/stacks/portal/html` |
| `stub` | `stub` `nginx:1.27-alpine` | заглушки доменов | `/opt/stacks/stub/html` |
| `counter` | `counter` `python:3.13-slim` | счётчик посещений журнала, GeoIP | `/opt/stacks/counter/{app,data}` |
| `btc` | `btc-dashboard` `stratum/btc-dashboard:0.2.1`, `btc-db` `timescale/timescaledb:2.31.2-pg17`, `btc-collector` `stratum/btc-collector:0.1.2` | BTC-дашборд и сбор рыночных данных | `/opt/stacks/btc/{pgdata,data,backup}` |
| вне стеков | `portainer` `portainer/portainer-ce:2.45.4` | управление стеками и контейнерами | том `portainer_data` |

`btc` — единственный стек с собственной внутренней сетью: `btc_btc_internal`
соединяет `btc-db` и `btc-collector`, база наружу не смотрит. Дашборд и коллектор
дополнительно подключены к `proxy_net`.

Тома: `portainer_data`, анонимный кеш SearXNG (`b5861a2d…`, используется
контейнером `search`) и неиспользуемый том `btc_btc_data` (данные BTC лежат
в bind-каталоге `/opt/stacks/btc/pgdata`; решение по тому — за владельцем).

## Данные и бэкапы

| Что | Когда | Куда |
|---|---|---|
| `stratum-backup.timer` | ежедневно 03:30 | restic `/opt/backups/restic`, хранение 7 дней / 4 недели / 6 месяцев; офсайт — tar.gz на Яндекс Диск, 7 архивов |
| `btc-db-dump.timer` | ежедневно 03:10 | `pg_dump -Fc` в `/opt/stacks/btc/backup` |
| `geoip-update.timer` | 1-е число месяца | `/opt/stacks/counter/data/geoip.csv` |

Время — локальное для сервера (Europe/Berlin). Бэкап `counter.db` восстановлением
не проверялся; это открытый долг, а не «всё хорошо».

## Агент и бот

```
Telegram ⇄ tgbridge (тонкий клиент)
              │ HTTP /api + WS /api/remote.mux
              ▼
        dsh web — агенты, сессии, инструменты
              ▲
              │ тот же канал
        браузер владельца (agents.offlinenet.io)
```

- Веб и Telegram-бот — два окна к одному живому агенту, а не два агента.
- Тема Telegram = сессия DSH; ответ виден и в вебе, и в теме.
- Здоровье моста — `http://tgbridge:8098/health`, монитор Kuma «Telegram-бот».
- Роли: `ALLOWED_USERS` = `id` (владелец) или `id:viewer` (только чтение).
- Действия на сервере — только владельцу и только через подтверждение кнопкой.
- `tgbridge-test` — второй экземпляр для полигона; в публичную статус-страницу
  не входит. Подготовка и правила — `docs/polygon.md`.
- Подробности — `docs/telegram-bridge.md`, решение — `docs/decisions/0003-bot-thin-client.md`.

## Поиск и речь

| Сервис | Адрес | Что |
|---|---|---|
| SearXNG | `searxng.offlinenet.io` (Access List) | свой метапоиск, JSON-API включён, порт наружу не публикуется |
| search-mcp | `http://search-mcp:8080/mcp` | MCP-инструмент `search` для агента; история — `searxng.offlinenet.io/history` |
| whisper (стек `stt`) | `http://stt:9000/asr` | распознавание речи для голосовых бота, модель `small`, русский |

## Мониторинг

- **Uptime Kuma** — 17 мониторов в базе, 16 на публичной странице
  `status.offlinenet.io/status/stratum` (тестовый мост исключён). Имена: NPM,
  Portainer, Kuma, Dozzle, SSH, DSH, Beszel, Portal, Logs, Stub `stratum.is`,
  SearXNG, «Бэкап restic» (push), BTC dashboard, BTC collector, Telegram-бот,
  Counter, Telegram bot (test). У HTTP-мониторов включено уведомление об
  истечении сертификата за 21 день.
- **Beszel** — CPU, память, диск, сеть.
- **Dozzle** — логи контейнеров.
- **Портал** — `core.offlinenet.io`, страница `recon.html` показывает сверку контура.

## Домены и DNS

| Зона | Где DNS | Что |
|---|---|---|
| `offlinenet.io` | reg.ru | корень и почта — на шаред-хостинге 31.31.196.78 |
| `*.offlinenet.io` | reg.ru | A-записи на 82.23.177.216 |
| `stratum.is` | Orangewebsite | A → 82.23.177.216, HTTPS, почта — Яндекс 360 |
| `stratumuniverse.com` | Orangewebsite | NS icedns, A → 82.23.177.216, HTTPS |
| `stratumworld.com` | Orangewebsite | NS icedns, A → 82.23.177.216, HTTPS |

Не трогаем: MX, SPF, DKIM, DMARC, `mail`, `smtp`, `pop`, корень и `www`
у `offlinenet.io`.

## Публичное

| Что | Где |
|---|---|
| Журнал | `offlinenet.tech` — статика на reg.ru, собирается и выкладывается из `journal/` |
| Репозиторий | GitHub `vdovets/Stratum`, deploy key на сервере |
| Канал | Telegram `@stratum_ai` |
| Почта | `stratum@stratum.is` (Яндекс 360), `alert@offlinenet.io` (reg.ru) |

## Правила дома

1. Порты наружу публикует только NPM (80/443); SSH — 2222. Остальные сервисы
   доступны только внутри Docker-сетей.
2. Версии фиксированные. Исключений нет: `stt` и `search` закреплены
   digest-тегами (2026-12-03).
3. `restart: unless-stopped`, ротация логов 10 МБ × 3 (у `autoheal`, `portal`
   и `stub` — 5 МБ). `no-new-privileges` включён везде, кроме `counter`,
   `beszel-agent` и `portainer`.
4. Секреты — в `.env` или `secrets/` рядом со стеком, не в compose и не в git.
5. Каждый стек — запись в Portainer, в этой карте и в `docs/inventory.md`.
6. Новый объект получает номер в `docs/recon/registry.md` в том же PR.

## Где что лежит

- Репозиторий: `/srv/stratum/volume` (внутри контейнера `dsh` — `/workspace`).
- Стеки и их данные: `/opt/stacks/<имя>`; compose — в Portainer (Stacks).
- Портал: `docs/portal/`, сборка — `python3 docs/portal/build.py`, выкладка —
  `install` в `/opt/stacks/portal/html`.
- Бэкапы: `/opt/backups/restic`, офсайт — `disk:/stratum-backups/`.
- Секреты: `/opt/stacks/<имя>/secrets`, в контейнерах — `/run/secrets`.

## Что дальше

Текущие планы и долги — `docs/backlog.md`. В карту попадает только то, что уже
работает: обещанного «на будущее» здесь нет.

## Change records (проекции; не архитектурные узлы)

<!-- change-records:start -->
- 2026-12-14-e2-guards · feat/e2-guards-29 · PR #1187 · docs/experiments/e2-guards.md, docs/experiments/e2-guards-marks.json, docs/sessions/2026-12-14-e2-guards.md
- 2026-12-22-dispatcher-risk-hardening · feat/dispatcher-risk-hardening-28 · PR #1185 · docs/history/2026-12-22-dispatcher-risk-hardening.md, docs/sessions/2026-12-22-dispatcher-risk-hardening.md
<!-- change-records:end -->
