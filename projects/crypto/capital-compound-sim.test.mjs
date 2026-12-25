import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulatePortfolio,
  breakevenAmount,
  weightedApr,
  makeRng,
  triangular,
  runMonteCarlo,
  DEFAULT_BLOCKS,
  SCENARIOS,
} from './capital-compound-sim.mjs';

const zeroFeeBlock = {
  key: 'test',
  name: 'Test',
  share: 1,
  apr: 0.10,
  low: 0.10,
  high: 0.10,
  payoutDays: 30,
  gas: 0,
  swapBps: 0,
  exitGas: 0,
  exitSwapBps: 0,
  lossProb: 0,
  lossSeverity: 0,
};

test('веса аллокации из стратегии дают ~10.7% годовых', () => {
  const total = DEFAULT_BLOCKS.reduce((s, b) => s + b.share, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.ok(Math.abs(weightedApr(DEFAULT_BLOCKS) - 0.107) < 1e-9);
});

test('простой процент без реинвеста: $100k @ 10% за год = $110k', () => {
  const res = simulatePortfolio({
    capital: 100000,
    blocks: [zeroFeeBlock],
    horizonYears: 1,
    policy: 'none',
  });
  assert.ok(Math.abs(res.finalWealth - 110000) < 1);
  assert.equal(res.cash, 0);
  assert.ok(res.withdrawn > 0);
});

test('сложный процент с реинвестом: совпадает с формулой (1+r*30/365)^N', () => {
  const r = 0.10;
  const daily = (r * 30) / 365;
  const events = 121; // 10 лет: выплаты на 30..3630-й день
  const tail = 20; // остаток дней 10-го года
  const expected = 100000 * Math.pow(1 + daily, events) * (1 + (r * tail) / 365);
  const res = simulatePortfolio({
    capital: 100000,
    blocks: [zeroFeeBlock],
    horizonYears: 10,
    policy: 'auto',
  });
  assert.ok(Math.abs(res.finalWealth - expected) / expected < 1e-6, `получено ${res.finalWealth}, ждали ${expected}`);
  assert.ok(res.finalWealth > 200000 + 50000, 'сложный процент должен заметно опережать простой (200k)');
});

test('комиссии уменьшают результат и попадают в totalFees', () => {
  const free = simulatePortfolio({ capital: 100000, blocks: [zeroFeeBlock], horizonYears: 10, policy: 'auto' });
  const withFees = simulatePortfolio({
    capital: 100000,
    blocks: [{ ...zeroFeeBlock, gas: 5, swapBps: 10, exitGas: 5, exitSwapBps: 10 }],
    horizonYears: 10,
    policy: 'auto',
  });
  assert.ok(withFees.finalWealth < free.finalWealth);
  assert.ok(withFees.totalFees > 0);
  assert.ok(Math.abs(withFees.finalWealth - (withFees.grossAssets - withFees.liquidationFees)) < 1e-9);
  assert.ok(Math.abs(withFees.totalFees - (withFees.protocolFees + withFees.liquidationFees)) < 1e-9);
});

test('реинвест не делается, если выгода не покрывает комиссию', () => {
  // $100k @ 10%: месячный доход ~$822 < цена входа $1000 — реинвест отклоняется.
  const res = simulatePortfolio({
    capital: 100000,
    blocks: [{ ...zeroFeeBlock, gas: 1000 }],
    horizonYears: 1,
    policy: 'auto',
  });
  assert.equal(res.protocolFees, 0);
  assert.ok(res.cash > 0);
  assert.ok(Math.abs(res.finalWealth - 110000) < 1);
});

test('точка безубыточности: при C* выгода равна комиссии', () => {
  const b = { ...zeroFeeBlock, apr: 0.08, gas: 2, swapBps: 5 };
  for (const T of [1, 3, 5, 10]) {
    const C = breakevenAmount(b, T);
    assert.ok(Number.isFinite(C) && C > 0);
    const s = b.swapBps / 10000;
    const net = C * (1 - s) - b.gas;
    const growth = Math.pow(1 + b.apr, T) - 1;
    const fee = b.gas + s * C;
    assert.ok(Math.abs(net * growth - fee) < 1e-6, `T=${T}: ${net * growth} vs ${fee}`);
  }
});

test('порог реинвеста: большие комиссии → выгодно копить, а не реинвестировать часто', () => {
  const cheap = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'auto' });
  const expensive = simulatePortfolio({
    capital: 150000,
    blocks: DEFAULT_BLOCKS,
    horizonYears: 10,
    policy: 'auto',
    gasScale: 10,
  });
  assert.ok(expensive.finalWealth < cheap.finalWealth);
  assert.ok(expensive.totalFees > cheap.totalFees);
});

test('авто-реинвест в тот же инструмент ≥ простого процента', () => {
  const auto = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'auto' });
  const none = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'none' });
  assert.ok(auto.finalWealth > none.finalWealth);
});

test('сценарии упорядочены: пессимистичный < базовый < оптимистичный', () => {
  const r = {};
  for (const [key, sc] of Object.entries(SCENARIOS)) {
    r[key] = simulatePortfolio({
      capital: 150000,
      blocks: DEFAULT_BLOCKS,
      horizonYears: 10,
      policy: 'auto',
      scenarioScale: sc.scale,
    }).finalWealth;
  }
  assert.ok(r.pessimistic < r.base && r.base < r.optimistic);
});

test('сумма долей ≠ 1 — ошибка', () => {
  assert.throws(() =>
    simulatePortfolio({
      capital: 100000,
      blocks: [{ ...zeroFeeBlock, share: 0.9 }],
      horizonYears: 1,
    })
  );
});

test('Монте-Карло детерминирован по seed', () => {
  const a = runMonteCarlo({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 50, seed: 42, policy: 'auto' });
  const b = runMonteCarlo({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 50, seed: 42, policy: 'auto' });
  assert.deepEqual(a, b);
  assert.ok(a.p10 <= a.p50 && a.p50 <= a.p90);
  assert.ok(a.mean > 150000);
});

test('PRNG и треугольное распределение в границах', () => {
  const rng = makeRng(1);
  for (let i = 0; i < 1000; i++) {
    const x = triangular(rng, 0.02, 0.06, 0.10);
    assert.ok(x >= 0.02 - 1e-12 && x <= 0.10 + 1e-12);
  }
});
