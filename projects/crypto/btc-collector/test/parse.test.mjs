import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://test:test@localhost:5432/test';

const { mapKline } = await import('../src/binance.mjs');

test('mapKline converts Binance row', () => {
  const row = [
    1730000000000,
    '100.5',
    '101.5',
    '99.5',
    '101.0',
    '12.5',
    1730000059999,
    '1250.0',
    42,
    '6.2',
    '620.0',
    '0',
  ];
  const candle = mapKline(row, '1m', 'binance-spot', 'BTCUSDT');
  assert.equal(candle.interval, '1m');
  assert.equal(candle.open, 100.5);
  assert.equal(candle.close, 101);
  assert.equal(candle.volume_quote, 1250);
  assert.equal(candle.trades, 42);
  assert.equal(candle.taker_buy_base, 6.2);
  assert.equal(candle.ts.toISOString(), new Date(1730000000000).toISOString());
});

test('mapKline keeps nulls out of numeric fields', () => {
  const candle = mapKline(
    [0, '1', '2', '0.5', '1.5', '3', 0, '4', 1, '1.5', '2', '0'],
    '1h',
    'binance-spot',
    'BTCUSDT',
  );
  for (const key of ['open', 'high', 'low', 'close', 'volume_base', 'volume_quote', 'trades']) {
    assert.ok(Number.isFinite(candle[key]), `${key} must be finite`);
  }
});
