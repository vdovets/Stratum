#!/usr/bin/env node
// fetch-v4-extend.mjs — расширяет историю v4-данных назад (2021–2022), чтобы окна 30/90/365 дней работали с начала теста.
import fs from "node:fs";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const path = "data/v4-external-daily.json";
const out = JSON.parse(fs.readFileSync(path, "utf8"));
async function getText(url, tries = 4, waitMs = 2000) {
  let last;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "Mozilla/5.0 crypto-research" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.text(); }
    catch (e) { last = e; await sleep(waitMs * (k + 1)); }
  }
  throw last;
}
function mergeSeries(existing, fresh) {
  const m = new Map(existing || []);
  for (const [d, v] of fresh) m.set(d, v);
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}
// heончейн 5 лет
for (const c of ["hash-rate", "difficulty", "mempool-size", "miners-revenue"]) {
  try {
    const j = JSON.parse(await getText(`https://api.blockchain.info/charts/${c}?timespan=5years&format=json&sampled=false`, 4, 2500));
    const byDay = new Map();
    for (const v of j.values || []) { const d = Math.floor((v.x * 1000) / 86400000) * 86400000; byDay.set(d, v.y); }
    out.onchain[c] = mergeSeries(out.onchain[c], [...byDay.entries()]);
    console.log(`onchain ${c}: ${out.onchain[c].length} дней, с ${new Date(out.onchain[c][0][0]).toISOString().slice(0, 10)}`);
  } catch (e) { console.log(`onchain ${c}: FAIL ${e.message}`); }
  await sleep(1800);
}
// FRED с 2022-01-01
for (const id of ["DTWEXBGS", "DGS10", "WALCL", "RRPONTSYD", "WTREGEN", "M2SL", "SP500", "DEXKOUS"]) {
  try {
    const csv = await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2022-01-01`, 4, 1000);
    const arr = [];
    for (const ln of csv.trim().split(/\r?\n/).slice(1)) { const [d, v] = ln.split(","); const num = Number(v); if (d && Number.isFinite(num)) arr.push([Date.parse(d + "T00:00:00Z"), num]); }
    out.fred[id] = mergeSeries(out.fred[id], arr);
    console.log(`fred ${id}: ${out.fred[id].length} точек`);
  } catch (e) { console.log(`fred ${id}: FAIL ${e.message}`); }
  await sleep(250);
}
// Coinbase с 2022-01-01
try {
  const m = new Map(out.coinbase);
  let start = Date.parse("2022-01-01T00:00:00Z"); const end = Date.parse("2023-11-16T00:00:00Z");
  while (start < end) {
    const stop = Math.min(end, start + 299 * 86400000);
    const j = JSON.parse(await getText(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(start).toISOString()}&end=${new Date(stop).toISOString()}`, 4, 800));
    for (const c of j) m.set(c[0] * 1000, c[4]);
    start = stop + 86400000; await sleep(250);
  }
  out.coinbase = [...m.entries()].sort((a, b) => a[0] - b[0]);
  console.log(`coinbase: ${out.coinbase.length} дней, с ${new Date(out.coinbase[0][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("coinbase FAIL", e.message); }
// Upbit до 2022-01-01
try {
  const m = new Map(out.upbit);
  let to = new Date(out.upbit[0][0]).toISOString().slice(0, 19);
  for (let k = 0; k < 16; k++) {
    const j = JSON.parse(await getText(`https://api.upbit.com/v1/candles/days?market=KRW-BTC&count=200&to=${encodeURIComponent(to)}`, 4, 800));
    if (!j.length) break;
    for (const c of j) { const d = Date.parse(c.candle_date_time_utc + "Z"); if (Number.isFinite(d)) m.set(Math.floor(d / 86400000) * 86400000, c.trade_price); }
    const oldest = j[j.length - 1].candle_date_time_utc; to = oldest;
    await sleep(250);
    if (Date.parse(oldest + "Z") < Date.parse("2022-01-01T00:00:00Z")) break;
  }
  out.upbit = [...m.entries()].sort((a, b) => a[0] - b[0]);
  console.log(`upbit: ${out.upbit.length} дней, с ${new Date(out.upbit[0][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("upbit FAIL", e.message); }
// DVOL до 2023-11-01
try {
  const start = Date.parse("2022-01-01T00:00:00Z"), end = Date.parse("2023-11-02T00:00:00Z");
  const j = JSON.parse(await getText(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&start_timestamp=${start}&end_timestamp=${end}&resolution=1D`, 3, 1500));
  const data = (j.result?.data || []).map(r => [Math.floor(r[0] / 86400000) * 86400000, r[4]]);
  out.dvol = mergeSeries(out.dvol, data);
  console.log(`dvol: ${out.dvol.length} дней, с ${new Date(out.dvol[0][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("dvol FAIL", e.message); }
fs.writeFileSync(path, JSON.stringify(out));
console.log("saved", path);
