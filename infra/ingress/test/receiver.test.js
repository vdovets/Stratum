/**
 * @file test/receiver.test.js
 * @role Контракт двери: ключ, подпись, тип, дедуп, карантин, размер тела.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const test = require('node:test');
const assert = require('node:assert/strict');

const { handleEvent, TYPES, MAX_BODY } = require('../src/receiver');
const { parseKeys, verifySignature } = require('../src/keys');

const SECRET = 'top-secret';
const keys = parseKeys(`kuma:key-1:${SECRET}\nforms:key-2:${SECRET}`).keys;
const inbox = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ingress-'));

function sign(body, secret = SECRET) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function send(over = {}) {
  const body = over.body || JSON.stringify({ type: 'kuma.down', version: 1, ts: '2026-12-12T12:00:00Z', payload: { monitor: 'ingress' } });
  const headers = {
    'x-source': 'kuma', 'x-key-id': 'key-1', 'x-signature': sign(body), 'idempotency-key': 'k1',
    ...(over.headers || {}),
  };
  return handleEvent({ headers, body: over.raw || body, raw: over.raw ? Buffer.from(over.raw) : undefined }, { keys, inbox: over.inbox || inbox() });
}

test('корректное событие — 202 и файл в карантине', () => {
  const box = inbox();
  const out = send({ inbox: box });
  assert.equal(out.status, 202);
  assert.match(out.body.id, /^ev-/);
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(box, 'events', day, out.body.id + '.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.type, 'kuma.down');
  assert.equal(saved.source, 'kuma');
  assert.equal(saved.passive, true);
});

test('повтор по Idempotency-Key — 409', () => {
  const box = inbox();
  assert.equal(send({ inbox: box }).status, 202);
  assert.equal(send({ inbox: box }).status, 409);
});

test('чужой ключ — 401', () => {
  assert.equal(send({ headers: { 'x-key-id': 'nope' } }).status, 401);
});

test('подпись не сходится — 401', () => {
  assert.equal(send({ headers: { 'x-signature': 'sha256=deadbeef' } }).status, 401);
});

test('источник не совпал с ключом — 401', () => {
  assert.equal(send({ headers: { 'x-source': 'forms' } }).status, 401);
});

test('нет обязательного заголовка — 400', () => {
  assert.equal(send({ headers: { 'idempotency-key': '' } }).status, 400);
});

test('неизвестный type — 400', () => {
  const body = JSON.stringify({ type: 'что-то', version: 1, ts: '2026-12-12T12:00:00Z' });
  assert.equal(send({ body }).status, 400);
});

test('версия не 1 — 400', () => {
  const body = JSON.stringify({ type: 'kuma.down', version: 2, ts: '2026-12-12T12:00:00Z' });
  assert.equal(send({ body }).status, 400);
});

test('нет ts — 400', () => {
  const body = JSON.stringify({ type: 'kuma.down', version: 1 });
  assert.equal(send({ body }).status, 400);
});

test('тело больше 256 КБ — 413', () => {
  const big = 'x'.repeat(MAX_BODY + 10);
  assert.equal(send({ raw: big }).status, 413);
});

test('тело не JSON — 400', () => {
  assert.equal(send({ body: 'не json' }).status, 400);
});

test('пассивность берётся из реестра типов', () => {
  assert.equal(TYPES['kuma.down'].passive, true);
  assert.equal(TYPES['crypto.signal'].passive, false);
});

test('файл ключей: комментарии и пустые строки не мешают', () => {
  const { keys: k, errors } = parseKeys('# c\n\nkuma:key-1:s\n');
  assert.equal(k.size, 1);
  assert.equal(errors.length, 0);
});

test('подпись проверяется постоянным по времени сравнением', () => {
  const body = 'abc';
  assert.equal(verifySignature(SECRET, body, sign(body)), true);
  assert.equal(verifySignature(SECRET, body, sign(body, 'other')), false);
});
