import test from 'node:test';
import assert from 'node:assert/strict';
import { buildKlineInsert, toKlineRow } from '../dist/writer.js';

const kline = {
    symbol: 'BTCUSDT',
    openTime: 1_796_026_680_000,
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 10,
    quoteVolume: 15,
    trades: 3,
    takerBuyBase: 6,
};

test('toKlineRow maps exchange fields into columns', () => {
    const row = toKlineRow('binance-spot', 'spot', kline);
    assert.equal(row.venue, 'binance-spot');
    assert.equal(row.kind, 'spot');
    assert.equal(row.ts, kline.openTime);
    assert.equal(row.quoteVolume, 15);
});

test('buildKlineInsert produces 12 placeholders per row and upserts', () => {
    const { text, values } = buildKlineInsert([
        toKlineRow('binance-spot', 'spot', kline),
        toKlineRow('binance-spot', 'spot', { ...kline, symbol: 'ETHUSDT' }),
    ]);

    assert.equal(values.length, 24);
    assert.match(text, /\(\$1, \$2, \$3, \$4, \$5, \$6, \$7, \$8, \$9, \$10, \$11, \$12\)/);
    assert.match(text, /\(\$13, \$14, \$15,/);
    assert.match(text, /ON CONFLICT \(venue, symbol, kind, ts\) DO UPDATE/);
});
