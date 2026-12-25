#!/usr/bin/env node
// Полигон капитала: $150 000, реинвест (сложный процент), комиссии, прогноз.
// Запуск:
//   node capital-compound-sim.mjs
//   node capital-compound-sim.mjs --capital 150000 --years 10 --runs 1000 --seed 42
//   node capital-compound-sim.mjs --out data/capital-compound-2026-12-23.json
// Без сети и зависимостей. Ставки — снимок стратегий (docs/final-strategy-2026-12-21.md,
// docs/earn-scan-2026-12-22.md), номинальные APR: реинвест даёт видимый эффект
// сложного процента. Это модель допущений, а не гарантия и не бэктест.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Доли — итоговая аллокация (final-strategy-2026-12-21.md, раздел 4).
// payoutDays — как часто доход становится доступен (месяц/квартал/погашение PT).
// gas — разовая стоимость операции реинвеста/вывода, $; swapBps — своп/проскальзывание, б.п.
// low/high — годовая ставка для Монте-Карло; lossProb/lossSeverity — риск потерь раз в год.
export const DEFAULT_BLOCKS = [
  {
    key: 'core',
    name: 'Ядро (Ember/Fluid/Morpho/Aave)',
    share: 0.40,
    apr: 0.080,
    low: 0.064,
    high: 0.096,
    payoutDays: 30,
    gas: 2,
    swapBps: 5,
    exitGas: 3,
    exitSwapBps: 5,
    lossProb: 0.01,
    lossSeverity: 0.20,
  },
  {
    key: 'permanent',
    name: 'Постоянные (Pharos r25 / TRON Energy)',
    share: 0.20,
    apr: 0.130,
    low: 0.104,
    high: 0.156,
    payoutDays: 90,
    gas: 1,
    swapBps: 10,
    exitGas: 2,
    exitSwapBps: 10,
    lossProb: 0.02,
    lossSeverity: 0.20,
  },
  {
    key: 'windows',
    name: 'Окна-фикс (Pendle PT, погашение ~6 мес)',
    share: 0.15,
    apr: 0.180,
    low: 0.10,
    high: 0.26,
    payoutDays: 180,
    gas: 3,
    swapBps: 10,
    exitGas: 3,
    exitSwapBps: 10,
    lossProb: 0.01,
    lossSeverity: 0.15,
  },
  {
    key: 'satellites',
    name: 'Сателлиты (HLP / Gains)',
    share: 0.10,
    apr: 0.100,
    low: 0.04,
    high: 0.16,
    payoutDays: 30,
    gas: 1,
    swapBps: 10,
    exitGas: 1.5,
    exitSwapBps: 10,
    lossProb: 0.08,
    lossSeverity: 0.20,
  },
  {
    key: 'carry',
    name: 'Кэрри-боты (funding BTC/ETH)',
    share: 0.10,
    apr: 0.060,
    low: 0.02,
    high: 0.10,
    payoutDays: 30,
    gas: 1.5,
    swapBps: 10,
    exitGas: 1.5,
    exitSwapBps: 10,
    lossProb: 0.05,
    lossSeverity: 0.05,
  },
  {
    key: 'portals',
    name: 'Портальные окна (новые протоколы)',
    share: 0.05,
    apr: 0.120,
    low: 0.0,
    high: 0.50,
    payoutDays: 180,
    gas: 5,
    swapBps: 20,
    exitGas: 5,
    exitSwapBps: 20,
    lossProb: 0.15,
    lossSeverity: 0.50,
  },
];

export const SCENARIOS = {
  pessimistic: { label: 'Пессимистичный (×0,8 к ставкам)', scale: 0.8 },
  base: { label: 'Базовый (ставки как в стратегии)', scale: 1.0 },
  optimistic: { label: 'Оптимистичный (×1,25)', scale: 1.25 },
};

export const CADENCES = {
  monthly: 30,
  quarterly: 90,
  semiannual: 180,
  annual: 365,
};

// Детерминированный PRNG (mulberry32) — воспроизводимость Монте-Карло.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Треугольное распределение: mode — базовая ставка, low/high — границы.
export function triangular(rng, low, mode, high) {
  if (high <= low) return mode;
  const u = rng();
  const c = (mode - low) / (high - low);
  if (u < c) return low + Math.sqrt(u * (high - low) * (mode - low));
  return high - Math.sqrt((1 - u) * (high - low) * (high - mode));
}

export function weightedApr(blocks) {
  return blocks.reduce((sum, b) => sum + b.share * b.apr, 0);
}

// Минимальная сумма реинвеста, при которой он выгоден за remainingYears:
// net = C(1-s) - gas; выгода net*((1+r)^T - 1) > fee = gas + s*C.
export function breakevenAmount(block, remainingYears) {
  const r = block.apr;
  const s = block.swapBps / 10000;
  const growth = Math.pow(1 + r, remainingYears) - 1;
  const denom = (1 - s) * growth - s;
  if (denom <= 0) return Infinity;
  return (block.gas * (1 + growth)) / denom;
}

/**
 * Симуляция портфеля.
 * policy: 'none' | 'auto' | 'monthly' | 'quarterly' | 'semiannual' | 'annual' | 'threshold'
 * ratesByYear: необязательная матрица годовых ставок [год][блок] (для Монте-Карло).
 */
export function simulatePortfolio({
  capital,
  blocks,
  horizonYears,
  policy = 'auto',
  threshold = 50,
  scenarioScale = 1,
  ratesByYear = null,
  applyLosses = false,
  rng = null,
  gasScale = 1,
}) {
  const totalShare = blocks.reduce((s, b) => s + b.share, 0);
  if (Math.abs(totalShare - 1) > 1e-9) throw new Error('Сумма долей блоков должна быть 1, получено ' + totalShare);

  const days = Math.round(horizonYears * 365);
  const state = blocks.map((b) => ({
    ...b,
    cap: capital * b.share,
    accrued: 0,
    gas: b.gas * gasScale,
    exitGas: b.exitGas * gasScale,
  }));

  let cash = 0;
  let withdrawn = 0;
  let fees = 0;
  let grossYield = 0;
  const series = [];

  const rateFor = (i, day) => {
    if (ratesByYear) {
      const y = Math.min(ratesByYear.length - 1, Math.floor((day - 1) / 365));
      return ratesByYear[y][i];
    }
    return state[i].apr * scenarioScale;
  };

  // Пробуем реинвестировать amount в блок idx. Возвращает сколько потрачено (0 — отказ).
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
    const benefit = net * growth;
    if (benefit <= fee) return 0; // реинвест невыгоден — деньги ждут
    b.cap += net;
    fees += fee;
    return amount;
  }

  function reinvestPooled(day) {
    if (cash <= 0) return;
    const total = cash;
    let remaining = total;
    for (let i = 0; i < state.length; i++) {
      const amt = total * state[i].share;
      const used = tryReinvest(i, amt, day);
      remaining -= used;
    }
    cash = remaining;
  }

  for (let day = 1; day <= days; day++) {
    // Риск потерь в начале каждого следующего года (только Монте-Карло).
    if (applyLosses && rng && day > 1 && (day - 1) % 365 === 0) {
      for (const b of state) {
        if (rng() < b.lossProb) b.cap *= 1 - b.lossSeverity;
      }
    }

    for (let i = 0; i < state.length; i++) {
      const b = state[i];
      const r = rateFor(i, day);
      b.accrued += b.cap * (r / 365);

      if (day % b.payoutDays === 0) {
        const amount = b.accrued;
        b.accrued = 0;
        if (amount <= 0) continue;
        grossYield += amount;
        if (policy === 'none') {
          const fee = b.exitGas + (b.exitSwapBps / 10000) * amount;
          withdrawn += amount - fee;
          fees += fee;
        } else if (policy === 'auto') {
          const used = tryReinvest(i, amount, day);
          if (used === 0) cash += amount;
        } else {
          cash += amount;
        }
      }
    }

    if (policy in CADENCES) {
      if (day % CADENCES[policy] === 0) reinvestPooled(day);
    } else if (policy === 'threshold') {
      if (cash >= threshold) reinvestPooled(day);
    }

    if (day % 365 === 0 || day === days) {
      let gross = cash + withdrawn;
      for (const b of state) gross += b.cap + b.accrued;
      series.push({ year: +(day / 365).toFixed(2), gross, fees, cash, withdrawn });
    }
  }

  let grossAssets = cash + withdrawn;
  let liquidationFees = 0;
  for (const b of state) {
    const value = b.cap + b.accrued;
    grossAssets += value;
    liquidationFees += b.exitGas + (b.exitSwapBps / 10000) * value;
  }
  const finalWealth = grossAssets - liquidationFees;
  const totalFees = fees + liquidationFees;

  return {
    policy,
    horizonYears,
    capital,
    finalWealth,
    grossAssets,
    liquidationFees,
    totalFees,
    protocolFees: fees,
    withdrawn,
    cash,
    grossYield,
    netProfit: finalWealth - capital,
    cagr: Math.pow(finalWealth / capital, 1 / horizonYears) - 1,
    series,
  };
}

export function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function runMonteCarlo({ capital, blocks, horizonYears, runs, seed, policy, threshold }) {
  const results = [];
  for (let run = 0; run < runs; run++) {
    const rng = makeRng(seed + run);
    // Персистентный режим рынка на весь горизонт: ставки цикличны, а не независимы по годам.
    const regime = triangular(rng, 0.75, 1.0, 1.25);
    const ratesByYear = [];
    for (let y = 0; y < horizonYears; y++) {
      ratesByYear.push(blocks.map((b) => Math.max(0, triangular(rng, b.low, b.apr, b.high) * regime)));
    }
    const res = simulatePortfolio({
      capital,
      blocks,
      horizonYears,
      policy,
      threshold,
      ratesByYear,
      applyLosses: true,
      rng,
    });
    results.push(res.finalWealth);
  }
  results.sort((a, b) => a - b);
  const mean = results.reduce((a, b) => a + b, 0) / results.length;
  return {
    runs,
    seed,
    horizonYears,
    policy,
    p10: percentile(results, 0.1),
    p50: percentile(results, 0.5),
    p90: percentile(results, 0.9),
    mean,
  };
}

const POLICY_LIST = ['none', 'auto', 'monthly', 'quarterly', 'semiannual', 'annual', 'threshold'];

function parseArgs(argv) {
  const args = { capital: 150000, years: 10, runs: 1000, seed: 42, threshold: 50 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--capital') args.capital = Number(next());
    else if (a === '--years') args.years = Number(next());
    else if (a === '--runs') args.runs = Number(next());
    else if (a === '--seed') args.seed = Number(next());
    else if (a === '--threshold') args.threshold = Number(next());
    else if (a === '--out') args.out = next();
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function fmtMoney(v) {
  return '$' + Math.round(v).toLocaleString('en-US');
}
function fmtPct(v, digits = 2) {
  return (v * 100).toFixed(digits) + '%';
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(
      'Использование: node capital-compound-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42] [--threshold 50] [--out data/capital-compound-2026-12-23.json]'
    );
    return;
  }
  const { capital, years, runs, seed, threshold } = args;
  const blocks = DEFAULT_BLOCKS;
  const baseApr = weightedApr(blocks);
  console.log(`Капитал: ${fmtMoney(capital)}; горизонт: ${years} лет; базовая ставка портфеля: ${fmtPct(baseApr)}`);
  console.log('Блоки:', blocks.map((b) => `${b.name} ${fmtPct(b.share, 0)} @ ${fmtPct(b.apr, 1)}`).join(' | '));

  // 1) Сценарии × политики реинвеста.
  const scenarios = {};
  for (const [key, sc] of Object.entries(SCENARIOS)) {
    scenarios[key] = { scale: sc.scale, scenarios: {}, policies: {} };
    scenarios[key].label = sc.label;
    scenarios[key].policies = {};
    for (const policy of POLICY_LIST) {
      const res = simulatePortfolio({
        capital,
        blocks,
        horizonYears: years,
        policy,
        threshold,
        scenarioScale: sc.scale,
      });
      scenarios[key].policies[policy] = res;
    }
  }

  // 2) Горизонты 1/3/5/10 лет (базовый сценарий, авто-реинвест и без реинвеста).
  const horizons = {};
  for (const h of [1, 3, 5, 10]) {
    if (h > years && h !== 10) continue;
    horizons[h] = {
      auto: simulatePortfolio({ capital, blocks, horizonYears: h, policy: 'auto' }),
      none: simulatePortfolio({ capital, blocks, horizonYears: h, policy: 'none' }),
      monthly: simulatePortfolio({ capital, blocks, horizonYears: h, policy: 'monthly' }),
    };
  }

  // 3) Точка безубыточности реинвеста по блокам (сумма, при которой реинвест выгоден).
  const breakeven = blocks.map((b) => ({
    key: b.key,
    name: b.name,
    apr: b.apr,
    gas: b.gas,
    swapBps: b.swapBps,
    byHorizon: Object.fromEntries(
      [1, 3, 5, 10].map((t) => [t, breakevenAmount(b, t)])
    ),
  }));

  // 4) Чувствительность к газу и порогу реинвеста (базовый сценарий, 10 лет).
  const gasSensitivity = [];
  for (const gasScale of [0, 1, 2, 5, 10]) {
    gasSensitivity.push({
      gasScale,
      auto: simulatePortfolio({ capital, blocks, horizonYears: years, policy: 'auto', gasScale }),
      monthly: simulatePortfolio({ capital, blocks, horizonYears: years, policy: 'monthly', gasScale }),
    });
  }
  const thresholdSensitivity = [];
  for (const th of [10, 50, 200, 500, 1000, 5000, 10000]) {
    thresholdSensitivity.push({
      threshold: th,
      res: simulatePortfolio({ capital, blocks, horizonYears: years, policy: 'threshold', threshold: th }),
    });
  }

  // 5) Монте-Карло: распределение результата к 5 и 10 годам.
  const monteCarlo = {};
  for (const h of [5, 10]) {
    monteCarlo[h] = {
      auto: runMonteCarlo({ capital, blocks, horizonYears: h, runs, seed, policy: 'auto', threshold }),
      none: runMonteCarlo({ capital, blocks, horizonYears: h, runs, seed, policy: 'none', threshold }),
    };
  }

  const out = {
    generatedAt: new Date().toISOString(),
    assumptions: {
      rates: 'номинальные APR из снимка стратегий; реинвест даёт сложный процент',
      fees: 'gas $ за операцию + swapBps со суммы реинвеста/вывода; ликвидация — exitGas + exitSwapBps',
      note: 'модель допущений, не гарантия и не бэктест; ставки и доступность окон могут измениться',
    },
    capital,
    years,
    blocks,
    weightedApr: baseApr,
    scenarios,
    horizons,
    breakeven,
    gasSensitivity,
    thresholdSensitivity,
    monteCarlo,
  };

  const outPath = args.out
    ? path.resolve(process.cwd(), args.out)
    : path.join(__dirname, 'data', 'capital-compound-2026-12-23.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('\nJSON:', outPath);

  // Краткая сводка в консоль.
  console.log('\n=== База, 10 лет: политики реинвеста ===');
  for (const policy of POLICY_LIST) {
    const r = scenarios.base.policies[policy];
    console.log(
      `${policy.padEnd(10)} итог ${fmtMoney(r.finalWealth).padStart(12)}  CAGR ${fmtPct(r.cagr)}  комиссии ${fmtMoney(r.totalFees)}  реинвест-комиссии ${fmtMoney(r.protocolFees)}`
    );
  }
  console.log('\n=== Сценарии × auto/none, 10 лет ===');
  for (const [key, sc] of Object.entries(SCENARIOS)) {
    const a = scenarios[key].policies.auto;
    const n = scenarios[key].policies.none;
    console.log(
      `${key.padEnd(12)} auto ${fmtMoney(a.finalWealth)} (${fmtPct(a.cagr)})  none ${fmtMoney(n.finalWealth)}  фактор сложного ${(a.finalWealth / n.finalWealth).toFixed(3)}`
    );
  }
  console.log('\n=== Горизонты (база) ===');
  for (const [h, v] of Object.entries(horizons)) {
    console.log(
      `${h} лет: auto ${fmtMoney(v.auto.finalWealth)}  none ${fmtMoney(v.none.finalWealth)}  monthly ${fmtMoney(v.monthly.finalWealth)}`
    );
  }
  console.log('\n=== Монте-Карло (auto, 10 лет) ===');
  const mc = monteCarlo[10].auto;
  console.log(`P10 ${fmtMoney(mc.p10)}  P50 ${fmtMoney(mc.p50)}  P90 ${fmtMoney(mc.p90)}  среднее ${fmtMoney(mc.mean)}`);
  console.log('\n=== Точка безубыточности реинвеста, $ (газ+своп окупаются за T лет) ===');
  for (const b of breakeven) {
    console.log(
      `${b.key.padEnd(10)} T=1: ${fmtMoney(b.byHorizon[1])}  T=3: ${fmtMoney(b.byHorizon[3])}  T=5: ${fmtMoney(b.byHorizon[5])}  T=10: ${fmtMoney(b.byHorizon[10])}`
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
