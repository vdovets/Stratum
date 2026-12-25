#!/usr/bin/env node
// 30-дневный бумажный тест выбранной модели (по умолчанию middle25: протокол 25%, резерв 5%).
// Первый запуск — день 0 (снимок, стартовая аллокация по модели). Каждый следующий день —
// node capital-paper-test.mjs: тянет текущие ставки DefiLlama (apyMean30d, TVL-фильтр),
// начисляет доход, добавляет внешний доход $1k/мес, проверяет лимиты/квартальную ротацию,
// пишет день в data/capital-paper-2026-12-23.json. Через 30 дней — итог.
// Боевых действий нет: это бумага; реальные переводы — только после «да» владельца.
// Запуск: node capital-paper-test.mjs [--capital 150000] [--monthly 1000] [--date YYYY-MM-DD]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { POOL_SELECTORS } from './capital-history.mjs';
import { REAL_BLOCKS } from './capital-plan-sim.mjs';
import { DEFAULT_BLOCKS } from './capital-compound-sim.mjs';
import { RISK_LIMITS } from './capital-rebalance-sim.mjs';
import { computeGuardTargets, PROTOCOLS, computeIrr } from './capital-guard-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BLOCKS = DEFAULT_BLOCKS;
const BLOCK_KEYS = BLOCKS.map((b) => b.key);
const PROFILE = {
  key: 'middle25',
  label: 'Средний: протокол 25%, резерв 5%',
  rotateEveryDays: 90,
  perProtocolCap: true,
  protocolCap: 0.25,
  reserveShare: 0.05,
  reserveApr: 0.045,
  days: 30,
};

const fmtMoney = (v) => '$' + Math.round(v).toLocaleString('en-US');
const fmtPct = (v, d = 2) => (v == null ? '—' : (v * 100).toFixed(d) + '%');
const round2 = (v) => Math.round(v * 100) / 100;

// Ставки блоков из снимка пулов: apyMean30d (30д среднее), TVL-фильтр ≥ minTvl.
export function blockAprsFromPools(pools, { minTvl = 5e6 } = {}) {
  const defaults = Object.fromEntries(REAL_BLOCKS.map((b) => [b.key, b.apr]));
  const parts = Object.fromEntries(BLOCK_KEYS.map((k) => [k, []]));
  for (const sel of POOL_SELECTORS) {
    let cands = pools.filter((p) => !p.outlier && sel.match(p));
    if (sel.minTvl) cands = cands.filter((p) => (p.tvlUsd || 0) >= sel.minTvl);
    cands.sort((a, b) => (b.tvlUsd || 0) - (a.tvlUsd || 0));
    const picked = cands.slice(0, sel.takeTop || 1);
    const pass = picked.filter((p) => (p.tvlUsd || 0) >= minTvl);
    // Вклад дают только пулы, прошедшие TVL-фильтр; если их нет — остаётся дефолт блока.
    const use = pass;
    const w = sel.weight ?? 1 / Math.max(1, picked.length);
    for (const p of use) {
      const apy = p.apyMean30d ?? p.apy;
      if (apy == null || !Number.isFinite(Number(apy))) continue;
      parts[sel.block].push({ w, apr: Number(apy) / 100 });
    }
  }
  const out = {};
  for (const k of BLOCK_KEYS) {
    const arr = parts[k];
    const wsum = arr.reduce((s, x) => s + x.w, 0);
    out[k] = wsum > 0 ? arr.reduce((s, x) => s + x.w * x.apr, 0) / wsum : defaults[k];
  }
  return out;
}

export function modelTargets(aprs) {
  const t = computeGuardTargets({
    blocks: [...BLOCKS.map((b) => ({ key: b.key })), { key: 'reserve' }],
    scores: { ...aprs, reserve: PROFILE.reserveApr },
    limits: { ...RISK_LIMITS, reserve: { floor: PROFILE.reserveShare, cap: PROFILE.reserveShare } },
    perProtocolCap: PROFILE.perProtocolCap,
    protocolCap: PROFILE.protocolCap,
  });
  return t;
}

function effectiveCap(key) {
  const lim = RISK_LIMITS[key] || { floor: 0, cap: 1 };
  let cap = lim.cap;
  if (PROFILE.perProtocolCap && PROTOCOLS[key]) cap = Math.min(cap, Math.min(...PROTOCOLS[key].map(([, w]) => PROFILE.protocolCap / w)));
  return Math.max(lim.floor, Math.min(lim.cap, cap));
}

function loadState(file, { capital, monthly, today }) {
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    startedAt: today,
    profile: PROFILE,
    capital,
    monthly,
    day: 0,
    lastDate: null,
    balances: null,
    history: [],
    decisions: [],
  };
}

function main() {
  const args = { capital: 150000, monthly: 1000, date: new Date().toISOString().slice(0, 10) };
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--capital') args.capital = Number(process.argv[++i]);
    else if (a === '--monthly') args.monthly = Number(process.argv[++i]);
    else if (a === '--date') args.date = process.argv[++i];
    else if (a === '--out') args.out = process.argv[++i];
    else if (a === '--help' || a === '-h') { console.log('node capital-paper-test.mjs [--capital 150000] [--monthly 1000] [--date YYYY-MM-DD] [--out data/capital-paper-2026-12-23.json]'); return; }
  }
  const file = args.out ? path.resolve(process.cwd(), args.out) : path.join(__dirname, 'data', 'capital-paper-2026-12-23.json');
  const state = loadState(file, { capital: args.capital, monthly: args.monthly, today: args.date });

  return (async () => {
    const r = await fetch('https://yields.llama.fi/pools', { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (capital-paper)' }, signal: AbortSignal.timeout(45000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const pools = (await r.json()).data;
    const aprs = blockAprsFromPools(pools);
    const target = modelTargets(aprs);

    const today = args.date;
    if (state.lastDate && today <= state.lastDate) {
      console.log(`Уже записано ${state.lastDate} (день ${state.day}). Сегодня ничего не делаем.`);
      return;
    }
    let daysElapsed = 0;
    if (state.lastDate) daysElapsed = Math.max(0, Math.round((Date.parse(today) - Date.parse(state.lastDate)) / 86400000));
    else daysElapsed = 0;

    if (!state.balances) {
      // День 0: стартуем по целевой аллокации модели.
      state.balances = {};
      for (const k of [...BLOCK_KEYS, 'reserve']) state.balances[k] = Math.round(args.capital * target[k] * 100) / 100;
      state.capital = args.capital;
      state.monthly = args.monthly;
    } else if (daysElapsed > 0) {
      // Начисление дохода за прошедшие дни по ставкам текущего снимка.
      for (const k of [...BLOCK_KEYS, 'reserve']) {
        const apr = k === 'reserve' ? PROFILE.reserveApr : aprs[k];
        state.balances[k] *= Math.pow(1 + apr, daysElapsed / 365);
      }
      // Внешний доход $monthly раз в 30 дней — пропорционально текущим долям.
      const before = Math.floor(state.day / 30);
      const after = Math.floor((state.day + daysElapsed) / 30);
      const months = Math.max(0, after - before);
      if (months > 0) {
        const total = Object.values(state.balances).reduce((s, v) => s + v, 0);
        for (const k of Object.keys(state.balances)) state.balances[k] += args.monthly * months * (state.balances[k] / total);
        state.decisions.push({ day: state.day + daysElapsed, date: today, action: 'income', amount: args.monthly * months });
      }
    }
    const newDay = state.lastDate ? state.day + daysElapsed : 0;

    // Проверка лимитов/ротации (квартал или нарушение лимитов) — как в модели.
    const total = Object.values(state.balances).reduce((s, v) => s + v, 0);
    const shares = Object.fromEntries(Object.entries(state.balances).map(([k, v]) => [k, v / total]));
    let breach = false;
    for (const k of BLOCK_KEYS) {
      if (shares[k] > effectiveCap(k) + 1e-9 || shares[k] < (RISK_LIMITS[k]?.floor || 0) - 1e-9) breach = true;
    }
    const quarterRoll = newDay > 0 && newDay % PROFILE.rotateEveryDays === 0 && daysElapsed > 0;
    let dayFees = 0;
    let rebalanced = false;
    if (!state.history.length) {
      // день 0 — просто фиксация
    } else if (breach || quarterRoll) {
      const deltas = Object.fromEntries(Object.entries(target).map(([k, t]) => [k, t - shares[k]]));
      const params = Object.fromEntries(BLOCKS.map((b) => [b.key, b]));
      params.reserve = { gas: 0, swapBps: 0, exitGas: 0, exitSwapBps: 0 };
      let proceeds = 0;
      for (const k of Object.keys(deltas)) {
        if (deltas[k] < 0) {
          const amt = Math.min(-deltas[k] * total, state.balances[k]);
          const fee = params[k].exitGas + (params[k].exitSwapBps / 10000) * amt;
          state.balances[k] -= amt;
          proceeds += amt - fee;
          dayFees += fee;
        }
      }
      const buyTotal = Object.values(deltas).reduce((s, d) => s + (d > 0 ? d : 0), 0) * total;
      const scale = buyTotal > 0 ? Math.min(1, proceeds / buyTotal) : 0;
      for (const k of Object.keys(deltas)) {
        if (deltas[k] > 0) {
          const spend = deltas[k] * total * scale;
          const fee = params[k].gas + (params[k].swapBps / 10000) * spend;
          state.balances[k] += spend - fee;
          dayFees += fee;
        }
      }
      rebalanced = true;
      state.decisions.push({ day: newDay, date: today, action: 'rebalance', reason: breach ? 'breach' : 'quarter', fees: round2(dayFees) });
    }

    const nav = Object.values(state.balances).reduce((s, v) => s + v, 0);
    const entry = {
      date: today,
      day: newDay,
      aprs: Object.fromEntries(Object.entries(aprs).map(([k, v]) => [k, +round2(v * 100)])),
      nav: round2(nav),
      balances: Object.fromEntries(Object.entries(state.balances).map(([k, v]) => [k, round2(v)])),
      target,
      rebalanced,
      fees: round2(dayFees),
    };
    state.history.push(entry);
    state.day = newDay;
    state.lastDate = today;
    state.balances = Object.fromEntries(Object.entries(state.balances).map(([k, v]) => [k, round2(v)]));

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state, null, 2));

    const contributed = state.history.length ? entry.nav - args.capital : 0;
    console.log(`Бумажный тест (${PROFILE.key}): день ${newDay}/${PROFILE.days}, ${today}`);
    console.log(`NAV ${fmtMoney(nav)} | внесено ${fmtMoney(state.capital + (state.decisions.filter((d) => d.action === 'income').reduce((s, d) => s + d.amount, 0)))} | ребаланс: ${entry.rebalanced}`);
    console.log('Ставки блоков (apyMean30d, %):', Object.fromEntries(Object.entries(aprs).map(([k, v]) => [k, +round2(v * 100)])));
    console.log('Доли сейчас:', Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, fmtPct(v, 1)])));
    console.log('Цель модели:', Object.fromEntries(Object.entries(target).map(([k, v]) => [k, fmtPct(v, 1)])));
    if (newDay >= PROFILE.days) {
      const irr = computeIrr({ capital: state.capital, monthlyContribution: state.monthly, finalWealth: nav, horizonYears: newDay / 365, days: newDay });
      console.log(`\n=== Итог ${PROFILE.days} дней ===`);
      console.log(`NAV ${fmtMoney(nav)}, IRR ${fmtPct(irr)}, стартовый капитал ${fmtMoney(state.capital)}, вклады ${fmtMoney(state.monthly)}/мес`);
      console.log('Решения:', JSON.stringify(state.decisions));
      console.log('Дальше: решение о боевых действиях — только после «да» владельца.');
    } else {
      console.log(`Осталось дней: ${PROFILE.days - newDay}. Запускай раз в день: node capital-paper-test.mjs`);
    }
  })();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  Promise.resolve(main()).catch((e) => { console.error(e.message || e); process.exit(1); });
}
