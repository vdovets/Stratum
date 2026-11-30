import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../dist/config.js';

test('parseConfig applies defaults', () => {
    const config = parseConfig({});
    assert.equal(config.venue.id, 'binance-spot');
    assert.equal(config.venue.kind, 'spot');
    assert.equal(config.universe.mode, 'top');
    assert.equal(config.universe.size, 30);
    assert.equal(config.universe.quote, 'USDT');
    assert.equal(config.health.port, 8080);
    assert.equal(config.health.staleAfterSeconds, 180);
    assert.equal(config.backfill.days, 730);
    assert.deepEqual(config.symbols, []);
    assert.equal(config.logLevel, 'info');
});

test('parseConfig reads a full mapping', () => {
    const config = parseConfig({
        venue: { id: 'binance-spot', kind: 'spot', ws_url: 'wss://example/stream' },
        universe: { mode: 'manual', size: 5, quote: 'usdt', exclude_bases: ['usdc'] },
        symbols: ['btcusdt'],
        health: { port: 9090, stale_after_seconds: 60 },
        log_level: 'debug',
    });
    assert.equal(config.universe.mode, 'manual');
    assert.equal(config.universe.quote, 'USDT');
    assert.deepEqual(config.universe.excludeBases, ['USDC']);
    assert.deepEqual(config.symbols, ['BTCUSDT']);
    assert.equal(config.health.port, 9090);
    assert.equal(config.logLevel, 'debug');
});

test('parseConfig rejects unknown venue and bad sizes', () => {
    assert.throws(() => parseConfig({ venue: { id: 'kraken' } }), /venue\.id/);
    assert.throws(() => parseConfig({ universe: { size: 0 } }), /universe\.size/);
    assert.throws(() => parseConfig({ health: { port: 99_999 } }), /health\.port/);
    assert.throws(() => parseConfig({ log_level: 'verbose' }), /log_level/);
});
