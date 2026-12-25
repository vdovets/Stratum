#!/usr/bin/env node
// fetch-v4-data.mjs — внешние дневные данные для v4 по схемам из PDF:
// ончейн (blockchain.com charts), макро (FRED CSV), опционы (Deribit DVOL), Coinbase Premium, Kimchi Premium (Upbit+FRED).
// Результат: data/v4-external-daily.json. Запуск: node fetch-v4-data.mjs
import fs from "node:fs";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getText(url, tries = 5, waitMs = 1500) {
  let last;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "Mozilla/5.0 crypto-research" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.text();
    } catch (e) { last = e; await sleep(waitMs * (k + 1)); }
  }
  throw last;
}
const out = { onchain: {}, fred: {}, dvol: [], coinbase: [], upbit: [], fetchedAt: new Date().toISOString() };

// ---------- blockchain.com ----------
const charts = ["hash-rate", "difficulty", "n-unique-addresses", "n-transactions", "estimated-transaction-volume-usd", "transaction-fees-usd", "mempool-size", "miners-revenue", "market-cap"];
for (const c of charts) {
  const url = `https://api.blockchain.info/charts/${c}?timespan=3years&format=json&sampled=false`;
  try {
    const t = await getText(url, 5, 1500);
    const j = JSON.parse(t);
    const byDay = new Map();
    for (const v of j.values || []) {
      const d = Math.floor((v.x * 1000) / 86400000) * 86400000;
      byDay.set(d, v.y); // последнее значение за день (идут по возрастанию)
    }
    out.onchain[c] = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
    console.log(`onchain ${c}: ${byDay.size} дней, ${new Date([...byDay.keys()][0]).toISOString().slice(0, 10)} → ${new Date([...byDay.keys()].pop()).toISOString().slice(0, 10)}`);
  } catch (e) { console.log(`onchain ${c}: FAIL ${e.message}`); }
  await sleep(1200);
}

// ---------- FRED ----------
const fredIds = ["DTWEXBGS", "DGS10", "WALCL", "RRPONTSYD", "WTREGEN", "M2SL", "SP500", "DEXKOUS"];
for (const id of fredIds) {
  try {
    const csv = await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2023-11-01`, 4, 1000);
    const lines = csv.trim().split(/\r?\n/).slice(1);
    const arr = [];
    for (const ln of lines) {
      const [d, v] = ln.split(",");
      const num = Number(v);
      if (!d || !Number.isFinite(num)) continue;
      arr.push([Date.parse(d + "T00:00:00Z"), num]);
    }
    out.fred[id] = arr;
    console.log(`fred ${id}: ${arr.length} точек, ${arr[0] ? new Date(arr[0][0]).toISOString().slice(0, 10) : "-"} → ${arr.length ? new Date(arr[arr.length - 1][0]).toISOString().slice(0, 10) : "-"}`);
  } catch (e) { console.log(`fred ${id}: FAIL ${e.message}`); }
  await sleep(300);
}

// ---------- Deribit DVOL ----------
try {
  const start = Date.parse("2023-11-20T00:00:00Z"), end = Date.parse("2026-12-23T00:00:00Z");
  const j = JSON.parse(await getText(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&start_timestamp=${start}&end_timestamp=${end}&resolution=1D`, 4, 1000));
  const data = j.result?.data || [];
  out.dvol = data.map(r => [Math.floor(r[0] / 86400000) * 86400000, r[4]]); // close
  console.log(`dvol: ${out.dvol.length} дней, ${out.dvol.length ? new Date(out.dvol[0][0]).toISOString().slice(0, 10) : "-"} → ${out.dvol.length ? new Date(out.dvol[out.dvol.length - 1][0]).toISOString().slice(0, 10) : "-"}`);
} catch (e) { console.log("dvol FAIL", e.message); }

// ---------- Coinbase BTC-USD daily ----------
try {
  const m = new Map();
  let start = Date.parse("2023-11-15T00:00:00Z");
  const end = Date.parse("2026-12-23T00:00:00Z");
  while (start < end) {
    const stop = Math.min(end, start + 299 * 86400000);
    const j = JSON.parse(await getText(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(start).toISOString()}&end=${new Date(stop).toISOString()}`, 4, 800));
    for (const c of j) m.set(c[0] * 1000, c[4]); // [time, low, high, open, close, volume]
    start = stop + 86400000;
    await sleep(250);
  }
  out.coinbase = [...m.entries()].sort((a, b) => a[0] - b[0]);
  console.log(`coinbase: ${out.coinbase.length} дней, ${new Date(out.coinbase[0][0]).toISOString().slice(0, 10)} → ${new Date(out.coinbase[out.coinbase.length - 1][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("coinbase FAIL", e.message); }

// ---------- Upbit KRW-BTC daily ----------
try {
  const m = new Map();
  let to = "2026-12-23T00:00:00";
  for (let k = 0; k < 8; k++) {
    const j = JSON.parse(await getText(`https://api.upbit.com/v1/candles/days?market=KRW-BTC&count=200&to=${encodeURIComponent(to)}`, 4, 800));
    if (!j.length) break;
    for (const c of j) {
      const d = Date.parse(c.candle_date_time_utc + "Z");
      if (Number.isFinite(d)) m.set(Math.floor(d / 86400000) * 86400000, c.trade_price);
    }
    const oldest = j[j.length - 1].candle_date_time_utc;
    to = oldest;
    await sleep(250);
    if (Date.parse(oldest + "Z") < Date.parse("2023-11-01T00:00:00Z")) break;
  }
  out.upbit = [...m.entries()].sort((a, b) => a[0] - b[0]);
  console.log(`upbit: ${out.upbit.length} дней, ${new Date(out.upbit[0][0]).toISOString().slice(0, 10)} → ${new Date(out.upbit[out.upbit.length - 1][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("upbit FAIL", e.message); }

fs.writeFileSync("data/v4-external-daily.json", JSON.stringify(out));
console.log("\nJSON: data/v4-external-daily.json");
