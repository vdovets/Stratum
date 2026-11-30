-- 001: market data schema (TimescaleDB).
-- Prices are stored as double precision: ~15 significant digits, enough for
-- analytics; the exchange remains the source of truth for exact values.

CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS instruments (
    venue      text NOT NULL,
    symbol     text NOT NULL,
    kind       text NOT NULL CHECK (kind IN ('spot', 'perp')),
    base       text NOT NULL,
    quote      text NOT NULL,
    status     text NOT NULL,
    tick_size  double precision,
    lot_size   double precision,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, kind)
);

CREATE TABLE IF NOT EXISTS universe (
    as_of            date NOT NULL,
    venue            text NOT NULL,
    symbol           text NOT NULL,
    rank             int  NOT NULL,
    quote_volume_24h double precision,
    PRIMARY KEY (as_of, venue, symbol)
);

CREATE TABLE IF NOT EXISTS klines_1m (
    venue           text NOT NULL,
    symbol          text NOT NULL,
    kind            text NOT NULL,
    ts              timestamptz NOT NULL,
    open            double precision NOT NULL,
    high            double precision NOT NULL,
    low             double precision NOT NULL,
    close           double precision NOT NULL,
    volume          double precision NOT NULL,
    quote_volume    double precision,
    trades          int,
    taker_buy_base  double precision,
    ingested_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, kind, ts)
);

SELECT create_hypertable('klines_1m', by_range('ts', INTERVAL '7 days'), if_not_exists => TRUE);

ALTER TABLE klines_1m SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'venue, symbol, kind',
    timescaledb.compress_orderby = 'ts DESC'
);

SELECT add_compression_policy('klines_1m', INTERVAL '30 days', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS collector_state (
    venue          text NOT NULL,
    symbol         text NOT NULL,
    stream         text NOT NULL,
    last_event_ts  timestamptz,
    last_closed_ts timestamptz,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (venue, symbol, stream)
);

CREATE OR REPLACE VIEW v_freshness AS
SELECT venue, kind, symbol, max(ts) AS last_closed_ts
FROM klines_1m
GROUP BY venue, kind, symbol;
