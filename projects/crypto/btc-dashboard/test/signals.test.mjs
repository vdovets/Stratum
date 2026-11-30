import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseSignal, detectDirection } from '../src/signals.mjs';

test('parseNumber understands Russian number formats', () => {
  assert.equal(parseNumber('58 200'), 58200);
  assert.equal(parseNumber('58,2k'), 58200);
  assert.equal(parseNumber('$58.200'), 58200);
  assert.equal(parseNumber('0,0344%'), 0.0344);
  assert.equal(parseNumber('1.5'), 1.5);
  assert.equal(parseNumber('100000'), 100000);
});

test('detectDirection counts Russian and English words', () => {
  assert.equal(detectDirection('Заходим в лонг по BTC'), 'long');
  assert.equal(detectDirection('Открываю шорт, цель 55k'), 'short');
  assert.equal(detectDirection('Просто обзор рынка'), null);
});

test('parseSignal extracts entry, targets and stop', () => {
  const signal = parseSignal(
    'BTC: заходим в лонг от 58 200 – 58 400. Цели: 59 000 / 60 000. Стоп 57 500. Таймфрейм 4h, плечо x3',
    { source: '@club', url: 'https://t.me/club/42' },
  );
  assert.equal(signal.kind, 'signal');
  assert.equal(signal.direction, 'long');
  assert.deepEqual(signal.entry, { from: 58200, to: 58400 });
  assert.deepEqual(signal.targets, [59000, 60000]);
  assert.equal(signal.stop, 57500);
  assert.equal(signal.leverage, 3);
  assert.equal(signal.confidence, 'high');
  assert.equal(signal.source.kind, 'telegram');
});

test('parseSignal keeps plain club posts without structure', () => {
  const signal = parseSignal('Биткоин обновил локальный минимум, ждём реакции покупателей.', {
    source: '@club',
  });
  assert.equal(signal.kind, 'post');
  assert.equal(signal.entry, null);
  assert.deepEqual(signal.targets, []);
});

test('parseSignal rejects too short text', () => {
  assert.equal(parseSignal('лонг'), null);
});
