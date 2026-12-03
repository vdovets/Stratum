-- BTC collector schema. Идемпотентно: можно запускать на каждом старте.
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS instruments (
  venue text NOT NULL,
  symbol text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('spot', 'perp')),
  base text NOT NULL,
  quote text NOT NULL,
  tick_size double precision,
  lot_size double precision,
  status text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, kind)
);

CREATE TABLE IF NOT EXISTS klines (
  venue text NOT NULL,
  symbol text NOT NULL,
  interval text NOT NULL,
  ts timestamptz NOT NULL,
  open double precision NOT NULL,
  high double precision NOT NULL,
  low double precision NOT NULL,
  close double precision NOT NULL,
  volume_base double precision NOT NULL,
  volume_quote double precision,
  trades integer,
  taker_buy_base double precision,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, interval, ts)
);

SELECT create_hypertable('klines', by_range('ts', INTERVAL '30 days'), if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS klines_lookup ON klines (symbol, interval, ts DESC);

CREATE TABLE IF NOT EXISTS funding (
  venue text NOT NULL,
  symbol text NOT NULL,
  ts timestamptz NOT NULL,
  rate double precision NOT NULL,
  interval_hours integer NOT NULL DEFAULT 8,
  mark_price double precision,
  index_price double precision,
  next_funding_time timestamptz,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, ts)
);
SELECT create_hypertable('funding', by_range('ts', INTERVAL '90 days'), if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS funding_lookup ON funding (symbol, ts DESC);

CREATE TABLE IF NOT EXISTS open_interest (
  venue text NOT NULL,
  symbol text NOT NULL,
  ts timestamptz NOT NULL,
  contracts double precision,
  base double precision,
  usd double precision,
  mark_price double precision,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue, symbol, ts)
);
SELECT create_hypertable('open_interest', by_range('ts', INTERVAL '90 days'), if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS oi_lookup ON open_interest (symbol, ts DESC);

CREATE TABLE IF NOT EXISTS collector_state (
  stream text PRIMARY KEY,
  last_ts timestamptz,
  rows bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  meta jsonb
);
