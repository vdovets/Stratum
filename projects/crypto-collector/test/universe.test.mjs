import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInstrumentInsert, pickSymbols, resolveManualSymbols } from '../dist/universe.js';

const symbol = (name, base, quote, status = 'TRADING') => ({
    symbol: name,
    base,
    quote,
    status,
    tickSize: 0.01,
    lotSize: 0.001,
});

const symbols = [
    symbol('BTCUSDT', 'BTC', 'USDT'),
    symbol('ETHUSDT', 'ETH', 'USDT'),
    symbol('SOLUSDT', 'SOL', 'USDT'),
    symbol('USDCUSDT', 'USDC', 'USDT'),
    symbol('ETHBTC', 'ETH', 'BTC'),
    symbol('OLDUSDT', 'OLD', 'USDT', 'BREAK'),
    symbol('DENYUSDT', 'DENY', 'USDT'),
];

const tickers = [
    { symbol: 'BTCUSDT', quoteVolume: 9_000 },
    { symbol: 'ETHUSDT', quoteVolume: 8_000 },
    { symbol: 'SOLUSDT', quoteVolume: 7_000 },
    { symbol: 'USDCUSDT', quoteVolume: 100_000 },
    { symbol: 'ETHBTC', quoteVolume: 100_000 },
    { symbol: 'OLDUSDT', quoteVolume: 100_000 },
    { symbol: 'DENYUSDT', quoteVolume: 100_000 },
];

const options = {
    quote: 'USDT',
    size: 10,
    minQuoteVolume24h: 1_000,
    excludeBases: ['USDC'],
    denySymbols: ['DENYUSDT'],
};

test('pickSymbols filters status, quote, stablecoin bases, deny list and volume', () => {
    const picked = pickSymbols(symbols, tickers, options);
    assert.deepEqual(picked, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
});

test('pickSymbols ranks by 24h quote volume and honors size', () => {
    const picked = pickSymbols(symbols, tickers, { ...options, size: 2 });
    assert.deepEqual(picked, ['BTCUSDT', 'ETHUSDT']);
});

test('pickSymbols requires the symbol to have a ticker', () => {
    const picked = pickSymbols(symbols, tickers.filter((item) => item.symbol !== 'SOLUSDT'), options);
    assert.deepEqual(picked, ['BTCUSDT', 'ETHUSDT']);
});

test('resolveManualSymbols keeps only trading instruments', () => {
    const picked = resolveManualSymbols(symbols, ['btcusdt', 'NOPEUSDT', 'OLDUSDT']);
    assert.deepEqual(picked, ['BTCUSDT']);
});

test('buildInstrumentInsert matches columns and placeholders', () => {
    const rows = [
        { venue: 'binance-spot', symbol: 'BTCUSDT', kind: 'spot', base: 'BTC', quote: 'USDT', status: 'TRADING', tickSize: 0.01, lotSize: 0.001 },
        { venue: 'binance-spot', symbol: 'ETHUSDT', kind: 'spot', base: 'ETH', quote: 'USDT', status: 'TRADING', tickSize: 0.01, lotSize: 0.001 },
    ];
    const { text, values } = buildInstrumentInsert(rows);
    assert.equal(values.length, 16);
    assert.match(text, /\(\$1, \$2, \$3, \$4, \$5, \$6, \$7, \$8\)/);
    assert.match(text, /\(\$9, \$10, \$11, \$12, \$13, \$14, \$15, \$16\)/);
    assert.match(text, /ON CONFLICT \(venue, symbol, kind\) DO UPDATE/);
});
