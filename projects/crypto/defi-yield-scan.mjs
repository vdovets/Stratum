#!/usr/bin/env node
// Скан ставок лендинга по сетям (DefiLlama Yields API, бесплатно, без ключей).
// Фильтр: стейблы, TVL >= minTVL (млн $), apy >= minAPY.
// Использование: node defi-yield-scan.mjs [minTVL_M] [minAPY] [topN]
// Пример (только ликвидные пулы): node defi-yield-scan.mjs 5 3 25
// Для стойки: cron раз в 6-12 часов, вывод в лог; алерт, если спред между
// лучшей "тихой" и лучшей "бонусной" ставкой > 1.5-2 п.п.

const minTVL = Number(process.argv[2] || 5) * 1e6;
const minAPY = Number(process.argv[3] || 3);
const topN = Number(process.argv[4] || 25);

const r = await fetch("https://yields.llama.fi/pools", { signal: AbortSignal.timeout(45000) });
if (!r.ok) { console.error("HTTP", r.status); process.exit(1); }
const j = await r.json();

const syms = new Set(["USDC", "USDT", "USDe", "sUSDe", "DAI", "sDAI"]);
const out = j.data
  .filter(p => syms.has(p.symbol) && (p.tvlUsd || 0) >= minTVL && (p.apy || 0) >= minAPY)
  .map(p => ({
    chain: p.chain,
    project: p.project,
    sym: p.symbol,
    apy: +(p.apy || 0).toFixed(2),
    base: +(p.apyBase || 0).toFixed(2),
    reward: +(p.apyReward || 0).toFixed(2),
    tvlM: +(p.tvlUsd / 1e6).toFixed(0),
  }))
  .sort((a, b) => b.apy - a.apy);

console.log("Снимок:", new Date().toISOString(), "| фильтр: TVL>=" + (minTVL / 1e6) + "M$, APY>=" + minAPY + "%");
console.table(out.slice(0, topN));
