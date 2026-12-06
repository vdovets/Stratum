import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry, AVAILABLE_MODULES } from '../src/modules/index.js';

const fakeSource = { signals: async () => ({}), snapshot: async () => ({}) };

test('реестр: модуль btc объявляет оба generic-инструмента', () => {
  const registry = createRegistry({ modules: ['btc'], btcDashboard: fakeSource });
  assert.deepEqual(AVAILABLE_MODULES, ['btc']);
  assert.equal(registry.summary(), 'btc@0.1.0');
  assert.deepEqual(registry.modules[0].tools.sort(), ['market_snapshot', 'recent_signals']);
  assert.equal(registry.list(['*']).length, 2);
});

test('реестр: без включённых модулей инструментов нет', () => {
  const registry = createRegistry({ modules: [], btcDashboard: fakeSource });
  assert.equal(registry.summary(), '—');
  assert.deepEqual(registry.list(['*']), []);
  assert.equal(registry.find('recent_signals'), null);
});

test('allow: *, точное имя, модуль и <модуль>.*', () => {
  const registry = createRegistry({ modules: ['btc'], btcDashboard: fakeSource });
  assert.equal(registry.allows(['*'], 'recent_signals', 'btc'), true);
  assert.equal(registry.allows(['recent_signals'], 'recent_signals', 'btc'), true);
  assert.equal(registry.allows(['recent_signals'], 'market_snapshot', 'btc'), false);
  assert.equal(registry.allows(['btc'], 'market_snapshot', 'btc'), true);
  assert.equal(registry.allows(['btc.*'], 'market_snapshot', 'btc'), true);
  assert.equal(registry.allows(['research'], 'market_snapshot', 'btc'), false);
  assert.equal(registry.allows([], 'market_snapshot', 'btc'), false);
});

test('list: клиент с узким allow видит подмножество', () => {
  const registry = createRegistry({ modules: ['btc'], btcDashboard: fakeSource });
  assert.deepEqual(registry.list(['recent_signals']).map((tool) => tool.name), ['recent_signals']);
  assert.deepEqual(registry.list(['btc']).map((tool) => tool.name).sort(), ['market_snapshot', 'recent_signals']);
});
