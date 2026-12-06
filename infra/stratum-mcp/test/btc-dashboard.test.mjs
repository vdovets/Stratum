import test from 'node:test';
import assert from 'node:assert/strict';
import { createBtcDashboardSource, UpstreamError } from '../src/sources/btc-dashboard.js';

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push(String(url));
    const handler = routes[String(url)] ?? routes['*'];
    if (!handler) throw new Error(`unexpected url ${url}`);
    if (typeof handler === 'function') return handler();
    return { ok: true, status: 200, json: async () => handler };
  };
  impl.calls = calls;
  return impl;
}

const signals = {
  generatedAt: '2026-12-06T04:00:00.000Z',
  signals: [
    {
      id: 'abc',
      createdAt: '2026-12-06T03:50:00.000Z',
      source: { name: '@club', kind: 'telegram' },
      text: 'BTC long 58 000 → 60 000',
      tags: ['свинг'],
    },
    { id: 'def', createdAt: '2026-12-06T03:00:00.000Z', source: 'manual', text: 'вторая запись' },
  ],
};

const dashboard = {
  generatedAt: '2026-12-06T04:05:00.000Z',
  price: { last: 58_500, change24hPct: 1.5, high24h: 59_000, low24h: 57_000 },
  derivatives: { fundingAnnualizedPct: 12.3, basisPct: 0.04, openInterestUsd: 4.2e9, oiChange24hPct: -1.2 },
  market: { btcDominance: 54.1 },
  sources: [
    { id: 'binance', status: 'ok' },
    { id: 'news', status: 'error' },
  ],
};

test('signals: маппинг в контракт и ограничение limit', async () => {
  const fetchImpl = fakeFetch({ 'http://d/api/signals': signals });
  const upstream = createBtcDashboardSource({ baseUrl: 'http://d', fetchImpl });
  const result = await upstream.signals({ limit: 1 });
  assert.equal(result.count, 1);
  assert.equal(result.generated_at, '2026-12-06T04:00:00.000Z');
  assert.deepEqual(result.items[0], {
    id: 'abc',
    ts: '2026-12-06T03:50:00.000Z',
    source: '@club',
    text: 'BTC long 58 000 → 60 000',
    tags: ['свинг'],
  });
});

test('signals: без source.tags — пустой массив, без generatedAt — время записи', async () => {
  const fetchImpl = fakeFetch({ 'http://d/api/signals': { signals: [signals.signals[1]] } });
  const upstream = createBtcDashboardSource({ baseUrl: 'http://d', fetchImpl });
  const result = await upstream.signals({ limit: 5 });
  assert.equal(result.items[0].source, 'manual');
  assert.deepEqual(result.items[0].tags, []);
  assert.equal(result.generated_at, '2026-12-06T03:00:00.000Z');
});

test('snapshot: цена, фандинг, OI, доминация, живые источники', async () => {
  const fetchImpl = fakeFetch({ 'http://d/api/dashboard': dashboard });
  const upstream = createBtcDashboardSource({ baseUrl: 'http://d', fetchImpl });
  const snapshot = await upstream.snapshot();
  assert.deepEqual(snapshot.price, { last: 58_500, change24hPct: 1.5, high24h: 59_000, low24h: 57_000 });
  assert.deepEqual(snapshot.funding, { annualizedPct: 12.3, basisPct: 0.04 });
  assert.deepEqual(snapshot.oi, { usd: 4.2e9, change24hPct: -1.2 });
  assert.deepEqual(snapshot.dominance, { btcPct: 54.1 });
  assert.equal(snapshot.updated_at, '2026-12-06T04:05:00.000Z');
  assert.deepEqual(snapshot.sources, ['binance']);
});

test('кэш: два вызова в окне — один запрос к дашборду', async () => {
  const fetchImpl = fakeFetch({ 'http://d/api/signals': signals });
  const upstream = createBtcDashboardSource({ baseUrl: 'http://d', fetchImpl, cacheMs: 10_000 });
  await upstream.signals({ limit: 1 });
  await upstream.signals({ limit: 1 });
  assert.equal(fetchImpl.calls.length, 1);
});

test('ошибки дашборда — UpstreamError без путей и стектрейсов', async () => {
  const unreachable = createBtcDashboardSource({
    baseUrl: 'http://d',
    fetchImpl: async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:8099');
    },
  });
  await assert.rejects(() => unreachable.signals({}), (error) => {
    assert.ok(error instanceof UpstreamError);
    assert.equal(error.message, 'дашборд недоступен');
    return true;
  });

  const http500 = createBtcDashboardSource({
    baseUrl: 'http://d',
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  });
  await assert.rejects(() => http500.snapshot(), /HTTP 503/);

  const broken = createBtcDashboardSource({
    baseUrl: 'http://d',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } }),
  });
  await assert.rejects(() => broken.snapshot(), /не JSON/);
});

test('пустой ответ дашборда не валит инструмент', async () => {
  const upstream = createBtcDashboardSource({ baseUrl: 'http://d', fetchImpl: fakeFetch({ 'http://d/api/dashboard': {} }) });
  const snapshot = await upstream.snapshot();
  assert.equal(snapshot.price.last, null);
  assert.deepEqual(snapshot.sources, []);
  assert.equal(snapshot.updated_at, null);
});
