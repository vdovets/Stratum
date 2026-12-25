#!/usr/bin/env node
// Верификация кандидатов на 20–30% годовых: живые данные из открытых API.
// Запуск: node verify-20pct.mjs
const $ = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });

async function getJSON(url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) { console.error("FAIL:", url, e.message); return null; }
}
async function postJSON(url, body) {
  try {
    const r = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) { console.error("FAIL:", url, e.message); return null; }
}

// A. Фандинг всех монет Bybit: кандидаты для кэш-энд-кэрри (годовая ставка)
const bb = await getJSON("https://api.bybit.com/v5/market/tickers?category=linear");
if (bb?.result?.list) {
  const rows = bb.result.list
    .filter((t) => +t.turnover24h > 1e8)
    .map((t) => ({ sym: t.symbol, apr: +(t.fundingRate * 3 * 365 * 100).toFixed(1), volM: +(t.turnover24h / 1e6).toFixed(0) }))
    .sort((a, b) => b.apr - a.apr);
  console.log("== A. Фандинг-кэрри Bybit: топ-15 по годовой ставке (оборот > $100M/сут) ==");
  console.table(rows.slice(0, 15));
  const neg = rows.filter((r) => r.apr < -15).slice(0, 10);
  if (neg.length) { console.log("== Отрицательный фандинг (лонг-кэрри, ставка |apr|): =="); console.table(neg.map((r) => ({ sym: r.sym, apr: r.apr, volM: r.volM }))); }
}

// B. DefiLlama: стейбл-пулы 8–45% с TVL >= $1M (живые, с реальной ликвидностью)
const dl = await getJSON("https://yields.llama.fi/pools");
if (dl?.data) {
  const syms = new Set(["USDC", "USDT", "USDe", "sUSDe", "DAI", "sDAI", "FRAX", "PYUSD", "USDS", "GHO", "FDUSD"]);
  const mid = dl.data
    .filter((p) => syms.has(p.symbol) && (p.tvlUsd || 0) >= 1e6 && (p.apy || 0) >= 8 && (p.apy || 0) <= 45)
    .map((p) => ({ c: p.chain, pr: p.project, s: p.symbol, apy: +(p.apy || 0).toFixed(1), base: +(p.apyBase || 0).toFixed(1), rw: +(p.apyReward || 0).toFixed(1), tvlM: +(p.tvlUsd / 1e6).toFixed(1) }))
    .sort((a, b) => b.apy - a.apy);
  console.log("== B. Стейбл-пулы 8–45% (TVL >= $1M): ==");
  console.table(mid.slice(0, 25));

  const pt = dl.data
    .filter((p) => /pendle/.test(p.project) && (p.tvlUsd || 0) >= 1e6 && (p.apyBase || 0) >= 8)
    .map((p) => ({ c: p.chain, s: p.symbol, fixed: +(p.apyBase || 0).toFixed(1), rw: +(p.apyReward || 0).toFixed(1), tvlM: +(p.tvlUsd / 1e6).toFixed(1) }))
    .sort((a, b) => b.fixed - a.fixed);
  console.log("== C. Pendle PT (фиксированная ставка >= 8%): ==");
  console.table(pt.slice(0, 15));

  const eth = dl.data
    .filter((p) => /aave|morpho|fluid|euler|ember|spark/.test(p.project) && (p.tvlUsd || 0) >= 5e6 && (p.symbol === "ETH" || p.symbol === "WETH" || p.symbol === "stETH" || p.symbol === "wstETH" || p.symbol === "weETH") && (p.apy || 0) > 0)
    .map((p) => ({ c: p.chain, pr: p.project, s: p.symbol, apy: +(p.apy || 0).toFixed(2), tvlM: +(p.tvlUsd / 1e6).toFixed(1) }))
    .sort((a, b) => b.apy - a.apy);
  console.log("== D. ETH/LST ставки для лупов (TVL >= $5M): ==");
  console.table(eth.slice(0, 12));
}

// E. Hyperliquid HLP vault
const hl = await postJSON("https://api.hyperliquid.xyz/info", { type: "vaultDetails" });
if (hl) { console.log("== E. Hyperliquid HLP vaultDetails (сыро): =="); console.log(JSON.stringify(hl).slice(0, 600)); }

// F. GMX (Arbitrum)
const gmx = await getJSON("https://stats.gmx.io/api/apr?chain=arbitrum");
console.log("== F. GMX APR (stats API): ==", JSON.stringify(gmx));
