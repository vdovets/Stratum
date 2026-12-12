/**
 * @file test/guard.test.js
 * @role Границы двери: внутренние источники, предел частоты, уборка карантина.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const test = require('node:test');
const assert = require('node:assert/strict');

const { cidrContains, isInternalAddress, createRateLimiter, sweepQuarantine } = require('../src/guard');
const { handleEvent } = require('../src/receiver');
const { parseKeys } = require('../src/keys');

const SECRET = 's';
const keys = parseKeys(`forms:key-1:${SECRET}`).keys;
const sign = (b) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(b).digest('hex');
const inbox = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ingress-g-'));

test('CIDR считает попадание верно', () => {
  assert.equal(cidrContains('172.16.0.0/12', '172.20.0.5'), true);
  assert.equal(cidrContains('172.16.0.0/12', '172.32.0.5'), false);
  assert.equal(cidrContains('10.0.0.0/8', '10.1.2.3'), true);
  assert.equal(cidrContains('битый', '10.1.2.3'), false);
});

test('внутренний адрес распознаётся, внешний нет', () => {
  assert.equal(isInternalAddress('172.20.0.7'), true);
  assert.equal(isInternalAddress('8.8.8.8'), false);
});

test('внутренний источник без подписи принимается изнутри', () => {
  const body = JSON.stringify({ type: 'kuma.down', version: 1, ts: '2026-12-12T12:00:00Z' });
  const out = handleEvent(
    { headers: { 'x-source': 'kuma', 'x-key-id': 'kuma', 'idempotency-key': 'a1' }, raw: Buffer.from(body) },
    { keys, inbox: inbox(), ip: '172.20.0.9', internalSources: ['kuma'] },
  );
  assert.equal(out.status, 202);
});

test('тот же внутренний источник снаружи — 401', () => {
  const body = JSON.stringify({ type: 'kuma.down', version: 1, ts: '2026-12-12T12:00:00Z' });
  const out = handleEvent(
    { headers: { 'x-source': 'kuma', 'x-key-id': 'kuma', 'idempotency-key': 'a2' }, raw: Buffer.from(body) },
    { keys, inbox: inbox(), ip: '8.8.8.8', internalSources: ['kuma'] },
  );
  assert.equal(out.status, 401);
});

test('внешний источник по-прежнему обязан подписывать', () => {
  const body = JSON.stringify({ type: 'forms.lead', version: 1, ts: '2026-12-12T12:00:00Z' });
  const out = handleEvent(
    { headers: { 'x-source': 'forms', 'x-key-id': 'key-1', 'idempotency-key': 'a3' }, raw: Buffer.from(body) },
    { keys, inbox: inbox(), ip: '8.8.8.8', internalSources: ['kuma'] },
  );
  assert.equal(out.status, 401);
  const ok = handleEvent(
    { headers: { 'x-source': 'forms', 'x-key-id': 'key-1', 'idempotency-key': 'a4', 'x-signature': sign(body) }, raw: Buffer.from(body) },
    { keys, inbox: inbox(), ip: '8.8.8.8', internalSources: ['kuma'] },
  );
  assert.equal(ok.status, 202);
});

test('предел частоты отдаёт 429', () => {
  const limiter = createRateLimiter({ limit: 2, windowMs: 60000, now: () => 1000 });
  const body = JSON.stringify({ type: 'kuma.down', version: 1, ts: '2026-12-12T12:00:00Z' });
  const call = (idem) => handleEvent(
    { headers: { 'x-source': 'kuma', 'x-key-id': 'kuma', 'idempotency-key': idem }, raw: Buffer.from(body) },
    { keys, inbox: inbox(), ip: '172.20.0.9', internalSources: ['kuma'], limiter },
  );
  assert.equal(call('r1').status, 202);
  assert.equal(call('r2').status, 202);
  assert.equal(call('r3').status, 429);
});

test('уборка удаляет старое и не трогает свежее', () => {
  const dir = inbox();
  const day = path.join(dir, 'events', '2026-01-01');
  fs.mkdirSync(day, { recursive: true });
  const old = path.join(day, 'ev-old.json');
  fs.writeFileSync(old, '{}');
  const old2 = path.join(day, 'ev-new.json');
  fs.writeFileSync(old2, '{}');
  const t = Date.now();
  fs.utimesSync(old, new Date(t - 40 * 86400000), new Date(t - 40 * 86400000));
  const out = sweepQuarantine(path.join(dir, 'events'), { maxAgeDays: 30, now: () => t });
  assert.equal(out.removed, 1);
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(old2), true);
});

test('уборка держит квоту, удаляя самые старые', () => {
  const dir = inbox();
  const day = path.join(dir, 'events', '2026-12-01');
  fs.mkdirSync(day, { recursive: true });
  const t = Date.now();
  for (const [name, age] of [['a.json', 3], ['b.json', 2], ['c.json', 1]]) {
    const f = path.join(day, name);
    fs.writeFileSync(f, 'x'.repeat(100));
    fs.utimesSync(f, new Date(t - age * 3600000), new Date(t - age * 3600000));
  }
  const out = sweepQuarantine(path.join(dir, 'events'), { maxAgeDays: 30, maxBytes: 150, now: () => t });
  assert.equal(out.removed, 2);
  assert.ok(out.bytes <= 150);
});
