#!/usr/bin/env node
// Страж-полигон: ребаланс с риск-фильтрами поверх capital-rebalance-sim.mjs.
// Что добавлено и моделируется:
//  1) шумная ежедневная APY-траектория (OU + редкие «промо-пики»);
//  2) фильтр устойчивости: скор = 30-дневная медиана APY (пик не гоняем);
//  3) лимит на протокол (20%) через доли протоколов внутри блоков;
//  4) риск-поправка score − λ·(high−low)/2;
//  5) резерв 8% (стейблы @4,5%) — не участвует в ротации;
//  6) стоп-гард: уход в минус по ставке (7 дней) или потеря блока → выход на 180/365 дней;
//
// Запуск: node capital-guard-sim.mjs [--capital 150000] [--years 10] [--runs 500] [--seed 42]
// Модель допущений, не бэктест.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_BLOCKS, makeRng, triangular, percentile } from './capital-compound-sim.mjs';
import { RISK_LIMITS } from './capital-rebalance-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Параметры шумной ставки: CV стационарного OU, вероятность «промо-пика» в день.
export const RATE_CFG = {
  core: { volCV: 0.15, spikeProb: 1 / 365 },
  permanent: { volCV: 0.15, spikeProb: 1 / 240 },
  windows: { volCV: 0.45, spikeProb: 1 / 120 },
  satellites: { volCV: 0.55, spikeProb: 1 / 90 },
  carry: { volCV: 0.7, spikeProb: 1 / 60 },
  portals: { volCV: 0.9, spikeProb: 1 / 60 },
};

// Доли протоколов внутри блоков (для лимита на протокол ≤20%).
export const PROTOCOLS = {
  core: [['Ember', 0.375], ['Fluid', 0.25], ['Morpho', 0.125], ['Aave', 0.25]],
  permanent: [['Pharos r25', 0.5], ['TRON Energy', 0.5]],
  windows: [['Pendle PT', 1]],
  satellites: [['HLP', 0.5], ['Gains', 0.5]],
  carry: [['Funding bot', 1]],
  portals: [['Новые протоколы', 1]],
};

export const GUARD_VARIANTS = [
  { key: 'static', label: '0. Статично (авто-реинвест)', cfg: { rotateEveryDays: 0 } },
  { key: 'naive', label: '1. Наивная ротация (текущая APY), квартал', cfg: { rotateEveryDays: 90 } },
  { key: 'filtered', label: '2. + фильтр устойчивости (30д медиана)', cfg: { rotateEveryDays: 90, stability: true } },
  {
    key: 'protocol',
    label: '3. + лимит на протокол 20%',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true },
  },
  {
    key: 'risk',
    label: '4. + риск-поправка λ=1',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true, riskLambda: 1 },
  },
  {
    key: 'reserve',
    label: '5. + резерв 8% @4,5%',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true, riskLambda: 1, reserveShare: 0.08, reserveApr: 0.045 },
  },
  {
    key: 'guard',
    label: '6. + стоп-гард (потери/минус ставки)',
    cfg: {
      rotateEveryDays: 90,
      stability: true,
      perProtocolCap: true,
      riskLambda: 1,
      reserveShare: 0.08,
      reserveApr: 0.045,
      stopLoss: true,
    },
  },
];

function gauss(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Ежедневные APY-траектории: OU с полужизнью 30 дней + редкие промо-пики 3–12 дней.
export function generatePaths({ blocks, days, rng, regime = 1 }) {
  const paths = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const rc = RATE_CFG[b.key] || { volCV: 0.25, spikeProb: 0 };
    const mu = b.apr * regime;
    const kappa = 1 - Math.pow(0.5, 1 / 30);
    const sigma = rc.volCV * Math.max(mu, 0.01) * Math.sqrt(2 * kappa);
    const arr = new Float64Array(days + 1);
    let x = mu;
    let spikeUntil = 0;
    let spikeMult = 1;
    for (let d = 1; d <= days; d++) {
      if (d > spikeUntil && rc.spikeProb > 0 && rng() < rc.spikeProb) {
        spikeUntil = d + Math.floor(3 + rng() * 10);
        spikeMult = 1.5 + rng() * 1.5;
      }
      x = x + kappa * (mu - x) + sigma * gauss(rng);
      arr[d] = d <= spikeUntil ? x * spikeMult : x;
    }
    paths.push(arr);
  }
  return paths;
}

// Расписание потерь (депег/взлом): в начале каждого следующего года с вероятностью lossProb.
export function generateLossSchedule({ blocks, horizonYears, rng }) {
  const events = [];
  for (let y = 1; y < horizonYears; y++) {
    const day = y * 365 + 1;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (rng() < (b.lossProb || 0)) events.push({ day, block: i, severity: b.lossSeverity || 0 });
    }
  }
  return events;
}

function median(vals) {
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// Целевые доли с эффективными потолками (протокол-лимит, кулдаун).
export function computeGuardTargets({ blocks, scores, limits, perProtocolCap = false, protocolCap = 0.2 }) {
  const target = {};
  let used = 0;
  let sumCaps = 0;
  const effCaps = {};
  for (const b of blocks) {
    const lim = limits[b.key] || { floor: 0, cap: 1 };
    if (lim.floor > lim.cap + 1e-12) throw new Error(`floor > cap у ${b.key}`);
    let cap = lim.cap;
    if (perProtocolCap && PROTOCOLS[b.key]) {
      const maxShare = Math.min(...PROTOCOLS[b.key].map(([, w]) => protocolCap / w));
      cap = Math.min(cap, maxShare);
    }
    effCaps[b.key] = Math.max(lim.floor, cap);
    target[b.key] = lim.floor;
    used += lim.floor;
    sumCaps += effCaps[b.key];
  }
  if (used > 1 + 1e-9) throw new Error('Сумма полов больше 1');
  if (sumCaps < 1 - 1e-9) throw new Error('Сумма потолков меньше 1 — некуда разместить капитал');
  let remaining = 1 - used;
  const order = [...blocks].sort((a, b) => (scores[b.key] ?? 0) - (scores[a.key] ?? 0));
  for (const b of order) {
    const room = Math.max(0, effCaps[b.key] - target[b.key]);
    const add = Math.min(room, remaining);
    target[b.key] += add;
    remaining -= add;
  }
  if (remaining > 1e-9) throw new Error('Не удалось разместить остаток ' + remaining);
  return target;
}

// Денежно-взвешенная доходность (IRR) с учётом ежемесячных взносов.
// Поток: t=0 −capital; месяцы 1..floor(days/30) −monthlyContribution; конец +finalWealth.
// Возвращает годовую IRR ((1+r_мес)^12−1).
export function computeIrr({ capital, monthlyContribution = 0, finalWealth, horizonYears, days }) {
  const months = Math.round(horizonYears * 12);
  const contribMonths = monthlyContribution > 0 ? Math.floor(days / 30) : 0;
  const totalMonths = Math.max(months, contribMonths);
  const f = (r) => {
    let v = -capital;
    for (let m = 1; m <= totalMonths; m++) {
      let cf = 0;
      if (m <= contribMonths) cf -= monthlyContribution;
      if (m === totalMonths) cf += finalWealth;
      v += cf / Math.pow(1 + r, m);
    }
    return v;
  };
  let lo = -0.9, hi = 1.0;
  let flo = f(lo), fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 1e-9) { lo = mid; hi = mid; break; }
    if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  const mr = (lo + hi) / 2;
  return Math.pow(1 + mr, 12) - 1;
}

/**
 * Симуляция с полным набором «стражей».
 * paths: массив Float64Array [блок][день] с годовой ставкой; null — константа apr*scenarioScale.
 * lossEvents: [{ day, block, severity }].
 */
export function simulateGuarded({
  capital,
  blocks,
  horizonYears,
  paths = null,
  lossEvents = [],
  rotateEveryDays = 0,
  stability = false,
  perProtocolCap = false,
  protocolCap = 0.2,
  riskLambda = 0,
  reserveShare = 0,
  reserveApr = 0.045,
  stopLoss = false,
  stopLossApr = 0,
  stopLossDays = 7,
  stopCooldown = 180,
  lossCooldown = 365,
  limits = RISK_LIMITS,
  edgeMultiplier = 1,
  minMoveShare = 0.005,
  scenarioScale = 1,
  monthlyContribution = 0,
}) {
  const days = Math.round(horizonYears * 365);
  const baseShare = 1 - reserveShare;

  const state = blocks.map((b) => ({
    ...b,
    share: b.share * baseShare,
    cap: capital * b.share * baseShare,
    accrued: 0,
    gas: b.gas * 1,
    exitGas: b.exitGas,
    guardedUntil: 0,
    belowCount: 0,
  }));
  if (reserveShare > 0) {
    state.push({
      key: 'reserve',
      name: 'Резерв (стейблы)',
      share: reserveShare,
      apr: reserveApr,
      low: reserveApr,
      high: reserveApr,
      payoutDays: 30,
      gas: 0,
      swapBps: 0,
      exitGas: 0,
      exitSwapBps: 0,
      lossProb: 0,
      lossSeverity: 0,
      cap: capital * reserveShare,
      accrued: 0,
      guardedUntil: 0,
      belowCount: 0,
    });
  }
  const dayLimits = { ...limits };
  if (reserveShare > 0) dayLimits.reserve = { floor: reserveShare, cap: reserveShare };

  const lossByDay = new Map();
  for (const e of lossEvents) {
    if (e.day > days) continue;
    if (!lossByDay.has(e.day)) lossByDay.set(e.day, []);
    lossByDay.get(e.day).push(e);
  }

  const rateFor = (i, day) => {
    const b = state[i];
    if (b.key === 'reserve') return b.apr;
    if (paths) return paths[i][day];
    return b.apr * scenarioScale;
  };

  const statsAt = (i, day) => {
    const from = Math.max(1, day - 29);
    const vals = [];
    for (let d = from; d <= day; d++) vals.push(rateFor(i, d));
    const med = median(vals);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const vol = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    return { med, vol, last: rateFor(i, day) };
  };

  let cash = 0;
  let fees = 0;
  let grossYield = 0;
  let turnover = 0;
  let rebalances = 0;
  let contributed = 0;
  const series = [];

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

    const effLimits = {};
    const scores = {};
    for (let i = 0; i < state.length; i++) {
      const b = state[i];
      const lim = dayLimits[b.key] || { floor: 0, cap: 1 };
      const cooling = stopLoss && b.guardedUntil > day;
      effLimits[b.key] = cooling ? { floor: lim.floor, cap: lim.floor } : lim;
      const st = statsAt(i, day);
      let sc = stability ? st.med : st.last;
      if (perProtocolCap && PROTOCOLS[b.key]) {
        // лимит протоколов учитывается ниже через effCaps
      }
      if (riskLambda > 0 && b.key !== 'reserve') {
        sc -= riskLambda * ((b.high - b.low) / 2);
      }
      if (cooling) sc = -1e9;
      scores[b.key] = sc;
    }

    // Пересчёт полов/потолков с кулдауном.
    let sumFloors = 0;
    let sumCaps = 0;
    for (const b of state) {
      const l = effLimits[b.key];
      sumFloors += l.floor;
      let cap = l.cap;
      if (perProtocolCap && PROTOCOLS[b.key]) {
        cap = Math.min(cap, Math.min(...PROTOCOLS[b.key].map(([, w]) => protocolCap / w)));
      }
      sumCaps += Math.max(l.floor, cap);
    }
    if (sumFloors > 1 + 1e-9 || sumCaps < 1 - 1e-9) return; // конфигурация не даёт разместить

    const targetMap = computeGuardTargets({
      blocks: state.map((b) => ({ key: b.key })),
      scores,
      limits: effLimits,
      perProtocolCap,
      protocolCap,
    });
    const target = state.map((b) => targetMap[b.key]);
    const deltas = target.map((t, i) => t - current[i]);

    const moved = deltas.reduce((s, d) => s + (d > 0 ? d : 0), 0) * total;
    if (moved < minMoveShare * total) return;

    const breach = state.some((b, i) => {
      const l = effLimits[b.key];
      return current[i] > l.cap + 1e-9 || current[i] < l.floor - 1e-9;
    });

    const currentScore = current.reduce((s, c, i) => s + c * scores[state[i].key], 0);
    const targetScore = target.reduce((s, t, i) => s + t * scores[state[i].key], 0);
    const periodYears = rotateEveryDays / 365;
    const expectedGain = Math.max(0, targetScore - currentScore) * total * periodYears;
    let estCost = 0;
    for (let i = 0; i < state.length; i++) {
      const amt = deltas[i] * total;
      if (Math.abs(amt) < 1e-9) continue;
      if (amt < 0) estCost += state[i].exitGas + (state[i].exitSwapBps / 10000) * -amt;
      else estCost += state[i].gas + (state[i].swapBps / 10000) * amt;
    }
    if (!breach && expectedGain <= estCost * edgeMultiplier) return;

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
    const los = lossByDay.get(day);
    if (los) {
      for (const e of los) {
        if (e.block >= state.length) continue;
        const b = state[e.block];
        b.cap *= 1 - e.severity;
        if (stopLoss) b.guardedUntil = day + lossCooldown;
      }
    }

    // Внешний доход ($/мес) добавляем в портфель пропорционально текущим долям,
    // без комиссии за депозит; начисление стартует в тот же день.
    if (monthlyContribution > 0 && day % 30 === 0) {
      const totalCapNow = state.reduce((s, b) => s + b.cap, 0);
      if (totalCapNow > 0) {
        for (const b of state) b.cap += monthlyContribution * (b.cap / totalCapNow);
      } else {
        const shareSum = state.reduce((s, b) => s + b.share, 0);
        for (const b of state) b.cap += monthlyContribution * (b.share / shareSum);
      }
      contributed += monthlyContribution;
    }

    for (let i = 0; i < state.length; i++) {
      const b = state[i];
      const r = rateFor(i, day);
      if (stopLoss && b.key !== 'reserve') {
        if (r < stopLossApr) b.belowCount++;
        else b.belowCount = 0;
        if (b.belowCount >= stopLossDays) {
          b.guardedUntil = day + stopCooldown;
          b.belowCount = 0;
        }
      }
      b.accrued += b.cap * (r / 365);
      if (day % b.payoutDays === 0) {
        let amount = b.accrued;
        b.accrued = 0;
        if (amount <= 0) continue;
        grossYield += amount;
        const used = tryReinvest(i, amount, day);
        if (used === 0) cash += amount;
      }
    }

    if (rotateEveryDays > 0 && day % rotateEveryDays === 0 && day < days) doRebalance(day);

    if (day % 365 === 0 || day === days) {
      let gross = cash;
      for (const b of state) gross += b.cap + b.accrued;
      series.push({ year: +(day / 365).toFixed(2), gross, fees, turnover });
    }
  }

  let grossAssets = cash;
  let liquidationFees = 0;
  let totalCap = 0;
  for (const b of state) {
    const value = b.cap + b.accrued;
    grossAssets += value;
    totalCap += b.cap;
    liquidationFees += b.exitGas + (b.exitSwapBps / 10000) * value;
  }
  const finalWealth = grossAssets - liquidationFees;
  const totalFees = fees + liquidationFees;
  const finalShares = {};
  for (const b of state) finalShares[b.key] = totalCap > 0 ? b.cap / totalCap : 0;

  const irr = computeIrr({ capital, monthlyContribution, finalWealth, horizonYears, days });
  const cagr = Math.pow(finalWealth / capital, 1 / horizonYears) - 1;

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
    finalShares,
    irr,
    totalContributed: contributed,
    cagr,
    series,
  };
}

// Монте-Карло: одни и те же траектории и потери для всех вариантов.
export function runGuardMC({ capital, blocks, horizonYears, runs, seed, variantCfgs }) {
  const days = Math.round(horizonYears * 365);
  const acc = Object.fromEntries(
    variantCfgs.map((v) => [v.key, { wealth: [], turnover: [], fees: [], rebalances: [], irr: [] }])
  );
  for (let run = 0; run < runs; run++) {
    const rng = makeRng(seed + run);
    const regime = triangular(rng, 0.75, 1.0, 1.25);
    const paths = generatePaths({ blocks, days, rng, regime });
    const lossEvents = generateLossSchedule({ blocks, horizonYears, rng });
    for (const v of variantCfgs) {
      const res = simulateGuarded({ capital, blocks, horizonYears, paths, lossEvents, ...v.cfg });
      const a = acc[v.key];
      a.wealth.push(res.finalWealth);
      a.turnover.push(res.turnover);
      a.fees.push(res.totalFees);
      a.rebalances.push(res.rebalances);
      a.irr.push(res.irr);
    }
  }
  const meanOf = (arr) => arr.reduce((x, y) => x + y, 0) / arr.length;
  const out = {};
  for (const v of variantCfgs) {
    const a = acc[v.key];
    const arr = [...a.wealth].sort((x, y) => x - y);
    out[v.key] = {
      runs,
      seed,
      horizonYears,
      p10: percentile(arr, 0.1),
      p50: percentile(arr, 0.5),
      p90: percentile(arr, 0.9),
      mean: meanOf(a.wealth),
      meanTurnover: meanOf(a.turnover),
      meanFees: meanOf(a.fees),
      meanRebalances: meanOf(a.rebalances),
      meanIrr: (() => { const v = a.irr.filter((x) => x != null); return v.length ? meanOf(v) : null; })(),
    };
  }
  return out;
}

function parseArgs(argv) {
  const args = { capital: 150000, years: 10, runs: 500, seed: 42 };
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
    console.log('Использование: node capital-guard-sim.mjs [--capital 150000] [--years 10] [--runs 500] [--seed 42] [--out data/capital-guard-2026-12-23.json]');
    return;
  }
  const { capital, years, runs, seed } = args;
  const blocks = DEFAULT_BLOCKS;

  // Детерминированные сценарии (ставки постоянны — тест резерва/лимитов).
  const scenarios = {};
  for (const [key, scale] of Object.entries({ pessimistic: 0.8, base: 1.0, optimistic: 1.25 })) {
    scenarios[key] = {};
    for (const v of GUARD_VARIANTS) {
      scenarios[key][v.key] = simulateGuarded({
        capital,
        blocks,
        horizonYears: years,
        scenarioScale: scale,
        ...v.cfg,
      });
    }
  }

  // Монте-Карло: 5 и 10 лет, одинаковые траектории для всех вариантов.
  const monteCarlo = {};
  for (const h of [5, 10]) {
    monteCarlo[h] = runGuardMC({ capital, blocks, horizonYears: h, runs, seed, variantCfgs: GUARD_VARIANTS });
  }

  // Сценарий-ловушка: разовый промо-пик и обвал ставки.
  const trap = {};
  const tp = trapPaths({ blocks, years: 2 });
  for (const v of GUARD_VARIANTS) {
    trap[v.key] = simulateGuarded({ capital, blocks, horizonYears: 2, paths: tp, ...v.cfg });
  }

  const out = {
    generatedAt: new Date().toISOString(),
    capital,
    years,
    runs,
    seed,
    rateCfg: RATE_CFG,
    protocols: PROTOCOLS,
    variants: GUARD_VARIANTS,
    assumptions: {
      note: 'модель допущений, не бэктест; APY — шумный OU-процесс с промо-пиками; потери — оценки',
      reserve: 'резерв 8% в стейблах @4,5%, не участвует в ротации',
    },
    scenarios,
    monteCarlo,
    promoTrap: trap,
  };

  const outPath = args.out
    ? path.resolve(process.cwd(), args.out)
    : path.join(__dirname, 'data', 'capital-guard-2026-12-23.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('JSON:', outPath);

  console.log('\n=== База (постоянные ставки), 10 лет ===');
  for (const v of GUARD_VARIANTS) {
    const r = scenarios.base[v.key];
    console.log(
      `${v.key.padEnd(9)} итог ${fmtMoney(r.finalWealth).padStart(12)}  CAGR ${fmtPct(r.cagr)}  комиссии ${fmtMoney(r.totalFees)}  оборот ${fmtMoney(r.turnover)}  ребалансов ${r.rebalances}`
    );
  }
  console.log('\n=== Монте-Карло, 10 лет ===');
  for (const v of GUARD_VARIANTS) {
    const m = monteCarlo[10][v.key];
    console.log(
      `${v.key.padEnd(9)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}`
    );
  }
  console.log('\n=== Монте-Карло, 5 лет ===');
  for (const v of GUARD_VARIANTS) {
    const m = monteCarlo[5][v.key];
    console.log(
      `${v.key.padEnd(9)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}`
    );
  }
  console.log('\n=== Сценарий-ловушка (промо ядра 30% дни 77–95 → обвал до 2%), 2 года ===');
  for (const [k, r] of Object.entries(trap)) {
    console.log(
      `${k.padEnd(9)} итог ${fmtMoney(r.finalWealth)}  CAGR ${fmtPct(r.cagr)}  оборот ${fmtMoney(r.turnover)}  ребалансов ${r.rebalances}`
    );
  }
}

// Сценарий-ловушка: у ядра разовый «промо» 30% (дни 77–95, 14 дней в окне медианы), затем обвал до 2%.
export function trapPaths({ blocks, years = 2 }) {
  const days = Math.round(years * 365);
  return blocks.map((b) => {
    const arr = new Float64Array(days + 1);
    for (let d = 1; d <= days; d++) {
      if (b.key === 'core') arr[d] = d >= 77 && d <= 95 ? 0.3 : d > 95 ? 0.02 : b.apr;
      else arr[d] = b.apr;
    }
    return arr;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
