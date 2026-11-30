# Карта проекта Stratum

Обновлено: 2026-12-01.

## Схема

```mermaid
flowchart TB
    U[Интернет] -->|80 / 443| NPM[Nginx Proxy Manager<br/>nginx.offlinenet.io]
    NPM -->|Access List| PORTAL[Портал<br/>core.offlinenet.io]
    NPM -->|Access List| BTC[BTC dashboard<br/>btc.offlinenet.io]
    NPM -->|Access List| DZ[Dozzle<br/>logs.offlinenet.io]
    NPM -->|Access List| SEARX[SearXNG<br/>searxng.offlinenet.io]
    NPM -->|прокси| PA[Portainer<br/>infra.offlinenet.io]
    NPM -->|прокси| KU[Uptime Kuma<br/>status.offlinenet.io]
    NPM -->|прокси| CS[VS Code Server<br/>code.offlinenet.io]
    NPM -->|прокси| AG[DSH Web<br/>agents.offlinenet.io]

    subgraph HOST[Сервер stratum — Ubuntu 26.04, 6 vCPU / 12 ГБ / 160 ГБ]
        subgraph PROXY[сеть proxy_net]
            NPM
            PA
            KU
            DZ
            SEARX
            CS
            AG
            BTCAPI[BTC API / UI]
            COL[BTC collector]
        end
        subgraph BTCNET[сеть btc_internal]
            DB[(TimescaleDB<br/>klines / funding / OI)]
            COL
            BTCAPI
        end
        subgraph ST_BTC[стек btc]
            BTCAPI
            DB
            COL
        end
        subgraph ST_AGENT[стек dsh + tgbridge]
            AG
            TB[Telegram bot]
        end
    end

    BIN[Binance Spot / Futures] --> COL
    BYB[Bybit] --> COL
    MEM[mempool.space] --> COL
    COL --> DB
    DB -. фаза 2 .-> BTCAPI
    KU -.-> BTCAPI
    KU -.-> COL
    RESTIC[restic] -.-> DB
    TB <--> AG
```

## Точки входа

| Адрес | Сервис | Доступ |
|---|---|---|
| `btc.offlinenet.io` | BTC dashboard | Access List `Stratum_admin` |
| `core.offlinenet.io` | Портал, карта сервисов | Access List |
| `logs.offlinenet.io` | Dozzle, логи контейнеров | Access List |
| `agents.offlinenet.io` | DSH Web, агент | токен/сессия |
| `status.offlinenet.io` | Uptime Kuma | логин Kuma |
| `infra.offlinenet.io` | Portainer | логин Portainer |
| `nginx.offlinenet.io` | NPM | логин NPM |
| `code.offlinenet.io` | VS Code Server | пароль |
| `searxng.offlinenet.io` | SearXNG + история | Access List |
| `82.23.177.216:2222` | SSH | ключ |

Снаружи открыты только 80/443 и SSH 2222. Порты приложений не публикуются.

## Стеки

| Стек | Контейнеры | Образы |
|---|---|---|
| `infra` | npm, autoheal | `jc21/nginx-proxy-manager:2.17.1`, `willfarrell/autoheal:1.2.0` |
| `monitor` | kuma, dozzle | `louislam/uptime-kuma:2.5.12`, `amir20/dozzle:v8.14.12` |
| `code` | code | `codercom/code-server:4.146.0` |
| `dsh` | dsh | `stratum/dsh:0.2.2-rc.5-pwm` |
| `tgbridge` | tgbridge | `stratum/dsh:0.2.2-rc.5-pwm` |
| `stt` | stt | whisper ASR, `small` |
| `search` | search | `searxng/searxng` |
| `search-mcp` | search-mcp | `node:22-alpine` |
| `portal` | portal | `nginx:1.27-alpine` |
| `beszel` | beszel, beszel-agent | `beszel:0.21.2` |
| `btc` | btc-dashboard, btc-db, btc-collector | `stratum/btc-dashboard:0.2.1`, `timescale/timescaledb:2.31.2-pg17`, `stratum/btc-collector:0.1.2` |
| `stub` | stub | `nginx:1.27-alpine` |

Файлы стеков — `/opt/stacks/<имя>/docker-compose.yml`; исходники — `infra/`.
Данные `btc` — `/opt/stacks/btc/pgdata` и `/opt/stacks/btc/data`.

## Крипто-блок

| Что | Где | Состояние |
|---|---|---|
| BTC dashboard | `https://btc.offlinenet.io` | live, Access List |
| TimescaleDB | `btc-db`, сеть `btc_internal` | 1m 90д / 1h 2г / 1d 10л |
| Collector | `btc-collector` | WS 1m, funding/OI каждые 5 мин |
| Бэкап | `btc-db-dump.timer` | 03:10, 7 дампов, restore проверен |
| Мониторы | Kuma 15, 16 | dashboard 401, collector 200 |
| Документация | `projects/crypto/docs/` | разбор, roadmap, источники, карта |
| Нода | план | [btc-node.md](../projects/crypto/docs/btc-node.md) |
| Сигналы | план | TradingView webhook / пересылка в бота |

Подробная схема — [projects/crypto/docs/crypto-map.md](../projects/crypto/docs/crypto-map.md).

## Агент и бот

```
Telegram ⇄ tgbridge (тонкий клиент)
              │ HTTP /api + WS
              ▼
        процесс dsh web — агенты, сессии, инструменты
              ▲
              │ тот же канал
        браузер владельца (agents.offlinenet.io)
```

- Модели: DeepSeek Flash (parent), OpenRouter (DeepSeek Chat, Gemini 2.5 Flash,
  Claude 3.7 Sonnet) — выбор в новых сессиях.
- Kuma: `Telegram bot` (`http://tgbridge:8098/health`).
- Подробности — `docs/telegram-bridge.md`.

## Домены

| Домен | DNS | Что |
|---|---|---|
| `offlinenet.io` | reg.ru | корень и почта на шаред-хостинге |
| `*.offlinenet.io` | reg.ru | A → 82.23.177.216 |
| `btc.offlinenet.io` | reg.ru | BTC dashboard |
| `status`, `infra`, `nginx`, `core`, `logs`, `code`, `agents`, `searxng`, `beszel` | reg.ru | сервисы |
| `offlinenet.tech` | reg.ru | публичный журнал |
| `stratum.is` | Orangewebsite | парадный домен, заглушка |

Не трогаем MX/SPF/DKIM/DMARC, `mail`, `smtp`, `pop`, корень и `www`.

## Что дальше

1. 7 дней наблюдения за collector, затем G1.
2. Своя BTC-нода (N100), `mempool.btc.offlinenet.io`.
3. Сигналы: TradingView webhook + пересылка в бота.
4. Research inbox (Comet/YouTube).
5. Публичный API — только после стабильного контура и лицензионной проверки.
