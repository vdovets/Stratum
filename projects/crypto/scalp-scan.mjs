#!/usr/bin/env node
// scalp-scan.mjs — проверка скальпинг-предсказуемости ETHUSDT на тиковых данных.
// Данные: Binance data.binance.vision daily aggTrades (spot и USDT-M futures) за 2026-12-20/21,
//         файлы в data/scalp/*.zip. Из сделок строятся 1-секундные бары:
//         signed volume (агрессор-покупатель +q, агрессор-продавец −q), цена close, объём, число сделок.
// Признак: order flow imbalance OFI_w = (Σ signed volume)/(Σ volume) за последние w секунд.
// Метка: знак будущей доходности от входа (через 1 секунду после сигнала — латентность) до выхода через h секунд.
// Метрики: корреляция OFI→доходность, hit rate, средние ходы, PnL на сделку до/после издержек
//          (spot taker 0.10%/сторона, futures taker 0.05%, futures maker 0.02%), порог безубыточности.
// Ограничения: нет исторического стакана/спреда (берём спред-прокси 0.01% и комиссии), исполнение по
// цене сделки (не по очереди лимитки), нет влияния размера и проскальзывания; PnL — на сделку, не портфель.
// Запуск: node scalp-scan.mjs [SYMBOL] [даты через запятую], например: node scalp-scan.mjs BTCUSDT 2026-12-20,2026-12-21

import fs from "node:fs";
import zlib from "node:zlib";

const FEE = { spotTaker: 0.001, futTaker: 0.0005, futMaker: 0.0002, spread: 0.0001 };
const SYMBOL = process.argv[2] || "ETHUSDT";
const DATES = (process.argv[3] || "2026-12-20,2026-12-21").split(",").map(s => s.trim());
const files = [];
for (const date of DATES) for (const kind of ["spot", "futures"]) {
  const suffix = SYMBOL === "ETHUSDT" ? "" : `-${SYMBOL}`;
  files.push([`${kind}-${date}${suffix}`, kind, date]);
}
function zipUrl(kind, date) {
  const m = kind === "spot" ? "spot" : "futures/um";
  return `https://data.binance.vision/data/${m}/daily/aggTrades/${SYMBOL}/${SYMBOL}-aggTrades-${date}.zip`;
}
async function ensureFile(file, kind, date) {
  const p = `data/scalp/${file}.zip`;
  if (fs.existsSync(p)) return;
  console.log(`Скачиваю ${SYMBOL} ${kind} ${date} ...`);
  const res = await fetch(zipUrl(kind, date));
  if (!res.ok) throw new Error(`HTTP ${res.status} ${zipUrl(kind, date)}`);
  fs.writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  console.log(`  готово: ${p} ${(fs.statSync(p).size / 1e6).toFixed(1)} МБ`);
}

function unzipFirstEntry(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= 0; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; } }
  if (e < 0) throw new Error("no eocd");
  const total = buf.readUInt16LE(e + 10);
  let off = e + (buf.readUInt32LE(e + 16) - e) ; // offset of central dir is stored relative to archive start
  // проще: читаем offset напрямую
  const cdOff = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cdOff + 10);
  const csize = buf.readUInt32LE(cdOff + 20);
  const nl = buf.readUInt16LE(cdOff + 28), el = buf.readUInt16LE(cdOff + 30);
  const loff = buf.readUInt32LE(cdOff + 42);
  const name = buf.toString("utf8", cdOff + 46, cdOff + 46 + nl);
  const lnl = buf.readUInt16LE(loff + 26), lel = buf.readUInt16LE(loff + 28);
  const ds = loff + 30 + lnl + lel;
  const comp = buf.slice(ds, ds + csize);
  return { name, data: (method === 8 ? zlib.inflateRawSync(comp) : comp).toString("utf8") };
}

function parseDataset(file, kind) {
  const { data } = unzipFirstEntry(fs.readFileSync(`data/scalp/${file}.zip`));
  const lines = data.split("\n");
  const rows = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (!line || line[0] === "a") continue; // header
    const c = line.split(",");
    if (kind === "spot") {
      if (c.length < 8) continue;
      // aggId, price, qty, first, last, time_us, is_buyer_maker, is_best_match
      const price = +c[1], qty = +c[2], tMs = Number(c[5]) / 1000, m = c[6] === "True";
      rows.push([tMs, price, qty, m]);
    } else {
      if (c.length < 7) continue;
      // aggId, price, qty, first, last, time_ms, is_buyer_maker
      const price = +c[1], qty = +c[2], tMs = Number(c[5]), m = c[6] === "true";
      rows.push([tMs, price, qty, m]);
    }
  }
  if (!rows.length) throw new Error("no rows " + file);
  const t0 = Math.floor(rows[0][0] / 1000) * 1000, t1 = Math.floor(rows[rows.length - 1][0] / 1000) * 1000;
  const n = Math.floor((t1 - t0) / 1000) + 1;
  const close = new Float64Array(n), open = new Float64Array(n), signed = new Float64Array(n), vol = new Float64Array(n), cnt = new Float64Array(n);
  open.fill(NaN); close.fill(NaN);
  for (const [tMs, price, qty, maker] of rows) {
    const i = Math.floor(tMs / 1000) - t0 / 1000;
    if (open[i] !== open[i]) open[i] = price;
    close[i] = price;
    if (maker) signed[i] -= qty; else signed[i] += qty;
    vol[i] += qty; cnt[i]++;
  }
  // заполняем пропуски цены (последняя известная), объём 0
  let last = rows[0][1];
  for (let i = 0; i < n; i++) {
    if (close[i] !== close[i]) close[i] = last; else last = close[i];
    if (open[i] !== open[i]) open[i] = close[i];
  }
  return { n, t0, rows: rows.length, close, open, signed, vol, cnt };
}

function analyze(name, kind, d, w, h) {
  const { n, close, signed, vol } = d;
  const ps = new Float64Array(n + 1), pv = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { ps[i + 1] = ps[i] + signed[i]; pv[i + 1] = pv[i] + vol[i]; }
  const feeTaker = kind === "spot" ? FEE.spotTaker : FEE.futTaker;
  const feeMaker = kind === "spot" ? FEE.spotTaker : FEE.futMaker;
  const cTaker = 2 * feeTaker + FEE.spread, cMaker = 2 * feeMaker + FEE.spread;
  // корреляция/хит на всех секундах (сигнал в i, вход в i+1 — латентность 1с, выход в i+1+h)
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, m = 0, hit = 0, nz = 0, absSum = 0;
  const minI = Math.max(w, 1);
  for (let i = minI; i + 1 + h < n; i++) {
    const sgn = signed.slice ? 0 : 0;
    const s = ps[i + 1] - ps[i + 1 - w], v = pv[i + 1] - pv[i + 1 - w];
    if (v <= 0) continue;
    const ofi = s / v;
    const ret = Math.log(close[i + 1 + h] / close[i + 1]);
    sx += ofi; sy += ret; sxx += ofi * ofi; syy += ret * ret; sxy += ofi * ret; m++;
    if (ofi !== 0 && ret !== 0) { nz++; if (Math.sign(ofi) === Math.sign(ret)) hit++; }
    absSum += Math.abs(ret);
  }
  const cov = sxy / m - (sx / m) * (sy / m);
  const corr = cov / Math.sqrt(Math.max(1e-30, (sxx / m - (sx / m) ** 2) * (syy / m - (sy / m) ** 2)));
  const hitRate = hit / nz, meanAbs = absSum / m;
  let trades = 0, nzT = 0, hitT = 0, gross = 0, netTaker = 0, netMaker = 0, sumAbsT = 0;
  // PnL на сделку (непересекающиеся сигналы каждые h секунд, только при |OFI|>0.1)
  const thr = 0.1;
  for (let i = Math.max(w, 1); i + 1 + h < n; i += h) {
    const s = ps[i + 1] - ps[i + 1 - w], v = pv[i + 1] - pv[i + 1 - w];
    if (v <= 0) continue;
    const ofi = s / v;
    const pos = ofi > thr ? 1 : ofi < -thr ? -1 : 0;
    if (!pos) continue;
    const ret = Math.log(close[i + 1 + h] / close[i + 1]);
    trades++; if (ret !== 0) { nzT++; if (pos === Math.sign(ret)) hitT++; }
    gross += pos * ret; netTaker += pos * ret - cTaker; netMaker += pos * ret - cMaker; sumAbsT += Math.abs(ret);
  }
  const muT = trades ? sumAbsT / trades : 0;
  return {
    dataset: name, kind, w, h, m, corr: +corr.toFixed(4), hitRate: +(hitRate * 100).toFixed(2), meanAbsPct: +(meanAbs * 100).toFixed(4),
    trades, hitTrades: nzT ? +(hitT / nzT * 100).toFixed(2) : null,
    grossAvgPct: trades ? +(gross / trades * 100).toFixed(4) : null,
    netTakerAvgPct: trades ? +(netTaker / trades * 100).toFixed(4) : null,
    netMakerAvgPct: trades ? +(netMaker / trades * 100).toFixed(4) : null,
    breakevenHitTakerPct: +((0.5 + cTaker / (2 * Math.max(1e-12, muT))) * 100).toFixed(1),
    costsPct: { taker: +(cTaker * 100).toFixed(3), maker: +(cMaker * 100).toFixed(3) },
  };
}

const out = [];
for (const [file, kind, date] of files) {
  await ensureFile(file, kind, date);
  const d = parseDataset(file, kind);
  console.log(`\n=== ${file} (${kind}): сделок ${d.rows}, секунд ${d.n}, диапазон ${new Date(d.t0).toISOString()} + ${(d.n / 3600).toFixed(1)}ч`);
  for (const w of [5, 15, 60]) for (const h of [1, 5, 15, 60]) {
    const r = analyze(file, kind, d, w, h);
    out.push(r);
    console.log(`w=${String(w).padStart(2)}s h=${String(h).padStart(2)}s | corr ${String(r.corr).padStart(6)} | hit ${String(r.hitRate).padStart(5)}% | средний ход ${r.meanAbsPct}% | сделки ${String(r.trades).padStart(7)} hitT ${String(r.hitTrades).padStart(5)}% | gross ${String(r.grossAvgPct).padStart(7)}% | net taker ${String(r.netTakerAvgPct).padStart(7)}% net maker ${String(r.netMakerAvgPct).padStart(7)}% | порог taker ${r.breakevenHitTakerPct}%`);
  }
}
const outPath = SYMBOL === "ETHUSDT" ? "data/scalp-results.json" : `data/scalp-results-${SYMBOL}.json`;
fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), symbol: SYMBOL, dates: DATES, fee: FEE, results: out }, null, 2));
console.log(`\nJSON: ${outPath}`);
