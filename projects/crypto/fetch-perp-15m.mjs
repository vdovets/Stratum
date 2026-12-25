#!/usr/bin/env node
// Перп-клины 15m ETHUSDT/BTCUSDT Binance fapi за 3 года (для carry/basis и пар).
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
const START = Date.parse("2023-12-01T00:00:00Z");
for (const sym of ["ETHUSDT", "BTCUSDT"]) {
  let all = [], start = START, guard = 0;
  while (guard++ < 90) {
    const rows = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=15m&limit=1500&startTime=${start}`);
    if (!Array.isArray(rows) || !rows.length) break;
    all.push(...rows.map(r => [r[0], +r[1], +r[2], +r[3], +r[4], +r[5]]));
    if (rows.length < 1500) break;
    start = rows[rows.length - 1][0] + 900000;
    await sleep(120);
  }
  const m = new Map(); for (const r of all) m.set(r[0], r);
  let out = [...m.values()].sort((a, b) => a[0] - b[0]);
  const now = Date.now();
  if (out.length && out[out.length - 1][0] + 900000 > now) out = out.slice(0, -1);
  const file = `data/${sym.slice(0, 3).toLowerCase()}-perp-15m-3y.json`;
  fs.writeFileSync(file, JSON.stringify({ symbol: sym, interval: "15m", fetchedAt: new Date().toISOString(), candles: out }));
  console.log(sym, "bars", out.length, new Date(out[0][0]).toISOString().slice(0, 10), "..", new Date(out[out.length - 1][0]).toISOString().slice(0, 10), file);
}
