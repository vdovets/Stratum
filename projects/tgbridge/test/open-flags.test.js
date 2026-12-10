/**
 * @file test/open-flags.test.js
 * @role Флаги `/open` и `/rebind`: тире вместо дефиса и неразрывный пробел распознаются,
 *   неизвестный флаг не уходит в поиск (долг P3, прогон Т-149).
 * @uses src/lib/flags
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseFlags } = require('../src/lib/flags');

test('флаги: обычный ASCII-дефис', () => {
  assert.deepEqual(parseFlags('триплекс --alias'), { alias: true, move: false, unknown: [], needle: 'триплекс' });
  assert.deepEqual(parseFlags('триплекс --move'), { alias: false, move: true, unknown: [], needle: 'триплекс' });
  assert.deepEqual(parseFlags('--alias'), { alias: true, move: false, unknown: [], needle: '' });
});

test('флаги: тире «–/—» и один дефис вместо двух — тот же флаг', () => {
  for (const raw of ['триплекс –alias', 'триплекс —alias', 'триплекс -alias', 'триплекс ‒alias', 'триплекс −alias']) {
    const flags = parseFlags(raw);
    assert.equal(flags.alias, true, raw);
    assert.deepEqual(flags.unknown, [], raw);
    assert.equal(flags.needle, 'триплекс', raw);
  }
});

test('флаги: неразрывный пробел перед флагом', () => {
  const flags = parseFlags('триплекс\u00A0--move');
  assert.equal(flags.move, true);
  assert.equal(flags.needle, 'триплекс');
});

test('флаги: неизвестный флаг возвращается отдельно, а не идёт в поиск', () => {
  const flags = parseFlags('триплекс --force');
  assert.deepEqual(flags.unknown, ['--force']);
  assert.equal(flags.needle, 'триплекс');
  assert.equal(flags.alias, false);
  assert.equal(flags.move, false);
});

test('флаги: без флагов аргумент остаётся поиском целиком', () => {
  assert.deepEqual(parseFlags('  триплекс   девять '), { alias: false, move: false, unknown: [], needle: 'триплекс девять' });
  assert.deepEqual(parseFlags(''), { alias: false, move: false, unknown: [], needle: '' });
});
