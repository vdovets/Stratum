import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReadiness } from '../dist/health.js';

const now = 1_800_000_000_000;
const staleAfterMs = 180_000;

test('readiness is ok when every symbol is fresh', () => {
    const result = evaluateReadiness({
        now,
        staleAfterMs,
        symbols: ['BTCUSDT', 'ETHUSDT'],
        lastClosed: new Map([
            ['BTCUSDT', now - 60_000],
            ['ETHUSDT', now - 120_000],
        ]),
        dbOk: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.worstLagMs, 120_000);
    assert.deepEqual(result.stale, []);
});

test('readiness fails when a symbol is stale', () => {
    const result = evaluateReadiness({
        now,
        staleAfterMs,
        symbols: ['BTCUSDT', 'ETHUSDT'],
        lastClosed: new Map([['BTCUSDT', now - 60_000]]),
        dbOk: true,
    });
    assert.equal(result.ok, false);
    assert.deepEqual(result.missing, ['ETHUSDT']);
});

test('readiness fails on stale data and on db errors', () => {
    const stale = evaluateReadiness({
        now,
        staleAfterMs,
        symbols: ['BTCUSDT'],
        lastClosed: new Map([['BTCUSDT', now - 10 * 60_000]]),
        dbOk: true,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.stale.length, 1);

    const dbDown = evaluateReadiness({
        now,
        staleAfterMs,
        symbols: ['BTCUSDT'],
        lastClosed: new Map([['BTCUSDT', now]]),
        dbOk: false,
    });
    assert.equal(dbDown.ok, false);
});

test('readiness fails when the universe is empty', () => {
    const result = evaluateReadiness({
        now,
        staleAfterMs,
        symbols: [],
        lastClosed: new Map(),
        dbOk: true,
    });
    assert.equal(result.ok, false);
});
