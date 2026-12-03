# BTC-проект

Рабочая область крипто-проекта: дашборд BTC, сбор и анализ данных, документы.

- **Документы проекта:** [docs/README.md](docs/README.md)
  - [разбор идей Gemini](docs/review-gemini.md)
  - [дорожная карта](docs/roadmap.md)
  - [техническая карта](docs/architecture.md)
  - [исследовательская база](docs/research.md)
- **Прототип дашборда:** [btc-dashboard/](btc-dashboard/) — Node-сервис без зависимостей,
  живой BTC, деривативы, ончейн, новости, уровни, сигналы, AI-сводка (правила/LLM).
- **Превью:** [btc-dashboard/docs/preview-2026-11-30.png](btc-dashboard/docs/preview-2026-11-30.png)

## Статус

- Дашборд развёрнут: `https://btc.offlinenet.io` (Access List `Stratum_admin`).
- Локальный запуск: `http://127.0.0.1:8099`.
- Фаза 1 развёрнута: TimescaleDB + collector (1m 90д / 1h 2г / 1d 10л, funding, OI).
- Следующий шаг — 7 дней наблюдения, затем фаза 2 (сигналы/нода).
- План и технический контур — черновики на утверждение.

## Ветка и состояние

- Ветка: `feat/btc-dashboard` (сохраняется на GitHub).
- Дашборд: `https://btc.offlinenet.io` (Access List).
- База: TimescaleDB, 1m 90д / 1h 2г / 1d 10л; funding 2г; OI live.
- Collector: `btc-collector`, Kuma 16; бэкап `btc-db-dump.timer`.
- Публичная запись: [журнал](https://offlinenet.tech/posts/2026-12-01-crypto-start.html).
- Карта: [crypto-map.md](docs/crypto-map.md); общая карта — `docs/architecture-map.md`.

## Быстрый запуск

```bash
cd btc-dashboard
node server.mjs
# http://127.0.0.1:8099
```

Переменные — в [btc-dashboard/.env.example](btc-dashboard/.env.example).
Тесты: `cd btc-dashboard && node --test`.

## Принципы

Только BTC, только сбор и анализ на этом этапе. Никаких MEV, юзерботов и live-торговли
до отдельных гейтов. Данные — публичные, доступ — только владелец, секреты — вне git.
