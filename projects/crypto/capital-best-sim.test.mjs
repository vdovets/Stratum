import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGGRESSIVE_LIMITS,
  BEST_VARIANTS,
} from './capital-best-sim.mjs';
import { DEFAULT_BLOCKS, simulatePortfolio } from './capital-compound-sim.mjs';
import { simulateGuarded, runGuardMC, trapPaths } from './capital-guard-sim.mjs';

const byKey = (key) => BEST_VARIANTS.find((v) => v.key === key).cfg;

test('агрессивные лимиты корректны: полы ≤ потолки, сумма потолков ≥ 1', () => {
  let sumCaps = 0;
  let sumFloors = 0;
  for (const b of DEFAULT_BLOCKS) {
    const lim = AGGRESSIVE_LIMITS[b.key];
    assert.ok(lim, 'нет лимита для ' + b.key);
    assert.ok(lim.floor <= lim.cap);
    sumFloors += lim.floor;
    sumCaps += lim.cap;
  }
  assert.ok(sumFloors <= 1);
  assert.ok(sumCaps >= 1);
});

test('static из финальной модели совпадает с auto из базового полигона', () => {
  const a = simulatePortfolio({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, policy: 'auto' });
  const b = simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, ...byKey('static') });
  assert.ok(Math.abs(a.finalWealth - b.finalWealth) < 0.01, `${a.finalWealth} vs ${b.finalWealth}`);
});

test('детерминированная база: агрессивная модель > совет > статика по итогу', () => {
  const run = (key) => simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 10, ...byKey(key) });
  const stat = run('static');
  const advice = run('advice');
  const best = run('best-naive');
  const bestF = run('best-filtered');
  const monthly = run('best-monthly');
  assert.ok(Math.abs(advice.finalWealth - 440303) < 5, `advice=${advice.finalWealth}`);
  assert.ok(best.finalWealth > advice.finalWealth);
  assert.ok(best.finalWealth > stat.finalWealth);
  assert.ok(Math.abs(bestF.finalWealth - best.finalWealth) < 0.01, 'без шума фильтр не меняет результат');
  assert.ok(monthly.finalWealth > bestF.finalWealth);
});

test('ловушка промо-пика: фильтр улучшает агрессивную модель и режет оборот', () => {
  const paths = trapPaths({ blocks: DEFAULT_BLOCKS, years: 2 });
  const naive = simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 2, paths, ...byKey('best-naive') });
  const filtered = simulateGuarded({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 2, paths, ...byKey('best-filtered') });
  assert.ok(filtered.finalWealth > naive.finalWealth, `${filtered.finalWealth} vs ${naive.finalWealth}`);
  assert.ok(filtered.turnover < naive.turnover);
});

test('Монте-Карло детерминирован и упорядочен', () => {
  const cfgs = BEST_VARIANTS.filter((v) => ['advice', 'best-filtered'].includes(v.key));
  const a = runGuardMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 20, seed: 42, variantCfgs: cfgs });
  const b = runGuardMC({ capital: 150000, blocks: DEFAULT_BLOCKS, horizonYears: 5, runs: 20, seed: 42, variantCfgs: cfgs });
  assert.deepEqual(a, b);
  for (const v of cfgs) {
    assert.ok(a[v.key].p10 <= a[v.key].p50 && a[v.key].p50 <= a[v.key].p90);
  }
});
