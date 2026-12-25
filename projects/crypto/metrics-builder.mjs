#!/usr/bin/env node
// metrics-builder.mjs — сбор 15m-метрик Binance USDT-M (OI, long/short, taker) за 3 года по ETH/BTC.
// Источник: data.binance.vision/data/futures/um/daily/metrics/{SYM}/{SYM}-metrics-{date}.zip
// ВАЖНО: строки внутри дневного файла идут НЕ по порядку — сортируем по timestamp.
// Выход: data/metrics15-{SYM}.json (плотный массив по 15m-бакетам, forward-fill),
//        data/oi-daily-corrected.json (дневные OI: last/max/min по времени).
// Запуск: node metrics-builder.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const SYMBOLS = ["ETHUSDT", "BTCUSDT"];
const START = "2023-12-22", END = "2026-12-21";
const CONC = 10, MS = 15 * 60000;

function unzipFirstEntry(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= 0; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; } }
  if (e < 0) throw new Error("no eocd");
  const cdOff = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cdOff + 10), csize = buf.readUInt32LE(cdOff + 20), nl = buf.readUInt16LE(cdOff + 28), loff = buf.readUInt32LE(cdOff + 42);
  const lnl = buf.readUInt16LE(loff + 26), lel = buf.readUInt16LE(loff + 28);
  const ds = loff + 30 + lnl + lel, comp = buf.slice(ds, ds + csize);
  return (method === 8 ? zlib.inflateRawSync(comp) : comp).toString("utf8");
}
function datesBetween(a, b) { const out = []; for (let t = Date.parse(a + "T00:00:00Z"); t <= Date.parse(b + "T00:00:00Z"); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; }
async function getBuf(url) {
  for (let k = 0; k < 5; k++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(25000) }); if (r.status === 404) return null; if (!r.ok) throw new Error("HTTP " + r.status); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (k === 4) throw e; await new Promise(z => setTimeout(z, 500 * (k + 1) + Math.random() * 300)); }
  }
}
function parseMetrics(text) {
  const out = [];
  for (const line of text.split("\n")) {
    if (!line || line[0] === "c") continue;
    const c = line.split(",");
    if (c.length < 8) continue;
    const t = Date.parse(c[0].replace(" ", "T") + "Z");
    const oi = +c[2], usd = +c[3], cntTop = +c[4], sumTop = +c[5], cntLS = +c[6], taker = +c[7];
    if (!Number.isFinite(t) || !Number.isFinite(usd) || usd <= 0) continue;
    out.push([t, usd, oi, cntTop, sumTop, cntLS, taker]);
  }
  return out;
}
async function worker(sym, dates, rows, idxRef, failed) {
  for (;;) {
    const i = idxRef.i++;
    if (i >= dates.length) return;
    const d = dates[i];
    const url = `https://data.binance.vision/data/futures/um/daily/metrics/${sym}/${sym}-metrics-${d}.zip`;
    try {
      const buf = await getBuf(url);
      if (!buf) { failed.push(d); continue; }
      rows.push(...parseMetrics(unzipFirstEntry(buf)));
    } catch (e) { failed.push(d + ":" + e.message); }
  }
}

const outDaily = {};
for (const sym of SYMBOLS) {
  const dates = datesBetween(START, END);
  const rows = [], failed = [], idxRef = { i: 0 };
  console.log(`\n=== ${sym}: ${dates.length} дней metrics ...`);
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONC }, () => worker(sym, dates, rows, idxRef, failed)));
  rows.sort((a, b) => a[0] - b[0]);
  console.log(`  строк ${rows.length}, ошибок ${failed.length}, ${((Date.now() - t0) / 1000).toFixed(0)}с`);
  if (failed.length) console.log("  пропуски:", failed.slice(0, 5).join(", "));
  // 15m-бакеты: последняя строка в бакете, затем forward-fill
  const byBucket = new Map();
  for (const r of rows) { const b = Math.floor(r[0] / MS) * MS; byBucket.set(b, r); }
  const b0 = Math.floor(rows[0][0] / MS) * MS, b1 = Math.floor(rows[rows.length - 1][0] / MS) * MS;
  const arr = []; let prev = null;
  for (let b = b0; b <= b1; b += MS) {
    const r = byBucket.get(b);
    if (r) prev = r;
    if (prev) arr.push([b, prev[1], prev[2], prev[3], prev[4], prev[5], prev[6]]);
    else arr.push([b, null, null, null, null, null, null]);
  }
  fs.writeFileSync(`data/metrics15-${sym}.json`, JSON.stringify({ symbol: sym, source: "Binance Vision USDT-M daily metrics", note: "строки отсортированы по времени; 15m-бакеты, forward-fill", from: new Date(b0).toISOString(), to: new Date(b1).toISOString(), rows: arr }));
  console.log(`  15m-бакетов ${arr.length}: ${new Date(b0).toISOString()} → ${new Date(b1).toISOString()} | last OI $${(arr[arr.length - 1][1] / 1e9).toFixed(2)}B`);
  // корректные дневные OI (по времени): close = последняя строка дня
  const byDay = new Map();
  for (const r of rows) { const d = new Date(Math.floor(r[0] / 86400000) * 86400000).toISOString().slice(0, 10); const x = byDay.get(d) || { date: d, oiUsdLast: 0, oiUsdMax: -Infinity, oiUsdMin: Infinity, n: 0, lastT: 0 }; if (r[0] >= x.lastT) { x.lastT = r[0]; x.oiUsdLast = r[1]; } if (r[1] > x.oiUsdMax) x.oiUsdMax = r[1]; if (r[1] < x.oiUsdMin) x.oiUsdMin = r[1]; x.n++; byDay.set(d, x); }
  const daily = [...byDay.values()].sort((a, b) => a.date < b.date ? -1 : 1).map(x => ({ date: x.date, oiUsd: x.oiUsdLast, oiUsdMax: x.oiUsdMax, oiUsdMin: x.oiUsdMin, rows: x.n }));
  outDaily[sym] = daily;
  const mx = daily.reduce((a, b) => b.oiUsd > a.oiUsd ? b : a), mn = daily.reduce((a, b) => b.oiUsd < a.oiUsd ? b : a);
  console.log(`  дневной OI (корректный close): max ${(mx.oiUsd / 1e9).toFixed(2)}B (${mx.date}), min ${(mn.oiUsd / 1e9).toFixed(2)}B (${mn.date}), last ${(daily[daily.length - 1].oiUsd / 1e9).toFixed(2)}B (${daily[daily.length - 1].date})`);
}
fs.writeFileSync("data/oi-daily-corrected.json", JSON.stringify({ generatedAt: new Date().toISOString(), note: "OI daily corrected: close = last row by timestamp (metrics rows in files are unordered)", daily: outDaily }, null, 2));
console.log("\nJSON: data/metrics15-*.json, data/oi-daily-corrected.json");
