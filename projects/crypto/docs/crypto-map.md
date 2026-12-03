# Карта крипто-блока

- Дата: 2026-12-01
- Ветка: `feat/btc-dashboard`
- Статус: фаза 1 развёрнута, ждём 7 дней наблюдения.
- Связано: [roadmap.md](roadmap.md), [architecture.md](architecture.md),
  [data-sources.md](data-sources.md), [btc-node.md](btc-node.md).

## 1. Схема

```mermaid
flowchart LR
    BIN[Binance Spot / Futures] -->|REST + WS 1m| COL[btc-collector]
    BYB[Bybit] -.->|cross-check| COL
    MEM[mempool.space] -.->|fallback| COL
    FRED[FRED / EIA] -.->|фаза 2| MACRO[macro-слой]
    DEFI[DeFiLlama] -.->|фаза 3| MACRO
    NODE[своя BTC-нода] -.->|фаза 2| COL

    COL -->|klines / funding / OI| DB[(TimescaleDB<br/>btc-db)]
    DB --> API[BTC dashboard API]
    API --> UI[btc.offlinenet.io]
    NPM[NPM + Access List] --> UI

    TG[пересылка поста в бота] -.->|фаза 2| SIG[signal ingest]
    TV[TradingView webhook] -.->|фаза 2| SIG
    SIG -.-> DB
    DB -.-> AI[AI-сводка / research inbox]

    COL -.-> KUMA[Uptime Kuma 16]
    API -.-> KUMA2[Uptime Kuma 15]
    DB -.-> DUMP[btc-db-dump.timer]
    DUMP -.-> RESTIC[restic]
```

## 2. Компоненты

| Компонент | Что делает | Образ / сеть | Где видно |
|---|---|---|---|
| `btc-dashboard` | UI + API, live-цены | `stratum/btc-dashboard:0.2.1`, `proxy_net` | `btc.offlinenet.io` |
| `btc-db` | TimescaleDB, рынок и деривативы | `timescale/timescaledb:2.31.2-pg17`, `btc_internal` | Portainer, `btc-db` |
| `btc-collector` | сбор, бэкфилл, live 1m, funding/OI | `stratum/btc-collector:0.1.2`, `btc_internal` + `proxy_net` | Portainer, Kuma 16 |
| `NPM` | HTTPS + Access List | `nginx-proxy-manager` | `nginx.offlinenet.io` |
| `Kuma` | доступность, 401/200 | `uptime-kuma` | `status.offlinenet.io` |
| `btc-db-dump.timer` | дамп БД 03:10 | systemd | `/opt/stacks/btc/backup` |

## 3. Данные

| Таблица | Что | Глубина |
|---|---|---|
| `klines` | 1m/1h/1d OHLCV | 90 дней / 2 года / 10 лет |
| `funding` | ставка, mark/index, интервал | 2 года |
| `open_interest` | OI в контрактах/базе/USD | ~20 дней + live |
| `collector_state` | докуда дошли | — |

- Схема: `projects/crypto/btc-collector/sql/001_schema.sql`.
- Backfill: 129 600 × 1m, 17 520 × 1h, 3 393 × 1d, 2 191 funding, ~501 OI.
- Live: WS 1m + снимок funding/OI каждые 5 минут.
- Restore: проверен, counts совпали.

## 4. Источники

| Источник | Роль | Фаза |
|---|---|---|
| Binance Spot | цена, свечи, объёмы | сейчас |
| Binance Futures | funding, OI, L/S | сейчас |
| Bybit | cross-check | сейчас |
| mempool.space | комиссии, мемпул, хешрейт | сейчас (fallback) |
| CoinGecko / CMC | капитализация, доминация | сейчас |
| RSS | новости | сейчас |
| FRED / EIA | нефть, ставки, CPI | 2 |
| DeFiLlama | стейблкоины, TVL | 3 |
| своя нода | блоки, мемпул, RPC | 2 |
| CoinGlass | ликвидации | 2 (опция) |
| CryptoQuant / Glassnode | нетфлоу | 3 (опция) |
| Deribit | опционы | 3 |

Полная матрица — [data-sources.md](data-sources.md).

## 5. Границы

- Наружу — только `btc.offlinenet.io` через NPM + Access List.
- БД не публикует порт; коллектор не публикует порт.
- Секреты — `/opt/stacks/btc/secrets` (600), не в git.
- Нет торговли и API-ключей биржи с правами на счёт.
- Нет юзерботов/скрапинга клубов в MVP.

## 6. Что дальше

1. 7 дней без пропусков → G1.
2. Переключить график на БД (сейчас UI читает live API).
3. Нода: N100, RPC → коллектор, `mempool.btc.offlinenet.io`.
4. Сигналы: TradingView webhook + пересылка в бота.
5. Research inbox: YouTube/статьи → выжимка → журнал.

## 7. Ссылки

- [README проекта](../README.md)
- [Roadmap](roadmap.md)
- [Архитектура](architecture.md)
- [Источники](data-sources.md)
- [Карта рынка](market-map.md)
- [Нода](btc-node.md)
- [Цены на железо](node-market-2026-11-30.md)
- [Research inbox](research-inbox.md)
- [Разбор Gemini](review-gemini.md)
- [Разбор данных/моделей](review-data-models.md)
