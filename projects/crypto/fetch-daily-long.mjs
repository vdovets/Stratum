#!/usr/bin/env node
// Длинная дневная история Binance spot для независимого теста 1d-сигнала (2017–2026).
import fs from "node:fs";
const SYMS = ["ETHUSDT", "BTCUSDT", "LTCUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "SOLUSDT", "LINKUSDT"];
const START = Date.parse("2017-08-01T00:00:00Z");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getJSON(url) {
  let last;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "user-agent": "Mozilla/5.0" } });
      if (r.status === 429 || r.status === 418 || r.status >= 500) { last = new Error("HTTP " + r.status); await sleep(2000 * (i + 1)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
      return await r.json();
    } catch (e) { last = e; await sleep(1000 * (i + 1)); }
  }
  throw last;
}
async function fetchSym(sym) {
  let all = [], start = START;
  for (let k = 0; k < 12; k++) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${sym}&interval=1d&limit=1000&startTime=${start}`;
    const rows = await getJSON(url);
    if (!Array.isArray(rows) || !rows.length) break;
    all.push(...rows.map(r => [r[0], +r[1], +r[2], +r[3], +r[4], +r[5]]));
    if (rows.length < 1000) break;
    start = rows[rows.length - 1][0] + 86400000;
    await sleep(250);
  }
  // убрать возможные дубли
  const m = new Map(); for (const r of all) m.set(r[0], r);
  let out = [...m.values()].sort((a, b) => a[0] - b[0]);
  const now = Date.now();
  if (out.length && out[out.length - 1][0] + 86400000 > now) out = out.slice(0, -1);
  return out;
}
const summary = {};
for (const sym of SYMS) {
  const rows = await fetchSym(sym);
  fs.writeFileSync(`data/daily-long-${sym}.json`, JSON.stringify({ symbol: sym, interval: "1d", fetchedAt: new Date().toISOString(), candles: rows }));
  summary[sym] = { bars: rows.length, from: rows.length ? new Date(rows[0][0]).toISOString().slice(0, 10) : null, to: rows.length ? new Date(rows[rows.length - 1][0]).toISOString().slice(0, 10) : null };
  console.log(sym, JSON.stringify(summary[sym]));
  await sleep(250);
}
fs.writeFileSync("data/daily-long-summary.json", JSON.stringify({ generatedAt: new Date().toISOString(), summary }, null, 2));
