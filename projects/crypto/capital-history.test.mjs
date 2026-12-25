import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLockup, analyzeFunding, POOL_SELECTORS } from './capital-history.mjs';

test('parseLockup: лок-ап в днях/неделях/месяцах', () => {
  assert.deepEqual(parseLockup('4-day lockup'), { type: 'lockup', days: 4 });
  assert.deepEqual(parseLockup('2-week lock'), { type: 'lockup', days: 14 });
  assert.deepEqual(parseLockup('1-month lockup'), { type: 'lockup', days: 30 });
  assert.deepEqual(parseLockup(null), { type: 'none', days: 0 });
});

test('parseLockup: погашение Pendle PT = срок до даты Maturity', () => {
  const now = Date.UTC(2026, 11, 23);
  const r = parseLockup('For buying PT-siUSD-07JAN2027', now);
  assert.equal(r.type, 'maturity');
  assert.equal(r.until, '2027-01-07');
  assert.equal(r.days, 15);
});

test('analyzeFunding: постоянная ставка 0.0001 за 8ч = 10.95% годовых', () => {
  const now = Date.UTC(2026, 11, 23);
  const rows = [];
  for (let i = 0; i < 365 * 3; i++) rows.push([now - (365 * 3 - i) * 8 * 3600000, 0.0001]);
  const f = analyzeFunding(rows, now);
  assert.ok(Math.abs(f.mean365dPct - 10.95) < 0.05, `mean365dPct=${f.mean365dPct}`);
  assert.equal(f.positiveSharePct, 100);
  assert.ok(f.mean30dPct > 10 && f.mean30dPct < 12);
});

test('analyzeFunding: отрицательная ставка учитывается', () => {
  const now = Date.UTC(2026, 11, 23);
  const rows = [];
  for (let i = 0; i < 90; i++) rows.push([now - (90 - i) * 8 * 3600000, -0.0001]);
  const f = analyzeFunding(rows, now);
  assert.ok(f.mean30dPct < 0);
  assert.equal(f.positiveSharePct, 0);
});

test('веса селекторов по блокам: ядро, сателлиты, окна = 1', () => {
  const sum = (block) => POOL_SELECTORS.filter((s) => s.block === block).reduce((a, s) => a + (s.weight || 0) * (s.takeTop || 1), 0);
  assert.ok(Math.abs(sum('core') - 1) < 1e-9);
  assert.ok(Math.abs(sum('satellites') - 1) < 1e-9);
  assert.ok(Math.abs(sum('windows') - 1) < 1e-9);
  assert.ok(sum('permanent') > 0);
});
