import test from 'node:test';
import assert from 'node:assert/strict';
import { REAL_BLOCKS, STRICT_BLOCKS, PROFILES, PLAN_VARIANTS } from './capital-plan-sim.mjs';
import { DEFAULT_BLOCKS } from './capital-compound-sim.mjs';
import { simulateGuarded, computeIrr } from './capital-guard-sim.mjs';
import { RISK_LIMITS } from './capital-rebalance-sim.mjs';

test('калибровка: реальная база 7.75%, строгая 6.49%, доли блоков = 1', () => {
  const base = (blocks) => blocks.reduce((s, b) => s + b.share * b.apr * 100, 0);
  assert.ok(Math.abs(base(REAL_BLOCKS) - 7.75) < 0.01, `real=${base(REAL_BLOCKS)}`);
  assert.ok(Math.abs(base(STRICT_BLOCKS) - 6.49) < 0.01, `strict=${base(STRICT_BLOCKS)}`);
  for (const set of [REAL_BLOCKS, STRICT_BLOCKS]) {
    const share = set.reduce((s, b) => s + b.share, 0);
    assert.ok(Math.abs(share - 1) < 1e-9);
    for (const b of set) assert.ok(b.low <= b.apr && b.apr <= b.high, `${b.key}: ${b.low} <= ${b.apr} <= ${b.high}`);
  }
});

test('внешний доход $1k/мес: 121 взнос за 10 лет, итог выше, IRR денежно-взвешенная', () => {
  const a = simulateGuarded({ capital: 150000, blocks: REAL_BLOCKS, horizonYears: 10 });
  const b = simulateGuarded({ capital: 150000, blocks: REAL_BLOCKS, horizonYears: 10, monthlyContribution: 1000 });
  assert.equal(a.totalContributed, 0);
  assert.equal(b.totalContributed, 121000);
  assert.ok(b.finalWealth > a.finalWealth);
  assert.ok(Math.abs(a.irr - a.cagr) < 1e-6, `irr=${a.irr} cagr=${a.cagr}`);
  assert.ok(b.irr < b.cagr, 'cagr с взносами завышен, IRR честнее');
  assert.ok(b.irr > 0.05 && b.irr < 0.12, `irr=${b.irr}`);
});

test('computeIrr: без взносов совпадает с CAGR, с взносами — денежно-взвешенный', () => {
  const fw = 300000;
  const irr = computeIrr({ capital: 150000, monthlyContribution: 0, finalWealth: fw, horizonYears: 10, days: 3650 });
  const cagr = Math.pow(fw / 150000, 1 / 10) - 1;
  assert.ok(Math.abs(irr - cagr) < 1e-6);
  const irr2 = computeIrr({ capital: 150000, monthlyContribution: 1000, finalWealth: 450000, horizonYears: 10, days: 3650 });
  assert.ok(irr2 > 0 && irr2 < cagr + 0.05);
});

test('middle-профиль: резерв 5%/4%, лимит протокола 25%/30%', () => {
  const m25 = PROFILES.find((p) => p.key === 'middle25').cfg;
  const m30 = PROFILES.find((p) => p.key === 'middle30').cfg;
  assert.equal(m25.reserveShare, 0.05);
  assert.equal(m30.reserveShare, 0.04);
  assert.equal(m25.protocolCap, 0.25);
  assert.equal(m30.protocolCap, 0.3);
  const r25 = simulateGuarded({ capital: 150000, blocks: REAL_BLOCKS, horizonYears: 1, ...m25 });
  assert.ok(Math.abs(r25.finalShares.reserve - 0.05) < 0.02, `reserve=${r25.finalShares.reserve}`);
  const r30 = simulateGuarded({ capital: 150000, blocks: REAL_BLOCKS, horizonYears: 1, ...m30 });
  assert.ok(Math.abs(r30.finalShares.reserve - 0.04) < 0.02, `reserve=${r30.finalShares.reserve}`);
});
