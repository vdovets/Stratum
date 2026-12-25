#!/usr/bin/env node
// Проверка ставок блоков капитала на реальной истории DefiLlama Yields (APY/TVL).
// Источник: https://yields.llama.fi/pools (снимок) + https://yields.llama.fi/chart/<pool>
// (дневная история APY/TVL, доступно 1–2+ года). Плюс локальные funding-ряды Bybit.
// Что считаем на пул: медиану APY за 30 дней, среднее за 90/365 дней, TVL (сейчас,
// медиана 30д, минимум за год), долю аллокации $150k в TVL, лок-апы из poolMeta.
// Запуск: node capital-history.mjs [--capital 150000] [--min-tvl 5000000] [--out data/...json]
// Сеть нужна; при ошибке сети скрипт падает, а не подставляет догадки.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_BLOCKS } from './capital-compound-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const H = { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (capital-history)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(45000) });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i === 2) throw new Error(`FAIL ${url}: ${e.message}`);
      await sleep(1200 * (i + 1));
    }
  }
}

// Выбор представительных пулов для каждого блока (по живым данным, не по захардкоженным id).
// match(p) — предикат; sort — если пулов несколько, берём самый крупный по TVL.
export const POOL_SELECTORS = [
  { block: 'core', label: 'Ember USDC (Bitwise Premium+ RWA)', weight: 0.375, match: (p) => p.project === 'ember' && p.chain === 'Ethereum' && p.symbol === 'USDC' && /Bitwise/i.test(p.poolMeta || '') },
  { block: 'core', label: 'Fluid Lending USDC', weight: 0.25, match: (p) => p.project === 'fluid-lending' && p.chain === 'Ethereum' && p.symbol === 'USDC' },
  { block: 'core', label: 'Morpho Blue Steakhouse USDC', weight: 0.125, match: (p) => p.project === 'morpho-blue' && p.chain === 'Ethereum' && /STEAKUSDC/i.test(p.symbol || '') },
  { block: 'core', label: 'Aave v3 USDC', weight: 0.25, match: (p) => p.project === 'aave-v3' && p.chain === 'Ethereum' && p.symbol === 'USDC' },
  { block: 'permanent', label: 'Ember Pharos Alpha (RWA)', weight: 0.5, match: (p) => p.project === 'ember' && /Pharos Alpha/i.test(p.poolMeta || '') },
  { block: 'satellites', label: 'Hyperliquid HLP', weight: 0.5, match: (p) => p.project === 'hyperliquid-hlp' },
  { block: 'satellites', label: 'Gains Network USDC (Arbitrum)', weight: 0.5, match: (p) => p.project === 'gains-network' && p.chain === 'Arbitrum' && p.symbol === 'USDC' },
  { block: 'windows', label: 'Pendle PT фикс (For buying PT)', weight: 0.25, match: (p) => p.project === 'pendle-v2' && /For buying PT/i.test(p.poolMeta || ''), takeTop: 4, minTvl: 1e6 },
];

const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const r2 = (x, d = 2) => (x == null || Number.isNaN(x) ? null : +x.toFixed(d));

export function parseLockup(poolMeta, now = Date.now()) {
  const m = String(poolMeta || '');
  const lock = m.match(/(\d+)\s*-?\s*(day|week|month)s?\s*lock/i);
  if (lock) {
    const n = Number(lock[1]);
    const unit = lock[2].toLowerCase();
    const days = unit === 'day' ? n : unit === 'week' ? n * 7 : n * 30;
    return { type: 'lockup', days };
  }
  const mat = m.match(/(\d{1,2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{4})/i);
  if (mat) {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const date = Date.UTC(Number(mat[3]), months.indexOf(mat[2].toLowerCase()), Number(mat[1]));
    const days = Math.round((date - now) / 86400000);
    return { type: 'maturity', until: new Date(date).toISOString().slice(0, 10), days };
  }
  return { type: 'none', days: 0 };
}

export async function analyzePool(pool, { capital, blockShare, poolsInBlock, minTvl, now = Date.now() }) {
  const chart = await getJSON(`https://yields.llama.fi/chart/${pool.pool}`);
  const pts = (chart.data || []).filter((d) => d && d.apy != null);
  if (!pts.length) return null;
  const nowMs = now;
  const inDays = (days) => pts.filter((d) => nowMs - new Date(d.timestamp).getTime() <= days * 86400000);
  const last30 = inDays(30);
  const last90 = inDays(90);
  const last365 = inDays(365);
  const apy = (arr) => arr.map((d) => Number(d.apy)).filter((v) => Number.isFinite(v));
  const tvl = (arr) => arr.map((d) => Number(d.tvlUsd || 0)).filter((v) => Number.isFinite(v));
  const a30 = apy(last30), a90 = apy(last90), a365 = apy(last365);
  const t30 = tvl(last30), t365 = tvl(last365);
  const tvlNow = Number(pts[pts.length - 1].tvlUsd || 0);
  const alloc = capital * blockShare;
  const perPool = alloc / Math.max(1, poolsInBlock);
  const exitSharePct = tvlNow > 0 ? (perPool / tvlNow) * 100 : null;
  return {
    pool: pool.pool,
    project: pool.project,
    chain: pool.chain,
    symbol: pool.symbol,
    meta: pool.poolMeta || null,
    historyPoints: pts.length,
    firstTs: pts[0].timestamp,
    lastTs: pts[pts.length - 1].timestamp,
    apyNow: r2(Number(pts[pts.length - 1].apy)),
    apyMean30dSnapshot: r2(Number(pool.apyMean30d ?? 0)),
    med30: r2(median(a30.length ? a30 : [Number(pts[pts.length - 1].apy)])),
    mean30: r2(mean(a30.length ? a30 : [Number(pts[pts.length - 1].apy)])),
    mean90: r2(mean(a90.length ? a90 : a30)),
    mean365: r2(mean(a365.length ? a365 : a90)),
    min365: r2(a365.length ? Math.min(...a365) : null),
    max365: r2(a365.length ? Math.max(...a365) : null),
    tvlNowM: r2(tvlNow / 1e6, 1),
    tvlMed30M: r2((t30.length ? median(t30) : tvlNow) / 1e6, 1),
    tvlMin365M: r2((t365.length ? Math.min(...t365) : tvlNow) / 1e6, 1),
    tvlPass: tvlNow >= minTvl,
    tvlCaution: tvlNow >= minTvl && tvlNow < 2 * minTvl,
    allocationUsd: Math.round(perPool),
    exitSharePct: r2(exitSharePct),
    lockup: parseLockup(pool.poolMeta, now),
    outlier: !!pool.outlier,
  };
}

// Реализованный фандинг-кэрри из локальных рядов Bybit (8ч ставки): [ts, rate].
export function analyzeFunding(rows, now = Date.now()) {
  const rate = rows.map((r) => Number(r[1])).filter(Number.isFinite);
  const ann = rate.map((r) => r * 3 * 365);
  const since = (days) => {
    const cut = now - days * 86400000;
    const idx = rows.findIndex((r) => Number(r[0]) >= cut);
    return ann.slice(idx < 0 ? Math.max(0, ann.length - days * 3) : idx);
  };
  const a30 = since(30), a90 = since(90), a365 = since(365);
  return {
    bars: rows.length,
    from: new Date(rows[0][0]).toISOString().slice(0, 10),
    to: new Date(rows[rows.length - 1][0]).toISOString().slice(0, 10),
    meanAllPct: r2(mean(ann) * 100),
    medianAllPct: r2(median(ann) * 100),
    mean30dPct: r2(mean(a30) * 100),
    mean90dPct: r2(mean(a90) * 100),
    mean365dPct: r2(mean(a365) * 100),
    median365dPct: r2(median(a365) * 100),
    positiveSharePct: r2((rate.filter((r) => r > 0).length / rate.length) * 100, 1),
    minAprPct: r2(Math.min(...ann) * 100),
    maxAprPct: r2(Math.max(...ann) * 100),
  };
}

function pickPools(allPools, selector) {
  let cands = allPools.filter(selector.match).filter((p) => !p.outlier);
  if (selector.minTvl) cands = cands.filter((p) => (p.tvlUsd || 0) >= selector.minTvl);
  cands.sort((a, b) => (b.tvlUsd || 0) - (a.tvlUsd || 0));
  return cands.slice(0, selector.takeTop || 1);
}

async function main() {
  const args = { capital: 150000, minTvl: 5e6, out: path.join(__dirname, 'data', 'capital-history-2026-12-23.json') };
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--capital') args.capital = Number(process.argv[++i]);
    else if (a === '--min-tvl') args.minTvl = Number(process.argv[++i]);
    else if (a === '--out') args.out = path.resolve(process.cwd(), process.argv[++i]);
    else if (a === '--help' || a === '-h') { console.log('node capital-history.mjs [--capital 150000] [--min-tvl 5000000] [--out path]'); return; }
  }
  const now = Date.now();
  const pools = await getJSON('https://yields.llama.fi/pools');
  if (!pools?.data?.length) throw new Error('yields.llama.fi/pools: пустой ответ');
  const blockByKey = Object.fromEntries(DEFAULT_BLOCKS.map((b) => [b.key, b]));

  const results = [];
  for (const sel of POOL_SELECTORS) {
    const picked = pickPools(pools.data, sel);
    const block = blockByKey[sel.block];
    for (const p of picked) {
      const r = await analyzePool(p, {
        capital: args.capital,
        blockShare: block.share,
        poolsInBlock: picked.length,
        minTvl: args.minTvl,
        now,
      });
      if (r) results.push({ block: sel.block, label: picked.length > 1 ? `${sel.label}: ${p.poolMeta || p.symbol}` : sel.label, weight: sel.weight, ...r });
    }
  }

  // Фандинг-кэрри из локальных рядов (Bybit 8ч).
  const funding = {};
  for (const [key, file] of [['BTC', 'funding-btc-3y.json'], ['ETH', 'funding-eth-3y.json']]) {
    const p = path.join(__dirname, 'data', file);
    if (fs.existsSync(p)) {
      const j = JSON.parse(fs.readFileSync(p, 'utf8'));
      funding[key] = analyzeFunding(j.rows || [], now);
    }
  }

  // Сверка допущений модели с реальностью (вес по PROTOCOLS внутри блока).
  const comparisons = [];
  for (const b of DEFAULT_BLOCKS) {
    const rows = results.filter((r) => r.block === b.key);
    if (!rows.length) {
      if (b.key === 'carry' && Object.keys(funding).length) {
        const mean365 = mean(Object.values(funding).map((x) => x.mean365dPct));
        const mean30 = mean(Object.values(funding).map((x) => x.mean30dPct));
        comparisons.push({
          block: b.key, name: b.name,
          modelAprPct: r2(b.apr * 100), modelRangePct: [r2(b.low * 100), r2(b.high * 100)],
          realMed30Pct: null, realMean365Pct: r2(mean365), fundingMean30dPct: r2(mean30),
          pools: 0, note: 'DefiLlama пула нет; реальный фандинг Bybit 365д',
          delta365Pp: r2(mean365 - b.apr * 100),
        });
        continue;
      }
      comparisons.push({ block: b.key, name: b.name, modelAprPct: r2(b.apr * 100), modelRangePct: [r2(b.low * 100), r2(b.high * 100)], pools: 0, note: 'нет представительного пула в DefiLlama' });
      continue;
    }
    const w = (r) => (r.weight != null ? r.weight : 1 / rows.length);
    const wSum = rows.reduce((s, r) => s + w(r), 0);
    const pass = rows.filter((r) => r.tvlPass);
    const wPass = pass.reduce((s, r) => s + w(r), 0);
    const wmean = (list, ws, field) => (ws > 0 ? list.reduce((s, r) => s + w(r) * r[field], 0) / ws : null);
    const realMed30 = wmean(rows, wSum, 'med30');
    const realMed30Pass = wmean(pass, wPass, 'med30');
    const realMean365 = wmean(rows, wSum, 'mean365');
    comparisons.push({
      block: b.key, name: b.name,
      modelAprPct: r2(b.apr * 100), modelRangePct: [r2(b.low * 100), r2(b.high * 100)],
      realMed30Pct: r2(realMed30), realMed30TvlPassPct: r2(realMed30Pass),
      realMean365Pct: r2(realMean365), pools: rows.length, tvlPassPools: pass.length,
      coverageTvlPassPct: r2((wPass / wSum) * 100, 1), deltaMed30Pp: r2(realMed30 - b.apr * 100),
    });
  }
  const realByKey = Object.fromEntries(comparisons.map((c) => [c.block, c]));
  const fundingAvg365 = funding.BTC && funding.ETH ? (funding.BTC.mean365dPct + funding.ETH.mean365dPct) / 2 : null;
  const coreReal = realByKey.core?.realMed30TvlPassPct ?? realByKey.core?.realMed30Pct ?? 8;
  let modelBase = 0, realBase = 0, realStrict = 0;
  for (const b of DEFAULT_BLOCKS) {
    const modelPct = b.apr * 100;
    const c = realByKey[b.key];
    let r = c ? (c.realMed30TvlPassPct ?? c.realMed30Pct) : null;
    if (b.key === 'carry') r = fundingAvg365;
    modelBase += b.share * modelPct;
    realBase += b.share * (r ?? modelPct);
    let strictR = r ?? modelPct;
    if (b.key === 'permanent' && c && c.realMed30TvlPassPct == null) strictR = coreReal;
    realStrict += b.share * strictR;
  }
  const summary = {
    modelBasePct: r2(modelBase),
    realBasePct: r2(realBase),
    realBaseStrictTvlPct: r2(realStrict),
    fundingAvg365Pct: r2(fundingAvg365),
    note: 'realBase — реальные 30д медианы где есть (TVL-прошедшие), carry 365д, порталы — допущение модели; strict — пулы ниже TVL-фильтра заменены ядром (permanent) и убраны из сателлитов',
  };

  const out = {
    summary,
    generatedAt: new Date().toISOString(),
    source: 'DefiLlama Yields API (pools + chart) + локальные funding-ряды Bybit',
    capital: args.capital,
    minTvl: args.minTvl,
    thresholds: { tvlPass: '>= minTvl', exitWarnPct: 5, exitHardPct: 30 },
    pools: results,
    funding,
    comparisons,
    notes: [
      'TVL проверяется сейчас и за 365д (минимум).',
      'Позиция > 5% TVL пула — предупреждение, > 30% — не выйдешь без проскальзывания.',
      'Pendle PT: лок-ап = срок до погашения (Maturity); досрочный выход — продажа PT на рынке.',
      'TRON Energy и портальные окна в DefiLlama Yields не представлены — истории нет.',
      'Модель допущений, не бэктест; данные — снимок на дату запуска.',
    ],
  };

  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(out, null, 2));
  console.log('JSON:', args.out);

  console.log('\n=== Пулы: 30д медиана APY, TVL, доля аллокации ===');
  console.table(results.map((r) => ({
    block: r.block, pool: (r.label || r.symbol).slice(0, 44), apy: r.apyNow, med30: r.med30,
    mean365: r.mean365, tvlM: r.tvlNowM, tvlMinM: r.tvlMin365M, exitPct: r.exitSharePct,
    lock: r.lockup.type + (r.lockup.days ? ' ' + r.lockup.days + 'd' : ''), tvlPass: r.tvlPass,
  })));
  if (Object.keys(funding).length) {
    console.log('\n=== Фандинг-кэрри (Bybit, годовые %) ===');
    console.table(funding);
  }
  console.log('\n=== Сверка с допущениями модели ===');
  console.table(comparisons);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
