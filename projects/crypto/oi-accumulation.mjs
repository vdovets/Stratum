#!/usr/bin/env node
// oi-accumulation.mjs — «накопление на биржах»: открытый интерес (Open Interest) USDT-M фьючерсов Binance
// по BTCUSDT и ETHUSDT за ~3 года (дневные срезы из Binance Vision: daily/metrics, 15-мин ряды).
// Считаем дневные open/close/max/min OI (контракты и USD), глобальные максимум и минимум OI,
// строим SVG-графики: цена + OI с отметками глобального max и min.
// Запуск: node oi-accumulation.mjs
import fs from "node:fs";
import zlib from "node:zlib";

const SYMBOLS = ["BTCUSDT", "ETHUSDT"];
const START = "2023-12-22", END = "2026-12-21";
const CONC = 10;

function unzipFirstEntry(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= 0; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; } }
  if (e < 0) throw new Error("no eocd");
  const cdOff = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cdOff + 10), csize = buf.readUInt32LE(cdOff + 20), nl = buf.readUInt16LE(cdOff + 28), loff = buf.readUInt32LE(cdOff + 42);
  const name = buf.toString("utf8", cdOff + 46, cdOff + 46 + nl);
  const lnl = buf.readUInt16LE(loff + 26), lel = buf.readUInt16LE(loff + 28);
  const ds = loff + 30 + lnl + lel, comp = buf.slice(ds, ds + csize);
  return { name, data: (method === 8 ? zlib.inflateRawSync(comp) : comp).toString("utf8") };
}

function datesBetween(a, b) {
  const out = [], s = Date.parse(a + "T00:00:00Z"), e = Date.parse(b + "T00:00:00Z");
  for (let t = s; t <= e; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

async function getBuf(url) {
  for (let k = 0; k < 5; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (k === 4) throw e; await new Promise(z => setTimeout(z, 500 * (k + 1) + Math.random() * 300)); }
  }
}

async function worker(sym, dates, results, idxRef, failed) {
  for (;;) {
    const i = idxRef.i++;
    if (i >= dates.length) return;
    const d = dates[i];
    const url = `https://data.binance.vision/data/futures/um/daily/metrics/${sym}/${sym}-metrics-${d}.zip`;
    try {
      const buf = await getBuf(url);
      if (!buf) { failed.push(d); continue; }
      const { data } = unzipFirstEntry(buf);
      const lines = data.split("\n");
      const vals = [];
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li]; if (!line || line[0] === "c") continue;
        const c = line.split(","); if (c.length < 4) continue;
        const usd = +c[3]; if (!Number.isFinite(usd) || usd <= 0) continue; // нулевые OI — пропускаем
        const ts = Date.parse(c[0].replace(" ", "T") + "Z");
        if (Number.isFinite(ts)) vals.push([ts, usd]);
      }
      if (vals.length) {
        vals.sort((a, b) => a[0] - b[0]); // строки внутри дневного файла metrics не упорядочены
        const open = vals[0][1], close = vals[vals.length - 1][1];
        let mx = -Infinity, mn = Infinity; for (const [, v] of vals) { if (v > mx) mx = v; if (v < mn) mn = v; }
        results.push({ date: d, oiUsdOpen: open, oiUsdClose: close, oiUsdMax: mx, oiUsdMin: mn, rows: vals.length });
      } else failed.push(d);
    } catch (e) { failed.push(d + ":" + e.message); }
  }
}

const all = {};
for (const sym of SYMBOLS) {
  const dates = datesBetween(START, END);
  const results = [], failed = [], idxRef = { i: 0 };
  console.log(`\n=== ${sym}: ${dates.length} дней, скачиваю metrics (параллельно ${CONC}) ...`);
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONC }, () => worker(sym, dates, results, idxRef, failed)));
  results.sort((a, b) => a.date < b.date ? -1 : 1);
  all[sym] = results;
  console.log(`  получено ${results.length}/${dates.length}, ошибок/пропусков ${failed.length}, ${((Date.now() - t0) / 1000).toFixed(0)}с`);
  if (failed.length) console.log("  пропуски (первые):", failed.slice(0, 5).join(", "));
  // метрики
  const rows = results;
  const maxRow = rows.reduce((a, b) => b.oiUsdClose > a.oiUsdClose ? b : a), minRow = rows.reduce((a, b) => b.oiUsdClose < a.oiUsdClose ? b : a);
  const first = rows[0], last = rows[rows.length - 1];
  const ois = rows.map(r => r.oiUsdClose);
  const mean = ois.reduce((a, b) => a + b, 0) / ois.length;
  // экстремумы внутри дней
  const maxAll = rows.reduce((a, b) => b.oiUsdMax > a.oiUsdMax ? b : a), minAll = rows.reduce((a, b) => b.oiUsdMin < a.oiUsdMin ? b : a);
  all[sym + "_stats"] = { n: rows.length, first: { date: first.date, oiUsd: +first.oiUsdClose.toFixed(0) }, last: { date: last.date, oiUsd: +last.oiUsdClose.toFixed(0) }, closeMax: { date: maxRow.date, oiUsd: +maxRow.oiUsdClose.toFixed(0) }, closeMin: { date: minRow.date, oiUsd: +minRow.oiUsdClose.toFixed(0) }, intradayMax: { date: maxAll.date, oiUsd: +maxAll.oiUsdMax.toFixed(0) }, intradayMin: { date: minAll.date, oiUsd: +minAll.oiUsdMin.toFixed(0) }, meanUsd: +mean.toFixed(0) };
  console.log(`  OI $: start ${(first.oiUsdClose / 1e9).toFixed(2)}B (${first.date}) → end ${(last.oiUsdClose / 1e9).toFixed(2)}B (${last.date})`);
  console.log(`  close max ${(maxRow.oiUsdClose / 1e9).toFixed(2)}B (${maxRow.date}), close min ${(minRow.oiUsdClose / 1e9).toFixed(2)}B (${minRow.date}), mean ${(mean / 1e9).toFixed(2)}B`);
  console.log(`  intraday max ${(maxAll.oiUsdMax / 1e9).toFixed(2)}B (${maxAll.date}), intraday min ${(minAll.oiUsdMin / 1e9).toFixed(2)}B (${minAll.date})`);
  fs.writeFileSync(`data/oi-${sym}.json`, JSON.stringify({ symbol: sym, source: "Binance Vision USDT-M daily metrics (15m OI)", from: START, to: END, daily: rows }, null, 2));
}

// графики: цена + OI, отметки глобального max и min
function svgFor(sym, priceMap) {
  const rows = all[sym];
  const W = 1200, H = 760, L = 80, R = 80, T = 50, P1H = 300, GAP = 60, P2H = 240;
  const tmin = Date.parse(rows[0].date + "T00:00:00Z"), tmax = Date.parse(rows[rows.length - 1].date + "T00:00:00Z");
  const x = d => L + (Date.parse(d + "T00:00:00Z") - tmin) / (tmax - tmin) * (W - L - R);
  const prices = rows.map(r => priceMap.get(r.date)).filter(v => Number.isFinite(v));
  const pmin = Math.min(...prices) * 0.95, pmax = Math.max(...prices) * 1.05;
  const yP = v => T + (pmax - v) / (pmax - pmin) * P1H;
  const ois = rows.map(r => r.oiUsdClose);
  const omin = Math.min(...ois) * 0.95, omax = Math.max(...ois) * 1.05;
  const yO = v => T + P1H + GAP + (omax - v) / (omax - omin) * P2H;
  const line = (pts, color, w = 1.4) => `<polyline fill="none" stroke="${color}" stroke-width="${w}" points="${pts.map(([xx, yy]) => xx.toFixed(1) + "," + yy.toFixed(1)).join(" ")}"/>`;
  const pPts = rows.filter(r => Number.isFinite(priceMap.get(r.date))).map(r => [x(r.date), yP(priceMap.get(r.date))]);
  const oPts = rows.map(r => [x(r.date), yO(r.oiUsdClose)]);
  const maxR = rows.reduce((a, b) => b.oiUsdClose > a.oiUsdClose ? b : a), minR = rows.reduce((a, b) => b.oiUsdClose < a.oiUsdClose ? b : a);
  const mark = (r, color, label, dy) => `<circle cx="${x(r.date).toFixed(1)}" cy="${yO(r.oiUsdClose).toFixed(1)}" r="5" fill="${color}"/><text x="${(x(r.date) + 8).toFixed(1)}" y="${(yO(r.oiUsdClose) + dy).toFixed(1)}" font-size="11" fill="${color}" font-weight="bold">${label}: ${(r.oiUsdClose / 1e9).toFixed(2)}B, ${r.date}</text>`;
  const yT = [0, 0.5, 1].map(f => { const v = pmin + f * (pmax - pmin); return `<line x1="${L}" y1="${yP(v).toFixed(1)}" x2="${W - R}" y2="${yP(v).toFixed(1)}" stroke="#eee"/><text x="${L - 8}" y="${(yP(v) + 4).toFixed(1)}" font-size="11" text-anchor="end">${v.toFixed(0)}</text>`; }).join("");
  const yT2 = [0, 0.5, 1].map(f => { const v = omin + f * (omax - omin); return `<line x1="${L}" y1="${yO(v).toFixed(1)}" x2="${W - R}" y2="${yO(v).toFixed(1)}" stroke="#eee"/><text x="${L - 8}" y="${(yO(v) + 4).toFixed(1)}" font-size="11" text-anchor="end">${(v / 1e9).toFixed(1)}B</text>`; }).join("");
  const xT = [0, 0.25, 0.5, 0.75, 1].map(f => { const t = tmin + f * (tmax - tmin); return `<text x="${x(new Date(t).toISOString().slice(0, 10)).toFixed(1)}" y="${T + P1H + GAP + P2H + 18}" font-size="10" text-anchor="middle">${new Date(t).toISOString().slice(0, 7)}</text>`; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="${L}" y="24" font-size="16" font-weight="bold">${sym}: цена и накопление (Open Interest) на Binance USDT-M futures, ${START} → ${END}</text>
<text x="${L}" y="42" font-size="11" fill="#555">Верх — цена (close, USDT, Binance spot); низ — Open Interest (USD, сумма открытых позиций); красная точка — глобальный max OI, зелёная — глобальный min OI</text>
<text x="${L}" y="${T + P1H + 22}" font-size="12" font-weight="bold">Цена, USDT</text>
${yT}${line(pPts, "#111", 1.3)}
<text x="${L}" y="${T + P1H + GAP + 14}" font-size="12" font-weight="bold">Open Interest, USD (млрд)</text>
${yT2}${line(oPts, "#1f77b4", 1.6)}${mark(maxR, "#e33", "MAX", 18)}${mark(minR, "#2a2", "MIN", -8)}${xT}
</svg>`;
}
for (const sym of SYMBOLS) {
  const k = JSON.parse(fs.readFileSync(`data/${sym}-1d-3y.json`, "utf8"));
  const pm = new Map(); for (const c of k.candles) pm.set(new Date(c[0]).toISOString().slice(0, 10), +c[4]);
  const file = `data/${sym.toLowerCase()}-oi-chart.svg`;
  fs.writeFileSync(file, svgFor(sym, pm));
  console.log("SVG:", file);
}
fs.writeFileSync("data/oi-stats.json", JSON.stringify({ generatedAt: new Date().toISOString(), stats: { BTCUSDT: all.BTCUSDT_stats, ETHUSDT: all.ETHUSDT_stats } }, null, 2));
console.log("JSON: data/oi-stats.json");
