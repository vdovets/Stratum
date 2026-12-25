#!/usr/bin/env node
// История funding BTCUSDT (fapi) за 3 года для модели хедж-грида.
import fs from "node:fs";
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
let all = [], start = Date.parse("2023-12-01T00:00:00Z"), guard = 0;
while (guard++ < 30) {
  const rows = await getJSON(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1000&startTime=${start}`);
  if (!Array.isArray(rows) || !rows.length) break;
  all.push(...rows.map(r => [Number(r.fundingTime), Number(r.fundingRate)]));
  if (rows.length < 1000) break;
  start = Number(rows[rows.length - 1].fundingTime) + 1;
  await sleep(200);
}
const m = new Map(); for (const r of all) m.set(r[0], r[1]);
const rows = [...m.entries()].sort((a, b) => a[0] - b[0]);
fs.writeFileSync("data/funding-btc-3y.json", JSON.stringify({ symbol: "BTCUSDT", fetchedAt: new Date().toISOString(), rows }, null, 2));
const avg = rows.reduce((s, r) => s + r[1], 0) / rows.length;
console.log("funding rows", rows.length, "from", new Date(rows[0][0]).toISOString(), "to", new Date(rows[rows.length - 1][0]).toISOString(), "avg8h", (avg * 100).toFixed(4) + "%", "annualized", (avg * 3 * 365 * 100).toFixed(2) + "%");
