#!/usr/bin/env node
// Пары ETH/BTC на перпетуалах: z-score ratio mean reversion (15m и 1h), funding, издержки.
import fs from "node:fs";
function loadBars(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  if (cs.length && j.fetchedAt && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
  return cs.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}
const eth15 = loadBars("data/eth-perp-15m-3y.json"), btc15 = loadBars("data/btc-perp-15m-3y.json");
const fEth = JSON.parse(fs.readFileSync("data/funding-eth-3y.json", "utf8")).rows;
const fBtc = JSON.parse(fs.readFileSync("data/funding-btc-3y.json", "utf8")).rows;
const btcMap = new Map(btc15.map(b => [b.t, b]));
let bars15 = []; for (const e of eth15) { const b = btcMap.get(e.t); if (b) bars15.push({ t: e.t, e: e.c, b: b.c }); }
function resample(bars, ms) {
  const m = new Map();
  for (const x of bars) { const k = Math.floor(x.t / ms) * ms; const g = m.get(k); if (!g) m.set(k, { t: k, e: x.e, b: x.b, n: 1 }); else { g.e = x.e; g.b = x.b; g.n++; } }
  let out = [...m.values()].sort((a, b) => a.t - b.t);
  const need = ms / 900000; if (out.length && out[out.length - 1].n < need) out = out.slice(0, -1);
  return out;
}
const fMap = new Map(); for (const [t, r] of fEth) fMap.set(t, [r, 0]); for (const [t, r] of fBtc) { const a = fMap.get(t) || [0, 0]; a[1] = r; fMap.set(t, a); }
const fEvents = [...fMap.entries()].sort((a, b) => a[0] - b[0]);
function zSeries(ratios, w) {
  const out = new Array(ratios.length).fill(0);
  for (let i = 0; i < ratios.length; i++) {
    const from = i - w + 1; if (from < 0) continue;
    let s = 0, s2 = 0; for (let j = from; j <= i; j++) { s += ratios[j]; s2 += ratios[j] * ratios[j]; }
    const m = s / w, v = Math.max(0, s2 / w - m * m); out[i] = v > 0 ? (ratios[i] - m) / Math.sqrt(v) : 0;
  }
  return out;
}
function sim(bars, intervalMs, w, zIn, zOut, fee, maxHoldBars) {
  const n = bars.length; const ratios = bars.map(x => Math.log(x.e / x.b));
  const z = zSeries(ratios, w);
  const N = 1000, C = 2000; // 2 ноги по $1000, капитал $2000
  let dir = 0, eqBase = C, cash = 0, feePaid = 0, fundNet = 0, trades = 0, wins = 0, tradeNet = 0, feesT = 0, fundT = 0;
  let peak = C, maxDD = 0, entryBar = 0, entry = null, fIdx = 0;
  let eqSeries = [];
  const byYear = {};
  const mark = (i) => dir === 0 ? C + cash : C + cash + (dir === 1 ? (q1 * (bars[i].e - entry.e) + q2 * (entry.b - bars[i].b)) : (q1 * (entry.e - bars[i].e) + q2 * (bars[i].b - entry.b)));
  let q1 = 0, q2 = 0;
  const open = (i, d) => {
    dir = d; entryBar = i; entry = { e: bars[i].e, b: bars[i].b }; q1 = N / entry.e; q2 = N / entry.b;
    const f = N * fee * 2; cash -= f; feePaid += f; feesT += f;
  };
  const close = (i) => {
    const ex = { e: bars[i].e, b: bars[i].b };
    const pnl = dir === 1 ? q1 * (ex.e - entry.e) + q2 * (entry.b - ex.b) : q1 * (entry.e - ex.e) + q2 * (ex.b - entry.b);
    const f = (q1 * ex.e + q2 * ex.b) * fee; cash += pnl - f; feePaid += f; feesT += f;
    tradeNet += pnl - f; trades++; if (pnl - f > 0) wins++;
    const y = new Date(bars[i].t).getUTCFullYear(); byYear[y] ??= { n: 0, net: 0 }; byYear[y].n++; byYear[y].net += pnl - f;
    dir = 0;
  };
  for (let i = w; i < n; i++) {
    const b = bars[i];
    while (fIdx < fEvents.length && fEvents[fIdx][0] <= b.t) {
      if (dir !== 0) {
        const [re, rb] = fEvents[fIdx][1];
        const f = dir === 1 ? (q1 * b.e * (-re) + q2 * b.b * (+rb)) : (q1 * b.e * (+re) + q2 * b.b * (-rb));
        cash += f; fundNet += f; fundT += f;
      }
      fIdx++;
    }
    const zi = z[i];
    if (dir === 0) {
      if (zi >= zIn) open(i, -1); // ratio high -> short ETH/long BTC
      else if (zi <= -zIn) open(i, 1); // ratio low -> long ETH/short BTC
    } else {
      const held = i - entryBar;
      if (Math.abs(zi) <= zOut || held >= maxHoldBars) close(i);
    }
    const eq = mark(i);
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak; if (dd > maxDD) maxDD = dd;
    eqSeries.push(eq);
  }
  if (dir !== 0) close(n - 1);
  const finalEq = C + cash;
  const netPct = (finalEq / C - 1) * 100;
  const years = (bars[n - 1].t - bars[0].t) / (365 * 86400000);
  const yearNet = {}; for (const [y, v] of Object.entries(byYear)) yearNet[y] = { n: v.n, netUsd: +v.net.toFixed(2) };
  return { w, zIn, zOut, fee, maxHoldBars, trades, winPct: trades ? +(wins / trades * 100).toFixed(1) : null, netPct: +netPct.toFixed(2), cagrPct: +(netPct / years).toFixed(2), maxDDpct: +(maxDD * 100).toFixed(2), feesUsd: +feesT.toFixed(2), fundingUsd: +fundT.toFixed(2), byYear: yearNet };
}
const out = { generatedAt: new Date().toISOString(), note: "ETH/BTC perp pair, z-score mean reversion; N=1000 per leg, C=2000; fees per side per leg (taker 0.05%, maker 0.02%); funding ETH/BTC real", results: {} };
for (const [tf, bars, intervalMs] of [["15m", bars15, 900000], ["1h", resample(bars15, 3600000), 3600000]]) {
  out.results[tf] = [];
  const windows = tf === "15m" ? [96, 480] : [24, 120];
  for (const w of windows) for (const zIn of [1.5, 2.0, 2.5]) for (const zOut of [0, 0.5]) {
    for (const fee of [0.0005, 0.0002]) {
      const r = sim(bars, intervalMs, w, zIn, zOut, fee, w * 5);
      out.results[tf].push(r);
    }
  }
  console.log("=== " + tf, "bars", bars.length);
  for (const [w, zIn, zOut, fee] of [[windows[0], 2.0, 0, 0.0005], [windows[0], 2.0, 0.5, 0.0005], [windows[1], 2.0, 0, 0.0005], [windows[1], 2.0, 0.5, 0.0005], [windows[0], 2.0, 0, 0.0002], [windows[1], 2.0, 0, 0.0002]]) {
    const rs = out.results[tf].filter(r => r.w === w && r.zIn === zIn && r.zOut === zOut && r.fee === fee);
    for (const r of rs) console.log(JSON.stringify({ w, zIn, zOut, fee }), "trades", r.trades, "win%", r.winPct, "net%", r.netPct, "cagr%", r.cagrPct, "DD%", r.maxDDpct, "fund$", r.fundingUsd, "fees$", r.feesUsd, "byYear", JSON.stringify(r.byYear));
  }
}
fs.writeFileSync("data/pairs-model-results.json", JSON.stringify(out, null, 2));
console.log("JSON: data/pairs-model-results.json");
