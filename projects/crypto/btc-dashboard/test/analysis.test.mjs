import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnalysis, pivots, volumeProfile } from '../src/analysis.mjs';
import { ema, rsi, realizedVolatility } from '../src/indicators.mjs';

function makeCandles(count, start = 50_000, step = 100) {
  return Array.from({ length: count }, (_, index) => {
    const base = start + index * step;
    return {
      t: Date.UTC(2026, 0, 1) + index * 86_400_000,
      o: base,
      h: base + 300,
      l: base - 300,
      c: base + 50,
      v: 100 + index,
      qv: (100 + index) * base,
    };
  });
}

test('ema and rsi return aligned series', () => {
  const values = Array.from({ length: 60 }, (_, index) => 100 + index);
  const line = ema(values, 20);
  assert.equal(line.length, values.length);
  assert.equal(line[18], null);
  assert.ok(line.at(-1) > line[20]);
  const r = rsi(values, 14);
  assert.equal(r.at(-1), 100);
});

test('realizedVolatility is low for a straight line', () => {
  const closes = Array.from({ length: 30 }, (_, index) => 100 + index);
  assert.ok(realizedVolatility(closes) < 5);
});

test('pivots find local extremes', () => {
  const candles = makeCandles(20, 50_000, 1).map((candle, index) => {
    if (index === 10) return { ...candle, h: 99_000, l: 49_000 };
    return candle;
  });
  const result = pivots(candles, 2);
  assert.ok(result.highs.some((point) => point.index === 10));
});

test('volumeProfile keeps POC inside the observed range', () => {
  const candles = makeCandles(50, 50_000, 50);
  const profile = volumeProfile(candles, 20);
  assert.ok(profile.poc >= 49_000 && profile.poc <= 56_000);
  assert.ok(profile.low < profile.high);
});

test('buildAnalysis produces sides, trend and scenarios', () => {
  const candles1d = makeCandles(260, 40_000, 80);
  const candles4h = makeCandles(400, 58_000, 10);
  const price = {
    last: 58_800,
    change24hPct: -2,
    high24h: 61_000,
    low24h: 58_400,
  };
  const analysis = buildAnalysis({
    candles1d,
    candles4h,
    price,
    derivatives: { fundingAnnualizedPct: 30, basisPct: 0.01, longShortRatio: 3, longAccountPct: 75, oiChange24hPct: 6 },
    sentiment: { value: 19, label: 'Extreme Fear', change7d: 5 },
    onchain: { difficultyChangePct: -8 },
    market: { btcDominance: 57 },
  });
  assert.ok(analysis.levels.supports.every((level) => level.price < price.last));
  assert.ok(analysis.levels.resistances.every((level) => level.price > price.last));
  assert.ok(['bull', 'bear', 'neutral'].includes(analysis.trend.tone));
  assert.ok(analysis.scenarios.length >= 2);
  assert.ok(Array.isArray(analysis.contradictions));
});
