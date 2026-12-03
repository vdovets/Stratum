# btc-collector

Сборщик BTC: Binance Spot/Futures → TimescaleDB.

- 1m/1h/1d свечи (backfill 90д / 2г / 10л);
- funding и OI (backfill 2г / 30д, дальше live);
- live WS 1m + REST-снимки каждые 5 минут;
- `/healthz`, `/readyz`, `/metrics`.

## Запуск

```bash
export DATABASE_URL=postgres://crypto:password@localhost:5432/crypto
node src/main.mjs
```

Схема применяется автоматически при старте (`sql/001_schema.sql`).

## Docker

```bash
docker build -t stratum/btc-collector:0.1.2 .
```

## Переменные

| Переменная | По умолчанию |
|---|---|
| `DATABASE_URL` | `postgres://crypto@db:5432/crypto` |
| `DATABASE_PASSWORD_FILE` | `/run/secrets/db_password` (в стеке) |
| `PORT` | 8080 |
| `SYMBOL` | BTCUSDT |
| `BACKFILL_1M_DAYS` | 90 |
| `BACKFILL_1H_DAYS` | 730 |
| `BACKFILL_1D_DAYS` | 3650 |
| `BACKFILL_FUNDING_DAYS` | 730 |
| `BACKFILL_OI_DAYS` | 30 |

## Важно

- Binance Futures WS из Германии не отдаёт данные; используется REST.
- OI-история у Binance — только 30 дней; дальше пишем live-снимки.
- `readyz` = 503, если последняя 1m-свеча старше 180 с.
