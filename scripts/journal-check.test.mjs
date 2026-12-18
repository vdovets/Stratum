/**
 * @file scripts/journal-check.test.mjs
 * @role Итог прогона: stale-записи не выдаются за свежие pass/fail.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './journal-check.mjs';

const allTests = [{ id: 'J-1' }, { id: 'J-2' }, { id: 'J-3' }, { id: 'J-4' }, { id: 'J-5' }];

test('summarize: stale pass и stale fail считаются отдельно от свежих', () => {
  const tests = {
    'J-1': { status: 'pass', note: 'HTTP 200', ts: 'now' },
    'J-2': { status: 'pass', note: 'старый', ts: 'old', stale: true, skipNote: 'нет браузера' },
    'J-3': { status: 'fail', note: 'свежая поломка', ts: 'now' },
    'J-4': { status: 'fail', note: 'старая поломка', ts: 'old', stale: true, skipNote: 'не проверялось' },
  };
  const summary = summarize(tests, allTests, { run: 'full', updated: 'now' });
  assert.equal(summary.pass, 1);
  assert.equal(summary.stalePass, 1);
  assert.equal(summary.fail, 1);
  assert.equal(summary.staleFail, 1);
  assert.equal(summary.notRun, 2);
  assert.equal(summary.todo, 1);
  assert.equal(summary.total, 5);
});

test('summarize: старые stale-fail не считаются свежим FAIL (код возврата — по fresh fail)', () => {
  const tests = {
    'J-1': { status: 'pass', ts: 'now' },
    'J-2': { status: 'fail', stale: true, skipNote: 'Playwright недоступен' },
  };
  const summary = summarize(tests, [{ id: 'J-1' }, { id: 'J-2' }], { run: 'quick', updated: 'now' });
  assert.equal(summary.fail, 0);
  assert.equal(summary.staleFail, 1);
  assert.equal(summary.pass, 1);
  assert.equal(summary.stalePass, 0);
  assert.equal(summary.notRun, 1);
});
