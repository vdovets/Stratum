#!/usr/bin/env node
// Ребаланс-полигон: ротация капитала к лучшим сейчас блокам с риск-лимитами.
// Надстройка к capital-compound-sim.mjs: доли блоков меняются во времени,
// капитал перекладывается между блоками с учётом комиссий (газ + своп).
//
// Запуск:
//   node capital-rebalance-sim.mjs
//   node capital-rebalance-sim.mjs --capital 150000 --years 10 --runs 1000 --seed 42
//
// Риск-менеджмент:
//  * floor/cap на долю каждого блока (RISK_LIMITS) — ликвидный пол ядра и потолки риска;
//  * риск-оценка блока = ставка − riskLambda * (high − low)/2 (штраф за разброс ставок);
//  * гистерезис: двигаем, только если выгода за период > edgeMultiplier * комиссии;
//  * минимальный оборот minMoveShare — мелочь не гоняем;
//  * loss guard: после потери блока его оценка снижается на guardPenalty на год.
//
// Движок статического режима (rebalanceEveryDays = 0) повторяет политику 'auto'
// из capital-compound-sim.mjs — тест сверяет совпадение.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_BLOCKS, makeRng, triangular, percentile } from './capital-compound-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Лимиты долей: пол = защита от «вышли из ядра», потолок = лимит риска на блок.
export const RISK_LIMITS = {
  core: { floor: 0.30, cap: 0.45 },
  permanent: { floor: 0, cap: 0.25 },
  windows: { floor: 0, cap: 0.25 },
  satellites: { floor: 0, cap: 0.15 },
  carry: { floor: 0, cap: 0.15 },
  portals: { floor: 0, cap: 0.05 },
};

export const VARIANTS = [
  { key: 'static', label: 'Статично (авто-реинвест)', opts: { rebalanceEveryDays: 0 } },
  { key: 'yield-quarterly', label: 'Ротация по доходности, квартал', opts: { rebalanceEveryDays: 90, riskLambda: 0 } },
  { key: 'risk-monthly', label: 'Риск-ротация, месяц', opts: { rebalanceEveryDays: 30, riskLambda: 1, guard: true } },
  { key: 'risk-quarterly', label: 'Риск-ротация, квартал', opts: { rebalanceEveryDays: 90, riskLambda: 1, guard: true } },
  { key: 'risk-annual', label: 'Риск-ротация, год', opts: { rebalanceEveryDays: 365, riskLambda: 1, guard: true } },
];

// Целевые доли: полы → жадное заполнение по убыванию оценки до потолков.
export function computeTargetShares(blocks, scores, limits = RISK_LIMITS) {
  const target = {};
  let used = 0;
  let sumCaps = 0;
  for (const b of blocks) {
    const lim = limits[b.key] || { floor: 0, cap: 1 };
    if (lim.floor > lim.cap) throw new Error(`floor > cap для блока ${b.key}`);
    target[b.key] = lim.floor;
    used += lim.floor;
    sumCaps += lim.cap;
  }
  if (used > 1 + 1e-9) throw new Error('Сумма полов больше 1');
  if (sumCaps < 1 - 1e-9) throw new Error('Сумма потолков меньше 1 — некуда разместить капитал');
  let remaining = 1 - used;
  const order = [...blocks].sort((a, b) => (scores[b.key] ?? 0) - (scores[a.key] ?? 0));
  for (const b of order) {
    const lim = limits[b.key] || { floor: 0, cap: 1 };
    const room = Math.max(0, lim.cap - target[b.key]);
    const add = Math.min(room, remaining);
    target[b.key] += add;
    remaining -= add;
  }
  if (remaining > 1e-9) throw new Error('Не удалось разместить остаток ' + remaining);
  return target;
}

/**
 * Симуляция с ребалансом.
 * rebalanceEveryDays = 0 — без ребаланса (авто-реинвест в тот же блок).
 */
export function simulateRebalance({
  capital,
  blocks,
  horizonYears,
  rebalanceEveryDays = 0,
  riskLambda = 0,
  limits = RISK_LIMITS,
  edgeMultiplier = 1,
  minMoveShare = 0.005,
  guard = false,
  guardPenalty = 0.05,
  scenarioScale = 1,
  ratesByYear = null,
  applyLosses = false,
  rng = null,
  gasScale = 1,
}) {
  const totalShare = blocks.reduce((s, b) => s + b.share, 0);
  if (Math.abs(totalShare - 1) > 1e-9) throw new Error('Сумма долей блоков должна быть 1');

  const days = Math.round(horizonYears * 365);
  const state = blocks.map((b) => ({
    ...b,
    cap: capital * b.share,
    accrued: 0,
    gas: b.gas * gasScale,
    exitGas: b.exitGas * gasScale,
    guardedUntil: 0,
  }));

  let cash = 0;
  let fees = 0;
  let grossYield = 0;
  let turnover = 0;
  let rebalances = 0;
  const series = [];

  const rateFor = (i, day) => {
    if (ratesByYear) {
      const y = Math.min(ratesByYear.length - 1, Math.floor((day - 1) / 365));
      return ratesByYear[y][i];
    }
    return state[i].apr * scenarioScale;
  };

  function tryReinvest(idx, amount, day) {
    const b = state[idx];
    const remYears = (days - day) / 365;
    if (amount <= 0 || remYears <= 0) return 0;
    const s = b.swapBps / 10000;
    const fee = b.gas + s * amount;
    const net = amount - fee;
    if (net <= 0) return 0;
    const r = Math.max(0, rateFor(idx, day));
    const growth = Math.pow(1 + r, remYears) - 1;
    if (net * growth <= fee) return 0;
    b.cap += net;
    fees += fee;
    return amount;
  }

  function doRebalance(day) {
    const total = state.reduce((s, b) => s + b.cap, 0);
    if (total <= 0) return;
    const current = state.map((b) => b.cap / total);

    const scores = {};
    for (const b of state) {
      const spread = (b.high - b.low) / 2;
      let sc = rateFor(state.indexOf(b), day) - riskLambda * spread;
      if (guard && b.guardedUntil > day) sc -= guardPenalty;
      scores[b.key] = sc;
    }

    const targetMap = computeTargetShares(state, scores, limits);
    const target = state.map((b) => targetMap[b.key]);
    let deltas = target.map((t, i) => t - current[i]);

    // Минимальный оборот: если все движения меньше minMoveShare — не трогаем.
    const moved = deltas.reduce((s, d) => s + (d > 0 ? d : 0), 0) * total;
    if (moved < minMoveShare * total) return;
    // Нарушение лимитов (вышли за пол/потолок) — повод для ребаланса всегда.
    const breach = state.some((b, i) => {
      const lim = limits[b.key] || { floor: 0, cap: 1 };
      return current[i] > lim.cap + 1e-9 || current[i] < lim.floor - 1e-9;
    });

    // Гистерезис: без нарушения лимитов двигаем, только если выгода за период > комиссии.
    const currentScore = current.reduce((s, c, i) => s + c * scores[state[i].key], 0);
    const targetScore = target.reduce((s, t, i) => s + t * scores[state[i].key], 0);
    const periodYears = rebalanceEveryDays / 365;
    const expectedGain = Math.max(0, targetScore - currentScore) * total * periodYears;

    let estCost = 0;
    for (let i = 0; i < state.length; i++) {
      const amt = deltas[i] * total;
      if (Math.abs(amt) < 1e-9) continue;
      if (amt < 0) estCost += state[i].exitGas + (state[i].exitSwapBps / 10000) * -amt;
      else estCost += state[i].gas + (state[i].swapBps / 10000) * amt;
    }
    if (!breach && expectedGain <= estCost * edgeMultiplier) return;

    // Продажи (уменьшаем долю) → деньги в кэш, платим комиссию выхода.
    let proceeds = 0;
    for (let i = 0; i < state.length; i++) {
      if (deltas[i] < 0) {
        const amt = Math.min(-deltas[i] * total, state[i].cap);
        if (amt <= 0) continue;
        const fee = state[i].exitGas + (state[i].exitSwapBps / 10000) * amt;
        state[i].cap -= amt;
        proceeds += amt - fee;
        fees += fee;
        turnover += amt;
      }
    }

    // Покупки (увеличиваем долю) — пропорционально потребности.
    const buyTotal = deltas.reduce((s, d) => s + (d > 0 ? d : 0), 0) * total;
    const scale = buyTotal > 0 ? Math.min(1, proceeds / buyTotal) : 0;
    for (let i = 0; i < state.length; i++) {
      if (deltas[i] > 0) {
        const spend = deltas[i] * total * scale;
        if (spend <= 0) continue;
        const fee = state[i].gas + (state[i].swapBps / 10000) * spend;
        state[i].cap += spend - fee;
        fees += fee;
        turnover += spend;
      }
    }
    cash += Math.max(0, proceeds - buyTotal * scale);
    rebalances++;
  }

  for (let day = 1; day <= days; day++) {
    if (applyLosses && rng && day > 1 && (day - 1) % 365 === 0) {
      for (const b of state) {
        if (rng() < b.lossProb) {
          b.cap *= 1 - b.lossSeverity;
          if (guard) b.guardedUntil = day + 365;
        }
      }
    }

    for (let i = 0; i < state.length; i++) {
      const b = state[i];
      b.accrued += b.cap * (rateFor(i, day) / 365);
      if (day % b.payoutDays === 0) {
        const amount = b.accrued;
        b.accrued = 0;
        if (amount <= 0) continue;
        grossYield += amount;
        const used = tryReinvest(i, amount, day);
        if (used === 0) cash += amount;
      }
    }

    if (rebalanceEveryDays > 0 && day % rebalanceEveryDays === 0 && day < days) {
      doRebalance(day);
    }

    if (day % 365 === 0 || day === days) {
      let gross = cash;
      for (const b of state) gross += b.cap + b.accrued;
      series.push({ year: +(day / 365).toFixed(2), gross, fees, cash, turnover });
    }
  }

  let grossAssets = cash;
  let liquidationFees = 0;
  for (const b of state) {
    const value = b.cap + b.accrued;
    grossAssets += value;
    liquidationFees += b.exitGas + (b.exitSwapBps / 10000) * value;
  }
  const finalWealth = grossAssets - liquidationFees;
  const totalFees = fees + liquidationFees;

  return {
    finalWealth,
    grossAssets,
    liquidationFees,
    totalFees,
    protocolFees: fees,
    turnover,
    rebalances,
    cash,
    grossYield,
    netProfit: finalWealth - capital,
    cagr: Math.pow(finalWealth / capital, 1 / horizonYears) - 1,
    series,
  };
}

export function runRebalanceMC({ capital, blocks, horizonYears, runs, seed, options }) {
  const results = [];
  for (let run = 0; run < runs; run++) {
    const rng = makeRng(seed + run);
    const regime = triangular(rng, 0.75, 1.0, 1.25);
    const ratesByYear = [];
    for (let y = 0; y < horizonYears; y++) {
      ratesByYear.push(blocks.map((b) => Math.max(0, triangular(rng, b.low, b.apr, b.high) * regime)));
    }
    const res = simulateRebalance({
      capital,
      blocks,
      horizonYears,
      ratesByYear,
      applyLosses: true,
      rng,
      ...options,
    });
    results.push(res.finalWealth);
  }
  results.sort((a, b) => a - b);
  const mean = results.reduce((a, b) => a + b, 0) / results.length;
  return {
    runs,
    seed,
    horizonYears,
    p10: percentile(results, 0.1),
    p50: percentile(results, 0.5),
    p90: percentile(results, 0.9),
    mean,
  };
}

function parseArgs(argv) {
  const args = { capital: 150000, years: 10, runs: 1000, seed: 42 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--capital') args.capital = Number(next());
    else if (a === '--years') args.years = Number(next());
    else if (a === '--runs') args.runs = Number(next());
    else if (a === '--seed') args.seed = Number(next());
    else if (a === '--out') args.out = next();
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const fmtMoney = (v) => '$' + Math.round(v).toLocaleString('en-US');
const fmtPct = (v, d = 2) => (v * 100).toFixed(d) + '%';

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('Использование: node capital-rebalance-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42] [--out data/capital-rebalance-2026-12-23.json]');
    return;
  }
  const { capital, years, runs, seed } = args;
  const blocks = DEFAULT_BLOCKS;

  console.log(`Капитал: ${fmtMoney(capital)}; горизонт: ${years} лет; стартовая аллокация как в стратегии`);
  console.log('Лимиты долей:', Object.entries(RISK_LIMITS).map(([k, l]) => `${k} ${fmtPct(l.floor, 0)}–${fmtPct(l.cap, 0)}`).join(' | '));

  // 1) Детерминированные сценарии × варианты (10 лет).
  const scenarios = {};
  for (const [key, scale] of Object.entries({ pessimistic: 0.8, base: 1.0, optimistic: 1.25 })) {
    scenarios[key] = {};
    for (const v of VARIANTS) {
      const res = simulateRebalance({ capital, blocks, horizonYears: years, scenarioScale: scale, ...v.opts });
      scenarios[key][v.key] = res;
    }
  }

  // 2) Горизонты 1/3/5/10 лет для static и risk-quarterly.
  const horizons = {};
  for (const h of [1, 3, 5, 10]) {
    horizons[h] = {};
    for (const v of VARIANTS) {
      horizons[h][v.key] = simulateRebalance({ capital, blocks, horizonYears: h, ...v.opts });
    }
  }

  // 3) Монте-Карло 5 и 10 лет по вариантам.
  const monteCarlo = {};
  for (const h of [5, 10]) {
    monteCarlo[h] = {};
    for (const v of VARIANTS) {
      monteCarlo[h][v.key] = runRebalanceMC({
        capital,
        blocks,
        horizonYears: h,
        runs,
        seed,
        options: v.opts,
      });
    }
  }

  const out = {
    generatedAt: new Date().toISOString(),
    capital,
    years,
    blocks,
    riskLimits: RISK_LIMITS,
    variants: VARIANTS,
    assumptions: {
      note: 'модель допущений, не бэктест; ротация видит ставку текущего периода',
      rotation: 'оценка блока = ставка − riskLambda·(high−low)/2; пол/потолок долей; гистерезис по комиссиям',
    },
    scenarios,
    horizons,
    monteCarlo,
  };

  const outPath = args.out
    ? path.resolve(process.cwd(), args.out)
    : path.join(__dirname, 'data', 'capital-rebalance-2026-12-23.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('\nJSON:', outPath);

  console.log('\n=== База, 10 лет ===');
  for (const v of VARIANTS) {
    const r = scenarios.base[v.key];
    console.log(
      `${v.key.padEnd(16)} итог ${fmtMoney(r.finalWealth).padStart(12)}  CAGR ${fmtPct(r.cagr)}  комиссии ${fmtMoney(r.totalFees)}  оборот ${fmtMoney(r.turnover)}  ребалансов ${r.rebalances}`
    );
  }
  console.log('\n=== Сценарии, 10 лет ===');
  for (const key of ['pessimistic', 'base', 'optimistic']) {
    console.log(
      key.padEnd(12),
      VARIANTS.map((v) => `${v.key} ${fmtMoney(scenarios[key][v.key].finalWealth)}`).join(' | ')
    );
  }
  console.log('\n=== Горизонты, статика vs риск-квартал ===');
  for (const [h, row] of Object.entries(horizons)) {
    console.log(
      `${h} лет: static ${fmtMoney(row.static.finalWealth)}  risk-quarterly ${fmtMoney(row['risk-quarterly'].finalWealth)}  yield-quarterly ${fmtMoney(row['yield-quarterly'].finalWealth)}`
    );
  }
  console.log('\n=== Монте-Карло, 10 лет ===');
  for (const v of VARIANTS) {
    const m = monteCarlo[10][v.key];
    console.log(
      `${v.key.padEnd(16)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}`
    );
  }
  console.log('\n=== Монте-Карло, 5 лет ===');
  for (const v of VARIANTS) {
    const m = monteCarlo[5][v.key];
    console.log(
      `${v.key.padEnd(16)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}`
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
