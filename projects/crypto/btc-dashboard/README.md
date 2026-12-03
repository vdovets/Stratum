# btc-dashboard

Персональный дашборд BTC: цена, деривативы, ончейн, новости, уровни и сценарии,
лента сигналов клубов, сводка по правилам или через LLM.

- Node 24, без npm-зависимостей.
- Публичные API: Binance Spot/Futures, Bybit, mempool.space, CoinGecko,
  alternative.me, RSS.
- Живой поток Binance → SSE для браузера.
- Данные сигналов — JSON в `data/` (временное хранилище до Postgres).

## Запуск

```bash
cp .env.example .env
node server.mjs
```

Открыть `http://127.0.0.1:8099`.

В Docker:

```bash
docker build -t stratum/btc-dashboard:0.2.0 .
docker run --rm -p 8099:8099 --env-file .env stratum/btc-dashboard:0.2.0
```

## Переменные

| Переменная | По умолчанию | Смысл |
|---|---|---|
| `PORT` | 8099 | порт приложения |
| `REFRESH_MS` | 60000 | частота опроса API |
| `DATA_DIR` | ./data | JSON-хранилище |
| `SIGNAL_TOKEN` | — | токен для POST/DELETE сигналов; пусто = только localhost |
| `TG_CHANNELS` | — | публичные каналы через `t.me/s` (выключено по умолчанию) |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | — | OpenAI-совместимый endpoint для сводки |
| `TZ` | Europe/Moscow | часовой пояс подписей |

## API

| Метод | Путь | Что |
|---|---|---|
| GET | `/api/dashboard` | полный снимок состояния |
| GET | `/api/live` | SSE: цена/фандинг |
| GET | `/api/signals` | лента сигналов |
| POST | `/api/signals` | добавить сигнал (токен) |
| DELETE | `/api/signals/:id` | удалить (токен) |
| POST | `/api/refresh` | принудительное обновление (токен) |
| GET | `/healthz` | процесс + источники |
| GET | `/readyz` | готовность данных |

Пример:

```bash
curl -X POST http://127.0.0.1:8099/api/signals \
  -H 'content-type: application/json' \
  -d '{"source":"@club","text":"BTC лонг от 58 200, цели 59 400 / 60 200, стоп 57 600"}'
```

## Важно про Telegram

Импорт через `t.me/s` — scraping, и Telegram ToS ограничивает автоматический сбор
и использование данных для ИИ. Для личного дашборда риск ниже, но **по умолчанию
импорт выключен**. Предпочтительный путь — пересылка поста владельцем в бота
(см. [../docs/review-gemini.md](../docs/review-gemini.md), п. 7).

## Безопасность

- Нет встроенной аутентификации: ставить только за NPM Access List / VPN.
- Секреты — в `.env`, не в git.
- Публичные данные Binance — для личного анализа, не для перепродажи.

## Тесты

```bash
node --test
```

## Дальше

Текущий прототип — «витрина» фазы 0. Следующие шаги (Postgres, коллектор, сигналы,
AI-сводка) — в [../docs/roadmap.md](../docs/roadmap.md).
