/**
 * @file test/poll-noise.test.js
 * @role Тесты приглушения сетевых ошибок поллера и флага quietTransport у tg.
 * @uses src/lib/log-throttle, src/poll, src/lib/telegram
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createNoiseGate } = require('../src/lib/log-throttle');
const { poll } = require('../src/poll');
const { tg } = require('../src/lib/telegram');

/** Лог-сборщик: складывает строки вместе с уровнем. */
function collector() {
  const lines = [];
  const push = (level) => (...args) => lines.push({ level, text: args.join(' ') });
  return { lines, log: { log: push('log'), warn: push('warn'), error: push('error') } };
}

test('гейт: первая строка сразу, повторы — раз в окно', () => {
  const { lines, log } = collector();
  let t = 1_000_000;
  const gate = createNoiseGate({ log, windowMs: 5 * 60 * 1000, now: () => t });

  assert.equal(gate.fail('poll: getUpdates не дошёл: fetch failed'), true);
  for (let i = 0; i < 10; i++) { t += 3000; gate.fail('poll: getUpdates не дошёл: fetch failed'); }
  assert.equal(lines.length, 1, 'внутри окна строка одна, а не на каждую попытку');

  t += 5 * 60 * 1000;
  assert.equal(gate.fail('poll: getUpdates не дошёл: fetch failed'), true);
  assert.equal(lines.length, 2);
  assert.match(lines[1].text, /повторов подряд: 12/);
});

test('гейт: восстановление — одна строка, счётчик сбрасывается', () => {
  const { lines, log } = collector();
  const gate = createNoiseGate({ log, windowMs: 5 * 60 * 1000, now: () => 0 });

  gate.fail('сбой'); gate.fail('сбой'); gate.fail('сбой');
  assert.equal(gate.failures, 3);
  assert.equal(gate.recovered('poll: связь с Telegram восстановлена'), true);
  assert.match(lines.at(-1).text, /восстановлена \(сбоев подряд: 3\)/);

  assert.equal(gate.recovered('poll: связь с Telegram восстановлена'), false, 'без сбоев второй строки нет');
  assert.equal(gate.failures, 0);
  assert.equal(lines.length, 2);
});

test('poll: обрыв не заливает лог, связь восстанавливается', async () => {
  const { lines, log } = collector();
  let t = 0;
  const optionsSeen = [];
  const replies = [
    { ok: false, transport: true, error: 'fetch failed' },
    { ok: false, transport: true, error: 'fetch failed' },
    { ok: false, transport: true, error: 'fetch failed' },
    { ok: true, result: [] },
  ];

  await poll({
    tg: async (method, payload, options) => { optionsSeen.push(options); return replies.shift(); },
    log,
    now: () => t,
    sleep: async (ms) => { t += ms; },
    maxIterations: 4,
  });

  assert.equal(optionsSeen.length, 4);
  assert.equal(optionsSeen[0].quietTransport, true, 'поллер сам сообщает о сетевом сбое');
  const errors = lines.filter((l) => /не дошёл/.test(l.text));
  assert.equal(errors.length, 1, 'три обрыва подряд — одна строка');
  const recovered = lines.filter((l) => /восстановлена/.test(l.text));
  assert.equal(recovered.length, 1);
  assert.match(recovered[0].text, /сбоев подряд: 3/);
});

test('tg: quietTransport молчит, без флага — пишет строку', async () => {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const errs = [];
  globalThis.fetch = async () => { throw new Error('fetch failed'); };
  console.error = (...args) => errs.push(args.join(' '));

  try {
    const quiet = await tg('getUpdates', {}, { quietTransport: true });
    assert.equal(quiet.transport, true, 'транспортный сбой помечен');
    assert.equal(quiet.ok, false);
    assert.equal(errs.length, 0, 'строку пишет поллер, а не tg');

    const loud = await tg('sendMessage', {});
    assert.equal(loud.transport, true);
    assert.equal(errs.length, 1);
    assert.match(errs[0], /sendMessage error: fetch failed/);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
});

test('tg: ответ Telegram с ошибкой по-прежнему логируется и не считается транспортом', async () => {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const errs = [];
  globalThis.fetch = async () => ({ json: async () => ({ ok: false, description: 'Conflict: terminated by other getUpdates' }) });
  console.error = (...args) => errs.push(args.join(' '));

  try {
    const r = await tg('getUpdates', {}, { quietTransport: true });
    assert.equal(r.transport, undefined);
    assert.equal(errs.length, 1);
    assert.match(errs[0], /getUpdates failed: Conflict/);
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
});
