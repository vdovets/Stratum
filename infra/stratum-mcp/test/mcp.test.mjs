import test from 'node:test';
import assert from 'node:assert/strict';
import { createRpcHandler } from '../src/mcp.js';
import { UpstreamError } from '../src/sources/btc-dashboard.js';

function setup({ signals, snapshot, maxResponseBytes } = {}) {
  const audits = [];
  const source = {
    signals: async (args) => (signals ?? { items: [], count: 0, generated_at: null })(args),
    snapshot: async () => (snapshot ?? { price: { last: 1 } })(),
  };
  const audit = { write: async (entry) => audits.push(entry) };
  const rpc = createRpcHandler({ source, audit, maxResponseBytes, now: () => 0 });
  return { rpc, audits };
}

const okSignals = () => ({
  items: [{ id: 'a', ts: '2026-12-06T03:00:00.000Z', source: '@club', text: 'BTC long', tags: [] }],
  count: 1,
  generated_at: '2026-12-06T03:00:00.000Z',
});

test('initialize: версия протокола, tools, instructions', async () => {
  const { rpc } = setup();
  const reply = await rpc.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, { client: 'dsh' });
  assert.equal(reply.result.protocolVersion, '2025-03-26');
  assert.deepEqual(reply.result.capabilities, { tools: { listChanged: false } });
  assert.equal(reply.result.serverInfo.name, 'stratum-mcp');
  assert.ok(reply.result.instructions.length > 0);
});

test('tools/list: ровно два read-only инструмента', async () => {
  const { rpc } = setup();
  const reply = await rpc.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { client: 'dsh' });
  assert.deepEqual(reply.result.tools.map((tool) => tool.name).sort(), ['market_snapshot', 'recent_signals']);
  for (const tool of reply.result.tools) assert.equal(tool.inputSchema.type, 'object');
});

test('tools/call recent_signals: данные в text, аудит с хешем аргументов', async () => {
  const { rpc, audits } = setup({ signals: okSignals });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'recent_signals', arguments: { limit: 1 } } },
    { client: 'perplexity' },
  );
  assert.equal(reply.result.isError, false);
  const payload = JSON.parse(reply.result.content[0].text);
  assert.equal(payload.count, 1);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].client, 'perplexity');
  assert.equal(audits[0].tool, 'recent_signals');
  assert.match(audits[0].args_hash, /^[a-f0-9]{16}$/);
  assert.equal(audits[0].status, 'ok');
});

test('tools/call market_snapshot: проходит без аргументов', async () => {
  const { rpc } = setup({ snapshot: () => ({ price: { last: 58_000 }, updated_at: null, sources: [] }) });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'market_snapshot' } },
    { client: 'dsh' },
  );
  assert.equal(JSON.parse(reply.result.content[0].text).price.last, 58_000);
});

test('неизвестный инструмент — ошибка -32602 и отметка в аудите', async () => {
  const { rpc, audits } = setup();
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'drop_all', arguments: {} } },
    { client: 'dsh' },
  );
  assert.equal(reply.error.code, -32602);
  assert.equal(audits[0].status, 'unknown_tool');
});

test('limit вне 1..50 — ошибка -32602', async () => {
  const { rpc } = setup({ signals: okSignals });
  for (const limit of [0, 51, -5, 2.5, '10']) {
    const reply = await rpc.handle(
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'recent_signals', arguments: { limit } } },
      { client: 'dsh' },
    );
    assert.equal(reply.error.code, -32602, `limit=${limit}`);
  }
});

test('ошибка источника → isError без стектрейсов', async () => {
  const { rpc, audits } = setup({
    signals: () => {
      throw new UpstreamError('дашборд недоступен');
    },
  });
  const reply = await rpc.handle(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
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
    { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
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
    { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'recent_signals', arguments: {} } },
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
  const reply = await rpc.handle({ jsonrpc: '2.0', id: 11, method: 'sessions/kill' }, { client: 'dsh' });
  assert.equal(reply.error.code, -32601);
  assert.equal((await rpc.handle({ jsonrpc: '2.0', id: 12, method: 'sampling/createMessage' }, { client: 'dsh' })).error.code, -32601);
});
