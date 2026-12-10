/**
 * @file test/api.test.js
 * @role Единственный сборщик unary-конверта: форма запроса, точный HTTP-статус,
 *   разбор `session/list` и бизнес-ошибки `call()`.
 * @uses src/dsh/api
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createDshApi, unary, sessionItems } = require('../src/dsh/api');

/** Поддельный fetch: запоминает вызовы и отдаёт заданный статус/тело. */
function fakeFetch({ status = 200, body = {} } = {}) {
  const calls = [];
  const impl = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
  };
  return { impl, calls };
}

const okBody = (value) => ({ type: 'server-response', result: { ok: true, value } });

test('unary: один конверт client-request на вызов, база без хвостового слэша', async () => {
  const { impl, calls } = fakeFetch({ body: okBody({ items: [{ sessionId: 'a' }] }) });
  const res = await unary({
    baseUrl: 'https://agents.example/', cookie: 'dsh-auth=x=1',
    endpoint: 'session/list', args: { _request: {} }, fetchImpl: impl,
  });
  assert.equal(res.status, 200);
  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { items: [{ sessionId: 'a' }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://agents.example/api/session/list');
  assert.equal(calls[0].opts.headers.cookie, 'dsh-auth=x=1');
  const sent = JSON.parse(calls[0].opts.body);
  assert.match(sent.rpcId, /^u\d+$/, 'rpcId уникален на вызов');
  assert.deepEqual({ ...sent, rpcId: undefined }, {
    type: 'client-request', rpcId: undefined, method: 'session/list', payload: { args: { _request: {} } },
  });
});

test('unary: 401 — это ответ, а не исключение (проверка cookie живёт статусом)', async () => {
  const { impl } = fakeFetch({ status: 401, body: 'nope' });
  const res = await unary({ baseUrl: 'https://x', cookie: 'c=1', endpoint: 'session/list', fetchImpl: impl });
  assert.equal(res.status, 401);
  assert.equal(res.ok, false);
  assert.equal(res.text, 'nope');
  assert.equal(res.value, undefined);
});

test('unary: 200 с чужим телом — ok:false, без падения', async () => {
  const { impl } = fakeFetch({ status: 200, body: '<html>' });
  const res = await unary({ baseUrl: 'https://x', cookie: '', endpoint: 'session/list', fetchImpl: impl });
  assert.equal(res.status, 200);
  assert.equal(res.ok, false);
  assert.equal(res.value, undefined);
});

test('sessionItems: форма значения чужая — пустой список, а не падение', () => {
  assert.equal(sessionItems({ items: [1, 2] }).length, 2);
  assert.deepEqual(sessionItems(undefined), []);
  assert.deepEqual(sessionItems({ ids: ['a'] }), []);
});

test('call(): отдаёт value, а не-2xx превращает в ошибку с номером статуса', async () => {
  global.fetch = fakeFetch({ body: okBody({ items: [] }) }).impl;
  const api = createDshApi({ baseUrl: 'https://x', cookie: 'c=1' });
  assert.deepEqual(await api.call('session/list', { _request: {} }), { items: [] });

  global.fetch = fakeFetch({ status: 503, body: 'down' }).impl;
  await assert.rejects(() => api.call('session/list', { _request: {} }), /HTTP 503/);
});

test('call(): бизнес-ошибка несёт код и details', async () => {
  global.fetch = fakeFetch({
    body: { type: 'server-response', result: { ok: false, error: { code: 'E_NO_SESSION', message: 'нет такой', details: { id: 'x' } } } },
  }).impl;
  const api = createDshApi({ baseUrl: 'https://x', cookie: 'c=1' });
  await assert.rejects(() => api.state('x'), (error) => {
    assert.equal(error.code, 'E_NO_SESSION');
    assert.deepEqual(error.details, { id: 'x' });
    assert.match(error.message, /E_NO_SESSION — нет такой/);
    return true;
  });
});

test('unary: старый хост отдаёт items прямо в result — сессии не теряются', async () => {
  const { impl } = fakeFetch({ body: { type: 'server-response', result: { ok: true, items: [{ sessionId: 'a' }, { sessionId: 'b' }] } } });
  const res = await unary({ baseUrl: 'https://x', cookie: 'c=1', endpoint: 'session/list', fetchImpl: impl });
  assert.equal(res.value, undefined);
  assert.equal(sessionItems(res.value || res.result).length, 2);
});
