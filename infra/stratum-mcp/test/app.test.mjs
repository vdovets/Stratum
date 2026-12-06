import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { createRpcHandler } from '../src/mcp.js';
import { createRateLimiter } from '../src/ratelimit.js';
import { createAudit } from '../src/audit.js';
import { hashToken } from '../src/auth.js';

const TOKEN = 'test-token-dsh';

function makeServer({ limit = 100, maxRequestBytes = 64 * 1024 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratum-app-'));
  const audit = createAudit({ file: path.join(dir, 'audit.jsonl') });
  const source = {
    signals: async () => ({ items: [], count: 0, generated_at: null }),
    snapshot: async () => ({ price: { last: 1 } }),
  };
  const rpc = createRpcHandler({ source, audit });
  const app = createApp({
    tokens: new Map([['dsh', hashToken(TOKEN)]]),
    limiter: createRateLimiter({ limit, windowMs: 60_000 }),
    audit,
    rpc,
    maxRequestBytes,
  });
  return { app, audit, dir };
}

async function withServer(options, run) {
  const { app, dir } = makeServer(options);
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  try {
    await run(base, dir);
  } finally {
    app.closeAllConnections?.();
    await new Promise((resolve) => app.close(resolve));
  }
}

function post(base, body, headers = {}) {
  return fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('healthz: 200 без данных', async () => {
  await withServer({}, async (base) => {
    const response = await fetch(`${base}/healthz`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body, { ok: true, service: 'stratum-mcp', version: '0.1.0' });
  });
});

test('404 и 405 на чужих путях', async () => {
  await withServer({}, async (base) => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    const get = await fetch(`${base}/mcp`);
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
  });
});

test('без токена — 401 с WWW-Authenticate, чужой — 403', async () => {
  await withServer({}, async (base) => {
    const missing = await post(base, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    assert.equal(missing.status, 401);
    assert.match(missing.headers.get('www-authenticate'), /Bearer/);

    const foreign = await post(base, { jsonrpc: '2.0', id: 1, method: 'initialize' }, { authorization: 'Bearer foreign-token' });
    assert.equal(foreign.status, 403);
  });
});

test('с токеном — initialize и tools/list', async () => {
  await withServer({}, async (base) => {
    const auth = { authorization: `Bearer ${TOKEN}` };
    const init = await post(base, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, auth);
    assert.equal(init.status, 200);
    assert.equal((await init.json()).result.serverInfo.name, 'stratum-mcp');

    const list = await post(base, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, auth);
    const tools = (await list.json()).result.tools.map((tool) => tool.name).sort();
    assert.deepEqual(tools, ['market_snapshot', 'recent_signals']);
  });
});

test('уведомление — 202 без тела', async () => {
  await withServer({}, async (base) => {
    const response = await post(base, { jsonrpc: '2.0', method: 'notifications/initialized' }, { authorization: `Bearer ${TOKEN}` });
    assert.equal(response.status, 202);
  });
});

test('битый JSON — 400 с кодом -32700', async () => {
  await withServer({}, async (base) => {
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
      body: '{не json',
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, -32700);
  });
});

test('лимит: после N запросов — 429 и Retry-After', async () => {
  await withServer({ limit: 2 }, async (base) => {
    const auth = { authorization: `Bearer ${TOKEN}` };
    assert.equal((await post(base, { jsonrpc: '2.0', id: 1, method: 'ping' }, auth)).status, 200);
    assert.equal((await post(base, { jsonrpc: '2.0', id: 2, method: 'ping' }, auth)).status, 200);
    const denied = await post(base, { jsonrpc: '2.0', id: 3, method: 'ping' }, auth);
    assert.equal(denied.status, 429);
    assert.ok(Number(denied.headers.get('retry-after')) >= 1);
  });
});

test('слишком большое тело — 413', async () => {
  await withServer({ maxRequestBytes: 100 }, async (base) => {
    const response = await post(base, { jsonrpc: '2.0', id: 1, method: 'ping', pad: 'x'.repeat(500) }, { authorization: `Bearer ${TOKEN}` });
    assert.equal(response.status, 413);
  });
});

test('аудит: отказы и вызовы попадают в журнал', async () => {
  const { app, audit, dir } = makeServer({});
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  try {
    await post(base, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    await post(base, { jsonrpc: '2.0', id: 2, method: 'initialize' }, { authorization: 'Bearer foreign-token' });
    await post(
      base,
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'recent_signals', arguments: { limit: 5 } } },
      { authorization: `Bearer ${TOKEN}` },
    );
  } finally {
    app.closeAllConnections?.();
    await new Promise((resolve) => app.close(resolve));
  }
  const lines = fs.readFileSync(path.join(dir, 'audit.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((line) => line.status), ['auth_missing', 'auth_denied', 'ok']);
  assert.equal(lines[2].client, 'dsh');
  assert.equal(lines[2].tool, 'recent_signals');
  assert.ok(!fs.readFileSync(path.join(dir, 'audit.jsonl'), 'utf8').includes('"limit"'));
});

test('SSE: клиент с Accept: text/event-stream получает event: message', async () => {
  await withServer({}, async (base) => {
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${TOKEN}`,
        accept: 'text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const text = await response.text();
    assert.match(text, /^event: message\ndata: \{/);
    const payload = JSON.parse(text.split('data: ')[1]);
    assert.deepEqual(payload.result, {});
  });
});
