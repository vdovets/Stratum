#!/usr/bin/env node
// Скан новых DeFi-проектов (DefiLlama API): протоколы, добавленные за последние N дней.
// Сигналы ранних запусков: категории Launchpad / Yield / Lending / Farm + растущий TVL.
// Запуск: node launch-scan.mjs [дней] [минTVL_M]
// Для стойки: cron раз в 6–12 часов + алерт в Telegram, если новый протокол
// с TVL >= $100M или категорией Launchpad появился в окне.

const days = Number(process.argv[2] || 14);
const minTVL = Number(process.argv[3] || 1) * 1e6;
const hot = new Set(["Launchpad", "Yield", "Yield Aggregator", "Lending", "Farm", "Dexs", "Liquidity Manager", "Onchain Capital Allocator", "Decentralized AI", "AI Agents"]);

const r = await fetch("https://api.llama.fi/protocols", { signal: AbortSignal.timeout(30000) });
if (!r.ok) { console.error("HTTP", r.status); process.exit(1); }
const all = await r.json();

const now = Date.now() / 1000;
const windowStart = now - days * 86400;
const fresh = all
  .filter((p) => (p.listedAt || 0) >= windowStart)
  .map((p) => ({
    name: p.name,
    cat: p.category,
    chains: (p.chains || []).slice(0, 3).join(","),
    tvlM: p.tvlUsd ? +(p.tvlUsd / 1e6).toFixed(1) : null,
    hot: hot.has(p.category) ? "🔥" : "",
    addedDaysAgo: ((now - (p.listedAt || now)) / 86400).toFixed(1),
  }))
  .sort((a, b) => (b.tvlM ?? 0) - (a.tvlM ?? 0));

console.log("Снимок:", new Date().toISOString(), "| окно:", days, "дней | всего новых:", fresh.length);
console.table(fresh.slice(0, 40));
console.log("🔥 = категория из списка горячих (Launchpad/Yield/Lending/...); TVL null = ещё не насчитан.");
