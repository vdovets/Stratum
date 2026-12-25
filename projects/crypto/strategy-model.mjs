#!/usr/bin/env node
// Модель стратегий заработка из файлов 1–2 на живых данных.
// Источники: CoinGecko (цены), open.er-api.com (USD/RUB), Bybit/OKX (фандинг),
// DefiLlama Yields (лендинг). Запуск: node strategy-model.mjs
// Механика: капитальные стратегии = капитал × APY; сервисные = выручка по допущениям.

const $ = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = (v) => (v * 100).toFixed(2) + "%";

async function getJSON(url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) {
    console.error("FAIL:", url, e.message);
    return null;
  }
}

// ---------- 1. Цены ----------
const cg = await getJSON("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tron,dash&vs_currencies=usd");
const P = { BTC: cg?.bitcoin?.usd, ETH: cg?.ethereum?.usd, TRX: cg?.tron?.usd, DASH: cg?.dash?.usd };
console.log("Цены, $:", P);

// ---------- 2. Курс ----------
const fx = await getJSON("https://open.er-api.com/v6/latest/USD");
const RUB = fx?.rates?.RUB ?? 100;
console.log("USD/RUB:", RUB);

// ---------- 3. Фандинг (годовых) ----------
let funding = null;
const syms = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT"];
const bb = await getJSON("https://api.bybit.com/v5/market/tickers?category=linear");
if (bb?.result?.list) {
  const rows = bb.result.list.filter((t) => syms.includes(t.symbol)).map((t) => ({ s: t.symbol, f: +t.fundingRate }));
  if (rows.length) {
    const avg = rows.reduce((a, b) => a + b.f, 0) / rows.length;
    funding = { rows, annual: avg * 3 * 365 };
    console.log("Фандинг Bybit (годовых):", rows.map((r) => r.s + " " + pct(r.f * 3 * 365)).join(" | "));
  }
}
if (!funding) {
  const okx = await getJSON("https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP");
  const f = okx?.data?.[0]?.fundingRate;
  if (f) { funding = { rows: [{ s: "BTC-USDT-SWAP", f: +f }], annual: +f * 3 * 365 }; console.log("Фандинг OKX (годовых):", pct(+f * 3 * 365)); }
}
const FUND = funding?.annual ?? 0.08;
console.log("Фандинг для модели:", pct(FUND));

// ---------- 4. Лендинг ----------
const dl = await getJSON("https://yields.llama.fi/pools");
let safe = 4.3, active = 9.5, top = [];
if (dl?.data) {
  const syms = new Set(["USDC", "USDT"]);
  const pools = dl.data.filter((p) => syms.has(p.symbol) && (p.tvlUsd || 0) > 5e6 && (p.apy || 0) > 0);
  const st = pools.filter((p) => /spark|aave/.test(p.project));
  safe = st.length ? st.reduce((a, b) => a + b.apy, 0) / st.length : 4.3;
  top = pools.map((p) => ({ apy: p.apy, pr: p.project, c: p.chain })).sort((a, b) => b.apy - a.apy).slice(0, 6);
  active = top[0]?.apy ?? 9.5;
}
console.log("Лендинг: консерв", pct(safe / 100), "| лучший ликвидный", pct(active / 100), top.map((t) => t.pr + "@" + t.c + ":" + t.apy.toFixed(1) + "%").join(", "));

// ---------- 5. Модель ----------
const CAPS = [150000, 500000];
const OPS = { low: 30000, mid: 60000, high: 100000 }; // ₽/мес стойка в ЦОД (место+порт+свет)
const THRESH = { modest: 120000, good: 250000 };      // ₽/мес «жить» в Москве

const strategies = [
  ["Solo-стейкинг ETH (32 ETH × 3.3%)", "fixed", 32 * (P.ETH || 1500) * 0.033 / 12, 0, 0],
  ["Лендинг консерв (Spark/Aave)", "cap", safe / 100, safe / 100, 0],
  ["Лендинг активный (Ember/Sui/Zerobase)", "cap", 0.09, 0.11, 0],
  ["Yield-переливы (лендинг + rewards)", "cap", 0.07, 0.10, 0],
  ["Фандинг-арбитраж (LIVE Bybit)", "cap", FUND * 0.8, FUND, 0], // минус комиссии/переоткрытие
  ["TRON Energy (файл: 12–20%, хедж 8–15%)", "cap", 0.08, 0.15, 0],
  ["Инвентарный арбитраж DEX", "cap", 0.05, 0.10, 0],
  ["RFQ маркетмейкинг (1inch/CowSwap)", "cap", 0.05, 0.10, 0],
  ["Perp DEX лендинг (HLP/GMX)", "cap", 0.08, 0.15, 0],
  ["Атомарные свопы L1/L2 (Boltz)", "cap", 0.03, 0.05, 0],
  ["Lightning-маршрутизация", "cap", 0.01, 0.02, 0],
  ["Masternode DASH (1000 DASH × ~6%)", "fixed", 1000 * (P.DASH || 20) * 0.06 / 12, 0, 0],
  ["Polymarket маркетмейкинг", "cap", 0.10, 0.15, 0],
  ["DePIN: Storj 48ТБ (макс) + DGX-аренда (эст.)", "fixed", 65 + 50, 0, 0],
  ["DePIN bandwidth (Grass и пр.)", "fixed", 100, 0, 0],
  ["AML/KYT-сервис (10–30 клиентов)", "svc", 100000, 500000, 0],
  ["ИИ-студия (2–5 проектов/мес)", "svc", 150000, 400000, 0],
  ["RPC/мемпул подписки (5–30 клиентов)", "svc", 50000, 300000, 0],
  ["Бэкап-сервис на Synology (5–15 клиентов)", "svc", 20000, 60000, 0],
  ["Баг-баунти (нерегулярно)", "svc", 0, 100000, 0],
];

console.log("\n=== ДОХОД/МЕСЯЦ ===");
console.table(
  strategies.map(([name, kind, lo, hi]) => {
    const row = { Стратегия: name };
    for (const cap of CAPS) {
      if (kind === "cap") row["$" + $(cap)] = "$" + $(cap * lo / 12) + "–$" + $(cap * hi / 12);
      else if (kind === "fixed") row["$" + $(cap)] = "~$" + $(lo) + " (не зависит)";
      else row["$" + $(cap)] = "₽" + $(lo) + "–" + $(hi) + " (продажи)";
    }
    return row;
  })
);

console.log("\n=== ПОРТФЕЛИ (капитальные) ===");
for (const cap of CAPS) {
  const cons = (cap * 0.75 * (safe / 100) + cap * 0.25 * FUND) / 12;          // 75% лендинг + 25% фандинг
  const aggr = (cap * 0.60 * 0.10 + cap * 0.25 * FUND + cap * 0.15 * 0.12) / 12; // 60% активный лендинг + 25% фандинг + 15% TRON
  const netCons = cons * RUB - OPS.mid;
  const netAggr = aggr * RUB - OPS.mid;
  console.log(
    `$ ${$(cap)}: консерв $${$(cons)}/мес (₽${$(cons * RUB)}, чистыми ₽${$(netCons)} после стойки); ` +
    `агрессив $${$(aggr)}/мес (₽${$(aggr * RUB)}, чистыми ₽${$(netAggr)})`
  );
}
console.log("\nOpex стойки: ₽" + $(OPS.low) + "–" + $(OPS.mid) + "/мес. Жизнь: скромно ₽" + $(THRESH.modest) + ", комфорт ₽" + $(THRESH.good) + "/мес.");
