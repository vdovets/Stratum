import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/modules/index.js';
import { createRpcHandler } from '../src/mcp.js';
import { UpstreamError } from '../src/sources/btc-dashboard.js';

const okSignals = ({ limit } = {}) => ({
  items: [{ id: 'a', ts: '2026-12-06T03:00:00.000Z', source: '@club', text: 'BTC long', tags: [] }].slice(0, limit ?? 1),
  count: 1,
  generated_at: '2026-12-06T03:00:00.000Z',
});

function setup({ signals, snapshot, maxResponseBytes, modules = ['btc'] } = {}) {
  const audits = [];
  const source = {
    signals: async (args) => (signals ? signals(args) : okSignals(args)),
    snapshot: async () => (snapshot ? snapshot() : { price: { last: 58_000 }, updated_at: null, sources: [] }),
  };
  const registry = createRegistry({ modules, btcDashboard: source });
  const audit = { write: async (entry) => audits.push(entry) };
  const rpc = createRpcHandler({ registry, audit, maxResponseBytes, now: () => 0 });
  return { rpc, audits, registry };
}

test('initialize: договариваемся о версии протокола, tools, instructions', async () => {
  const { rpc } = setup();
  const requested = await rpc.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, { client: 'dsh' });
  assert.equal(requested.result.protocolVersion, '2025-03-26');
  assert.equal(requested.result.serverInfo.version, '0.1.0');
  const unknown = await rpc.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, { client: 'dsh' });
  assert.equal(unknown.result.protocolVersion, '2026-07-28');
  assert.deepEqual(requested.result.capabilities, { tools: { listChanged: false } });
  assert.equal(requested.result.serverInfo.name, 'stratum-mcp');
  assert.ok(requested.result.instructions.length > 0);
});

test('tools/list: ровно два инструмента модуля btc', async () => {
  const { rpc } = setup();
  const reply = await rpc.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { client: 'dsh' });
  assert.deepEqual(reply.result.tools.map((tool) => tool.name).sort(), ['market_snapshot', 'recent_signals']);
  for (const tool of reply.result.tools) assert.equal(tool.inputSchema.type, 'object');
});

test('allow: клиент видит только разрешённые инструменты', async () => {
  const { rpc } = setup();
  const narrow = await rpc.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, { client: 'perplexity', allow: ['recent_signals'] });
  assert.deepEqual(narrow.result.tools.map((tool) => tool.name), ['recent_signals']);

  const byModule = await rpc.handle({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { client: 'dsh', allow: ['btc'] });
  assert.equal(byModule.result.tools.length, 2);
});

test('allow: запрещённый вызов — как неизвестный инструмент + not_allowed в аудите', async () => {
  const { rpc, audits } = setup();
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'market_snapshot', arguments: {} } },
    { client: 'perplexity', allow: ['recent_signals'] },
  );
  assert.equal(reply.error.code, -32602);
  assert.equal(reply.error.message, 'неизвестный инструмент: market_snapshot');
  assert.equal(audits[0].status, 'not_allowed');
});

test('tools/call recent_signals: данные в text, аудит с хешем аргументов', async () => {
  const { rpc, audits } = setup();
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'recent_signals', arguments: { limit: 1 } } },
    { client: 'dsh' },
  );
  assert.equal(reply.result.isError, false);
  assert.equal(JSON.parse(reply.result.content[0].text).count, 1);
  assert.equal(audits[0].client, 'dsh');
  assert.equal(audits[0].tool, 'recent_signals');
  assert.match(audits[0].args_hash, /^[a-f0-9]{16}$/);
  assert.equal(audits[0].status, 'ok');
});

test('market_snapshot: market=btc работает, другой рынок — -32602', async () => {
  const { rpc } = setup();
  const ok = await rpc.handle(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'market_snapshot', arguments: { market: 'btc' } } },
    { client: 'dsh' },
  );
  assert.equal(JSON.parse(ok.result.content[0].text).price.last, 58_000);

  const bad = await rpc.handle(
    { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'market_snapshot', arguments: { market: 'eth' } } },
    { client: 'dsh' },
  );
  assert.equal(bad.error.code, -32602);
  assert.match(bad.error.message, /market=btc/);
});

test('неизвестный инструмент — ошибка и unknown_tool в аудите', async () => {
  const { rpc, audits } = setup();
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'drop_all', arguments: {} } },
    { client: 'dsh' },
  );
  assert.equal(reply.error.code, -32602);
  assert.equal(audits[0].status, 'unknown_tool');
});

test('limit вне 1..50 — ошибка -32602', async () => {
  const { rpc } = setup();
  for (const limit of [0, 51, -5, 2.5, '10']) {
    const reply = await rpc.handle(
      { jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'recent_signals', arguments: { limit } } },
      { client: 'dsh' },
    );
    assert.equal(reply.error.code, -32602, `limit=${limit}`);
  }
});

test('аргументы не объект — ошибка -32602', async () => {
  const { rpc } = setup();
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'recent_signals', arguments: [1] } },
    { client: 'dsh' },
  );
  assert.equal(reply.error.code, -32602);
});

test('ошибка источника → isError без стектрейсов', async () => {
  const { rpc, audits } = setup({
    signals: () => {
      throw new UpstreamError('дашборд недоступен');
    },
  });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
    { client: 'dsh' },
  );
  assert.equal(reply.result.isError, true);
  assert.match(reply.result.content[0].text, /дашборд недоступен/);
  assert.ok(!reply.result.content[0].text.includes('    at '));
  assert.equal(audits[0].status, 'error');
});

test('неожиданная ошибка не раскрывает детали', async () => {
  const { rpc } = setup({
    signals: () => {
      throw new Error('ENOENT /srv/secret/notes.json');
    },
  });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
    { client: 'dsh' },
  );
  assert.equal(reply.result.content[0].text, 'Ошибка источника: внутренняя ошибка сервиса');
});

test('ответ обрезается по лимиту байт', async () => {
  const big = {
    items: Array.from({ length: 10 }, (_, index) => ({ id: String(index), text: 'x'.repeat(1000) })),
    count: 10,
    generated_at: null,
  };
  const { rpc } = setup({ signals: () => big, maxResponseBytes: 2048 });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
    { client: 'dsh' },
  );
  const text = reply.result.content[0].text;
  assert.ok(Buffer.byteLength(text) <= 2048 + 64);
  assert.match(text, /обрезан по лимиту/);
});

test('уведомления — без ответа; неизвестный метод — -32601', async () => {
  const { rpc } = setup();
  assert.equal(await rpc.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, { client: 'dsh' }), null);
  assert.equal(await rpc.handle({ jsonrpc: '2.0', method: 'notifications/cancelled' }, { client: 'dsh' }), null);
  const reply = await rpc.handle({ jsonrpc: '2.0', id: 15, method: 'sessions/kill' }, { client: 'dsh' });
  assert.equal(reply.error.code, -32601);
  assert.equal((await rpc.handle({ jsonrpc: '2.0', id: 16, method: 'sampling/createMessage' }, { client: 'dsh' })).error.code, -32601);
});

test('обрезка не ломает UTF-8', async () => {
  const cyrillic = 'ж'.repeat(400);
  const big = { items: Array.from({ length: 8 }, (_, index) => ({ id: String(index), text: cyrillic })), count: 8, generated_at: null };
  const { rpc } = setup({ signals: () => big, maxResponseBytes: 2000 });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 17, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
    { client: 'dsh' },
  );
  const text = reply.result.content[0].text;
  assert.ok(Buffer.byteLength(text, 'utf8') <= 2000);
  assert.ok(!text.includes('\uFFFD'), 'нет битых символов');
  assert.match(text, /обрезан по лимиту/);
});
