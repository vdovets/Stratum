import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulateGuarded,
  computeGuardTargets,
  runGuardMC,
  generatePaths,
  generateLossSchedule,
  trapPaths,
  GUARD_VARIANTS,
  RATE_CFG,
  PROTOCOLS,
} from './capital-guard-sim.mjs';
import { DEFAULT_BLOCKS, makeRng, simulatePortfolio } from './capital-compound-sim.mjs';
import { RISK_LIMITS } from './capital-rebalance-sim.mjs';

test('статика стража совпадает с auto из базового полигона', () => {
  const a = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'auto' });
  const b = simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10 });
  assert.ok(Math.abs(a.finalWealth - b.finalWealth) < 0.01, `${a.finalWealth} vs ${b.finalWealth}`);
});

test('лимит на протокол: Pendle PT (окна) ≤ 20%', () => {
  const scores = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b.apr]));
  const t = computeGuardTargets({
    blocks: DEFAULT_BLOCKS.map((b) => ({ key: b.key })),
    scores,
    limits: RISK_LIMITS,
    perProtocolCap: true,
    protocolCap: 0.2,
  });
  assert.ok(t.windows <= 0.2 + 1e-9, `windows=${t.windows}`);
  assert.ok(t.portals <= 0.2 + 1e-9);
  const sum = Object.values(t).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  // Без лимита окна упираются в 25% блочного потолка.
  const t2 = computeGuardTargets({
    blocks: DEFAULT_BLOCKS.map((b) => ({ key: b.key })),
    scores,
    limits: RISK_LIMITS,
    perProtocolCap: false,
  });
  assert.ok(t2.windows > 0.2);
});

test('резерв 8% держит долю ~8% и снижает доходность', () => {
  const res1 = simulateGuarded({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 1,
    rotateEveryDays: 0,
    reserveShare: 0.08,
    reserveApr: 0.045,
  });
  assert.ok(Math.abs(res1.finalShares.reserve - 0.08) < 0.01, `reserve=${res1.finalShares.reserve}`);
  const base = simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, rotateEveryDays: 0 });
  const res10 = simulateGuarded({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 10,
    rotateEveryDays: 0,
    reserveShare: 0.08,
    reserveApr: 0.045,
  });
  assert.ok(res10.finalWealth < base.finalWealth);
});

test('фильтр устойчивости не даёт влететь в разовый промо-пик', () => {
  const paths = trapPaths({ blocks: DEFAULT_BLOCKS, years: 2 });
  const naive = simulateGuarded({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 2,
    paths,
    rotateEveryDays: 90,
  });
  const filtered = simulateGuarded({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 2,
    paths,
    rotateEveryDays: 90,
    stability: true,
  });
  assert.ok(filtered.finalWealth > naive.finalWealth, `${filtered.finalWealth} vs ${naive.finalWealth}`);
  assert.ok(filtered.turnover < naive.turnover, 'фильтр должен уменьшать оборот');
});

test('стоп-гард: после минуса ставки блок в кулдауне и не ре-входит на ребалансе', () => {
  const blocks = [
    { ...DEFAULT_BLOCKS[0], key: 'a', share: 0.5, apr: 0.1, low: 0.1, high: 0.1, payoutDays: 30, lossProb: 0, lossSeverity: 0 },
    { ...DEFAULT_BLOCKS[0], key: 'b', share: 0.5, apr: 0.1, low: 0.1, high: 0.1, payoutDays: 30, lossProb: 0, lossSeverity: 0 },
  ];
  const days = 365;
  const paths = blocks.map((b) => {
    const arr = new Float64Array(days + 1);
    for (let d = 1; d <= days; d++) arr[d] = b.key === 'b' && d >= 10 && d <= 20 ? -0.05 : b.key === 'b' && d > 20 ? 0.3 : 0.1;
    return arr;
  });
  const limits = { a: { floor: 0.4, cap: 1 }, b: { floor: 0, cap: 0.6 } };
  const noStop = simulateGuarded({ capital: 100000, blocks, horizonYears: 0.45, paths, rotateEveryDays: 90, limits });
  const withStop = simulateGuarded({
    capital: 100000,
    blocks,
    horizonYears: 0.45,
    paths,
    rotateEveryDays: 90,
    limits,
    stopLoss: true,
    stopLossApr: 0,
    stopLossDays: 7,
    stopCooldown: 180,
  });
  assert.ok(withStop.rebalances > 0);
  assert.ok(withStop.finalShares.b < 1e-6, `withStop b=${withStop.finalShares.b}`);
  assert.ok(noStop.finalShares.b > 0.5, `noStop b=${noStop.finalShares.b}`);
});

test('кулдаун истекает — блок снова доступен для ротации', () => {
  const blocks = [
    { ...DEFAULT_BLOCKS[0], key: 'a', share: 0.5, apr: 0.1, low: 0.1, high: 0.1, payoutDays: 30, lossProb: 0, lossSeverity: 0 },
    { ...DEFAULT_BLOCKS[0], key: 'b', share: 0.5, apr: 0.1, low: 0.1, high: 0.1, payoutDays: 30, lossProb: 0, lossSeverity: 0 },
  ];
  const days = 365;
  const paths = blocks.map((b) => {
    const arr = new Float64Array(days + 1);
    for (let d = 1; d <= days; d++) arr[d] = b.key === 'b' && d >= 10 && d <= 20 ? -0.05 : b.key === 'b' && d > 20 ? 0.3 : 0.1;
    return arr;
  });
  const limits = { a: { floor: 0.4, cap: 1 }, b: { floor: 0, cap: 0.6 } };
  const withStop = simulateGuarded({
    capital: 100000,
    blocks,
    horizonYears: 0.8,
    paths,
    rotateEveryDays: 90,
    limits,
    stopLoss: true,
    stopLossApr: 0,
    stopLossDays: 7,
    stopCooldown: 180,
  });
  assert.ok(withStop.finalShares.b > 0.5, `b=${withStop.finalShares.b}`);
});

test('жадный выбор при шуме: цели в пределах полов/потолков', () => {
  const rng = makeRng(7);
  const blocks = DEFAULT_BLOCKS.map((b) => ({ key: b.key }));
  for (let i = 0; i < 100; i++) {
    const scores = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, rng() * 0.4 - 0.1]));
    const t = computeGuardTargets({ blocks, scores, limits: RISK_LIMITS, perProtocolCap: true, protocolCap: 0.2 });
    const sum = Object.values(t).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9);
    for (const b of DEFAULT_BLOCKS) {
      const lim = RISK_LIMITS[b.key];
      assert.ok(t[b.key] >= lim.floor - 1e-9);
      assert.ok(t[b.key] <= lim.cap + 1e-9);
    }
  }
});

test('пути ставок: длина и конечность; потери — по расписанию', () => {
  const rng = makeRng(5);
  const paths = generatePaths({ blocks: DEFAULT_BLOCKS, days: 365, rng, regime: 1 });
  assert.equal(paths.length, DEFAULT_BLOCKS.length);
  for (const p of paths) {
    assert.equal(p.length, 366);
    for (let d = 1; d <= 365; d++) assert.ok(Number.isFinite(p[d]));
  }
  const losses = generateLossSchedule({ blocks: DEFAULT_BLOCKS, horizonYears: 10, rng: makeRng(1) });
  for (const e of losses) assert.ok(e.day >= 366 && e.block >= 0 && e.block < DEFAULT_BLOCKS.length);
  assert.ok(Object.keys(RATE_CFG).length === 6 && Object.keys(PROTOCOLS).length === 6);
});

test('Монте-Карло детерминирован и упорядочен', () => {
  const cfgs = GUARD_VARIANTS.slice(0, 3);
  const a = runGuardMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 30, seed: 42, variantCfgs: cfgs });
  const b = runGuardMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 30, seed: 42, variantCfgs: cfgs });
  assert.deepEqual(a, b);
  for (const v of cfgs) {
    assert.ok(a[v.key].p10 <= a[v.key].p50 && a[v.key].p50 <= a[v.key].p90);
    assert.ok(Number.isFinite(a[v.key].meanTurnover));
  }
});
