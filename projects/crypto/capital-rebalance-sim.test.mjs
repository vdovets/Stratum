import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulateRebalance,
  computeTargetShares,
  runRebalanceMC,
  RISK_LIMITS,
  VARIANTS,
} from './capital-rebalance-sim.mjs';
import { simulatePortfolio, DEFAULT_BLOCKS } from './capital-compound-sim.mjs';

test('статика движка ребаланса совпадает с auto из полигона компаунда', () => {
  const a = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'auto' });
  const b = simulateRebalance({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, rebalanceEveryDays: 0 });
  assert.ok(Math.abs(a.finalWealth - b.finalWealth) < 0.01, `${a.finalWealth} vs ${b.finalWealth}`);
  assert.equal(b.turnover, 0);
  assert.equal(b.rebalances, 0);
});

test('целевые доли: сумма 1, полы и потолки соблюдены', () => {
  const scores = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b.apr]));
  const t = computeTargetShares(DEFAULT_BLOCKS, scores, RISK_LIMITS);
  const sum = Object.values(t).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  for (const b of DEFAULT_BLOCKS) {
    const lim = RISK_LIMITS[b.key];
    assert.ok(t[b.key] >= lim.floor - 1e-9 && t[b.key] <= lim.cap + 1e-9, `${b.key}: ${t[b.key]}`);
  }
});

test('ротация по доходности вкладывает больше в доходные блоки', () => {
  const scores = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b.apr]));
  const t = computeTargetShares(DEFAULT_BLOCKS, scores, RISK_LIMITS);
  assert.ok(Math.abs(t.windows - RISK_LIMITS.windows.cap) < 1e-9);
  assert.ok(Math.abs(t.permanent - RISK_LIMITS.permanent.cap) < 1e-9);
  assert.equal(t.carry, 0);
  assert.ok(Math.abs(t.portals - RISK_LIMITS.portals.cap) < 1e-9);
});

test('риск-штраф снижает долю рискованных блоков', () => {
  const raw = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b.apr]));
  const risk = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b.apr - (b.high - b.low) / 2]));
  const tRaw = computeTargetShares(DEFAULT_BLOCKS, raw, RISK_LIMITS);
  const tRisk = computeTargetShares(DEFAULT_BLOCKS, risk, RISK_LIMITS);
  assert.ok(tRisk.portals <= tRaw.portals + 1e-9);
  assert.ok(tRisk.core >= tRaw.core - 1e-9, 'ядро как резерв получает больше при риск-штрафе');
});

test('ребаланс двигает капитал, платит комиссии и считает оборот', () => {
  const opts = VARIANTS.find((v) => v.key === 'risk-quarterly').opts;
  const r = simulateRebalance({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, ...opts });
  assert.ok(r.rebalances > 1);
  assert.ok(r.turnover > 0);
  assert.ok(r.protocolFees > 0);
  assert.ok(Math.abs(r.finalWealth - (r.grossAssets - r.liquidationFees)) < 1e-9);
});

test('гистерезис: при огромном пороге выгоды и без нарушения лимитов не торгуем', () => {
  const blocks = [
    { ...DEFAULT_BLOCKS[0], key: 'a', share: 0.5, apr: 0.10, low: 0.10, high: 0.10, gas: 1, swapBps: 10, exitGas: 1, exitSwapBps: 10, payoutDays: 30 },
    { ...DEFAULT_BLOCKS[0], key: 'b', share: 0.5, apr: 0.09, low: 0.09, high: 0.09, gas: 1, swapBps: 10, exitGas: 1, exitSwapBps: 10, payoutDays: 30 },
  ];
  const limits = { a: { floor: 0.4, cap: 0.6 }, b: { floor: 0.4, cap: 0.6 } };
  const r = simulateRebalance({
    capital: 100000,
    blocks,
    horizonYears: 1,
    rebalanceEveryDays: 90,
    limits,
    edgeMultiplier: 1e9,
  });
  assert.equal(r.rebalances, 0);
  assert.equal(r.turnover, 0);
});

test('при edgeMultiplier = 0 ребаланс в те же условия происходит', () => {
  const blocks = [
    { ...DEFAULT_BLOCKS[0], key: 'a', share: 0.5, apr: 0.10, low: 0.10, high: 0.10, gas: 1, swapBps: 10, exitGas: 1, exitSwapBps: 10, payoutDays: 30 },
    { ...DEFAULT_BLOCKS[0], key: 'b', share: 0.5, apr: 0.09, low: 0.09, high: 0.09, gas: 1, swapBps: 10, exitGas: 1, exitSwapBps: 10, payoutDays: 30 },
  ];
  const limits = { a: { floor: 0.4, cap: 0.6 }, b: { floor: 0.4, cap: 0.6 } };
  const r = simulateRebalance({
    capital: 100000,
    blocks,
    horizonYears: 1,
    rebalanceEveryDays: 90,
    limits,
    edgeMultiplier: 0,
  });
  assert.ok(r.rebalances > 0);
  assert.ok(r.turnover > 0);
});

test('нарушение пола/потолка триггерит ребаланс даже при высоком edgeMultiplier', () => {
  const r = simulateRebalance({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 10,
    rebalanceEveryDays: 90,
    riskLambda: 1,
    edgeMultiplier: 1e9,
    guard: true,
  });
  // старт 40/20/15/10/10/5 при лимите core cap 45 и floor 30 — нарушения нет,
  // но при высоких ставках доли уходят за потолки — ребаланс обязан сработать.
  assert.ok(r.rebalances > 0);
});

test('Монте-Карло детерминирован и ротация не ниже статики в базовой модели', () => {
  const opts = VARIANTS.find((v) => v.key === 'yield-quarterly').opts;
  const a = runRebalanceMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 50, seed: 42, options: opts });
  const b = runRebalanceMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 50, seed: 42, options: opts });
  assert.deepEqual(a, b);
  assert.ok(a.p10 <= a.p50 && a.p50 <= a.p90);
  const stat = runRebalanceMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 50, seed: 42, options: { rebalanceEveryDays: 0 } });
  assert.ok(a.p50 > stat.p50, 'в этой модели ротация должна выигрывать по медиане');
});
