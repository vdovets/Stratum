#!/usr/bin/env node
// earn-scan.mjs — кросс-чейн скан способов заработка (DefiLlama Yields + Bybit funding).
// Ищет не "где больше цифра", а кандидатов для проверки: доход только с комиссий/процентов
// (apyBase), доход с наград (apyReward), стабильные пары, Pendle PT, фандинг-кэрри.
// Фильтры и флаги: TVL>=minTVL, apyMean30d (устойчивость), outlier, ilRisk, доля наград.
// Запуск: node earn-scan.mjs [minTVL_M=5]
//
// Формула успеха (из base-lp-sim): для LP-позиции нужно
//   r_fee = p·s·V·f/C  >  r_IL + N·c/C
// т.е. комиссии на единицу капитала должны превышать дисперсионный убыток и издержки ребаланса.
// Этот скан только отбирает кандидатов; LP-кандидатов всё равно проверять симулятором на истории.

const minTVL = Number(process.argv[2] || 5) * 1e6;
const H = { accept: "application/json", "user-agent": "Mozilla/5.0 (earn-scan)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, opts = {}) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(45000), ...opts });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (i === 2) { console.error("FAIL", url, e.message); return null; }
      await sleep(1200 * (i + 1));
    }
  }
}

const STABLE = new Set(["USDC","USDT","USDe","sUSDe","DAI","sDAI","FRAX","PYUSD","USDS","GHO","FDUSD","USDD","crvUSD","RLUSD","USD0","USDX","USR","sUSDS","USDe","USDf","EURC","EUR","USDM","USDA"]);
const fmt = (x) => (x == null ? "-" : Number(x).toFixed(2));
const rows = [];

const dl = await getJSON("https://yields.llama.fi/pools");
if (dl?.data) {
  const base = dl.data.filter((p) => (p.tvlUsd || 0) >= minTVL);

  // A. Лучшие "чистые" ставки только с комиссий/процентов (apyBase), без наград
  const clean = base
    .filter((p) => (p.apyBase || 0) >= 4 && (p.apyReward || 0) < 0.01 && p.outlier !== true)
    .sort((a, b) => b.apyBase - a.apyBase)
    .slice(0, 20)
    .map((p) => ({ chain: p.chain, project: p.project, sym: p.symbol, base: +fmt(p.apyBase), apyMean30d: +fmt(p.apyMean30d), tvlM: +(p.tvlUsd / 1e6).toFixed(1), il: p.ilRisk, meta: p.poolMeta }));
  console.log(`\n== A. Только базовый доход (комиссии/процент), apyBase>=4%, TVL>=$${minTVL / 1e6}M, без наград (топ-20) ==`);
  console.table(clean);

  // B. Стабильные пары/стейбл-пулы с TVL и вменяемым APY
  const stables = base
    .filter((p) => STABLE.has(p.symbol) && (p.apy || 0) >= 3 && (p.apy || 0) <= 30)
    .sort((a, b) => b.apy - a.apy)
    .slice(0, 20)
    .map((p) => ({ chain: p.chain, project: p.project, sym: p.symbol, apy: +fmt(p.apy), base: +fmt(p.apyBase), reward: +fmt(p.apyReward), apyMean30d: +fmt(p.apyMean30d), tvlM: +(p.tvlUsd / 1e6).toFixed(1), outlier: p.outlier }));
  console.log(`\n== B. Стабильные активы (USDC/USDT/sUSDe/...), 3%<=APY<=30%, TVL>=$${minTVL / 1e6}M (топ-20) ==`);
  console.table(stables);

  // C. LP-пары (symbol с '-'): базовый доход выше, чем награды, TVL>=minTVL, ilRisk=yes
  const lpClean = base
    .filter((p) => /-/.test(p.symbol || "") && (p.apyBase || 0) >= 8 && (p.apyReward || 0) < (p.apyBase || 0) && p.outlier !== true)
    .sort((a, b) => b.apyBase - a.apyBase)
    .slice(0, 20)
    .map((p) => ({ chain: p.chain, project: p.project, sym: p.symbol, base: +fmt(p.apyBase), reward: +fmt(p.apyReward), apyMean30d: +fmt(p.apyMean30d), tvlM: +(p.tvlUsd / 1e6).toFixed(1), il: p.ilRisk }));
  console.log(`\n== C. LP-пары: apyBase>=8% и больше наград, TVL>=$${minTVL / 1e6}M, не outlier (топ-20) ==`);
  console.table(lpClean);

  // D. Награды: высокий apyReward (эмиссия/стимулы) с TVL>=minTVL, outlier вынесен флагом
  const rewards = base
    .filter((p) => (p.apyReward || 0) >= 10 && (p.apy || 0) <= 200)
    .sort((a, b) => b.apy - a.apy)
    .slice(0, 20)
    .map((p) => ({ chain: p.chain, project: p.project, sym: p.symbol, apy: +fmt(p.apy), base: +fmt(p.apyBase), reward: +fmt(p.apyReward), apyMean30d: +fmt(p.apyMean30d), tvlM: +(p.tvlUsd / 1e6).toFixed(1), outlier: p.outlier, il: p.ilRisk }));
  console.log(`\n== D. Высокие награды (эмиссия), apyReward>=10%, TVL>=$${minTVL / 1e6}M (топ-20) ==`);
  console.table(rewards);

  // E. Pendle PT (фиксированная ставка)
  const pendle = base
    .filter((p) => /pendle/i.test(p.project) && (p.apyBase || 0) >= 5)
    .sort((a, b) => b.apyBase - a.apyBase)
    .slice(0, 12)
    .map((p) => ({ chain: p.chain, sym: p.symbol, fixed: +fmt(p.apyBase), apy: +fmt(p.apy), tvlM: +(p.tvlUsd / 1e6).toFixed(1), meta: p.poolMeta }));
  console.log(`\n== E. Pendle PT (фиксированная ставка), TVL>=$${minTVL / 1e6}M (топ-12) ==`);
  console.table(pendle);

  // Сводка по числу пулов по сетям для понимания пула возможностей
  const chains = {};
  for (const p of base) chains[p.chain] = (chains[p.chain] || 0) + 1;
  const topChains = Object.entries(chains).sort((a, b) => b[1] - a[1]).slice(0, 12);
  console.log(`\n== Сети по числу пулов TVL>=$${minTVL / 1e6}M: ` + topChains.map(([c, n]) => c + ":" + n).join(", ") + " ==");
}

// F. Фандинг-кэрри: высокие положительные/отрицательные ставки фандинга на Bybit
const bb = await getJSON("https://api.bybit.com/v5/market/tickers?category=linear");
if (bb?.result?.list) {
  const f = bb.result.list
    .filter((t) => Number(t.turnover24h) > 20e6)
    .map((t) => ({ sym: t.symbol, aprPct: +(Number(t.fundingRate) * 3 * 365 * 100).toFixed(1), turnoverM: +(Number(t.turnover24h) / 1e6).toFixed(0) }))
    .sort((a, b) => b.aprPct - a.aprPct);
  console.log("\n== F. Фандинг Bybit (годовых), оборот>=$20M/сут: топ-10 положительных ==");
  console.table(f.slice(0, 10));
  console.log("== F2. Топ-10 отрицательных (лонг-кэрри) ==");
  console.table(f.slice(-10).reverse());
} else {
  console.log("\n== F. Bybit недоступен ==");
}

console.log(`\nСнимок: ${new Date().toISOString()} | minTVL=$${minTVL / 1e6}M | источник: yields.llama.fi/pools, bybit v5`);
