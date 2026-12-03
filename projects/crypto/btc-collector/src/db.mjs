import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { config } from './config.mjs';

const { Pool } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));

function connectionString() {
  const url = new URL(config.databaseUrl);
  if (config.databasePasswordFile) {
    url.password = fs.readFileSync(config.databasePasswordFile, 'utf8').trim();
  }
  return url.toString();
}

export const pool = new Pool({
  connectionString: connectionString(),
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (error) => {
  console.error('[db] idle client error:', error.message);
});

export async function migrate() {
  const sql = await fsp.readFile(path.join(here, '..', 'sql', '001_schema.sql'), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(4711001)');
    await client.query(sql);
    console.log('[db] migrations applied');
  } finally {
    await client.query('SELECT pg_advisory_unlock(4711001)').catch(() => {});
    client.release();
  }
}

async function insertBatch(table, columns, rows, conflict) {
  if (rows.length === 0) return 0;
  let inserted = 0;
  for (let offset = 0; offset < rows.length; offset += 500) {
    const chunk = rows.slice(offset, offset + 500);
    const params = [];
    const tuples = chunk.map((row) => {
      const placeholders = columns.map((column) => {
        params.push(row[column]);
        return `$${params.length}`;
      });
      return `(${placeholders.join(',')})`;
    });
    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES ${tuples.join(',')} ${conflict}`;
    await pool.query(sql, params);
    inserted += chunk.length;
  }
  return inserted;
}

export async function insertKlines(rows) {
  return insertBatch(
    'klines',
    [
      'venue',
      'symbol',
      'interval',
      'ts',
      'open',
      'high',
      'low',
      'close',
      'volume_base',
      'volume_quote',
      'trades',
      'taker_buy_base',
    ],
    rows,
    `ON CONFLICT (venue, symbol, interval, ts) DO UPDATE SET
       open = EXCLUDED.open,
       high = EXCLUDED.high,
       low = EXCLUDED.low,
       close = EXCLUDED.close,
       volume_base = EXCLUDED.volume_base,
       volume_quote = EXCLUDED.volume_quote,
       trades = EXCLUDED.trades,
       taker_buy_base = EXCLUDED.taker_buy_base,
       ingested_at = now()`,
  );
}

export async function insertFunding(rows) {
  return insertBatch(
    'funding',
    ['venue', 'symbol', 'ts', 'rate', 'interval_hours', 'mark_price', 'index_price', 'next_funding_time'],
    rows,
    `ON CONFLICT (venue, symbol, ts) DO UPDATE SET
       rate = EXCLUDED.rate,
       interval_hours = EXCLUDED.interval_hours,
       mark_price = EXCLUDED.mark_price,
       index_price = EXCLUDED.index_price,
       next_funding_time = EXCLUDED.next_funding_time,
       ingested_at = now()`,
  );
}

export async function insertOpenInterest(rows) {
  return insertBatch(
    'open_interest',
    ['venue', 'symbol', 'ts', 'contracts', 'base', 'usd', 'mark_price'],
    rows,
    `ON CONFLICT (venue, symbol, ts) DO UPDATE SET
       contracts = EXCLUDED.contracts,
       base = EXCLUDED.base,
       usd = EXCLUDED.usd,
       mark_price = EXCLUDED.mark_price,
       ingested_at = now()`,
  );
}

export async function setState(stream, lastTs, rows, meta = null) {
  await pool.query(
    `INSERT INTO collector_state (stream, last_ts, rows, updated_at, meta)
     VALUES ($1, $2, $3, now(), $4)
     ON CONFLICT (stream) DO UPDATE SET
       last_ts = EXCLUDED.last_ts,
       rows = EXCLUDED.rows,
       updated_at = now(),
       meta = EXCLUDED.meta`,
    [stream, lastTs, rows, meta],
  );
}

export async function getState(stream) {
  const { rows } = await pool.query('SELECT * FROM collector_state WHERE stream = $1', [stream]);
  return rows[0] ?? null;
}

export async function getLastCandle(symbol, interval) {
  const { rows } = await pool.query(
    `SELECT ts FROM klines WHERE symbol = $1 AND interval = $2 ORDER BY ts DESC LIMIT 1`,
    [symbol, interval],
  );
  return rows[0]?.ts ?? null;
}

export async function countRows(table) {
  const { rows } = await pool.query(`SELECT count(*)::bigint AS count FROM ${table}`);
  return Number(rows[0].count);
}

export async function closeDb() {
  await pool.end();
}
