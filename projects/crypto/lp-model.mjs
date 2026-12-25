#!/usr/bin/env node
// LP/IL модель: 50/50 пул ETH/USDT (full-range constant product) + концентрированный диапазон, комиссии-свип.
import fs from "node:fs";
function loadBars(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  if (cs.length && j.fetchedAt && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
  return cs.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}
const bars = loadBars("data/eth-15m-3y.json");
const P0 = bars[0].c, PEnd = bars[bars.length - 1].c, C = 1000;
const years = (bars[bars.length - 1].t - bars[0].t) / (365 * 86400000);
const hodl = (P) => C * 0.5 * (1 + P / P0);
const hodlEnd = hodl(PEnd);
const out = { generatedAt: new Date().toISOString(), range: [new Date(bars[0].t).toISOString(), new Date(bars[bars.length - 1].t).toISOString()], P0, PEnd, years: +years.toFixed(3), C, hodlEndUsd: +hodlEnd.toFixed(2), hodlPct: +((hodlEnd / C - 1) * 100).toFixed(2), ilPct: null, fullRange: [], concentrated: [] };
// full-range LP: V_LP = C * sqrt(P/P0), fee APY f начисляется непрерывно на V
const il = (P) => { const lp = C * Math.sqrt(P / P0), hh = hodl(P); return { lp, hh, il: (lp / hh - 1) * 100 }; };
out.ilPct = +il(PEnd).il.toFixed(2);
for (const f of [0, 0.05, 0.10, 0.15, 0.20, 0.30, 0.50]) {
  let peak = C, maxDD = 0, minIL = 0, maxIL = 0;
  for (const b of bars) {
    const dt = (b.t - bars[0].t) / (365 * 86400000);
    const lp = C * Math.sqrt(b.c / P0) * Math.exp(f * dt);
    if (lp > peak) peak = lp;
    const dd = (peak - lp) / peak; if (dd > maxDD) maxDD = dd;
    const i = (Math.sqrt(b.c / P0) / (0.5 * (1 + b.c / P0)) - 1) * 100;
    if (i < minIL) minIL = i; if (i > maxIL) maxIL = i;
  }
  const finalLP = lpAt(f);
  function lpAt(fee) { const dt = (bars[bars.length - 1].t - bars[0].t) / (365 * 86400000); return C * Math.sqrt(PEnd / P0) * Math.exp(fee * dt); }
  out.fullRange.push({ feeApyPct: f * 100, finalUsd: +finalLP.toFixed(2), netPct: +((finalLP / C - 1) * 100).toFixed(2), vsHodlPct: +((finalLP / hodlEnd - 1) * 100).toFixed(2), maxDDpct: +(maxDD * 100).toFixed(2), ilEndPct: +il(PEnd).il.toFixed(2), ilMinPct: +minIL.toFixed(2), ilMaxPct: +maxIL.toFixed(2), hodlMaxDDPct: +(maxHodlDD() * 100).toFixed(2) });
  function maxHodlDD() { let pk = C, mx = 0; for (const b of bars) { const h = hodl(b.c); if (h > pk) pk = h; const dd = (pk - h) / pk; if (dd > mx) mx = dd; } return mx; }
  console.log("LP full feeAPY", f * 100, "final", +finalLP.toFixed(2), "net%", +((finalLP / C - 1) * 100).toFixed(2), "vsHodl%", +((finalLP / hodlEnd - 1) * 100).toFixed(2), "DD%", +(maxDD * 100).toFixed(2), "ILend", +il(PEnd).il.toFixed(2));
}
// concentrated CLMM range [P0(1-r), P0(1+r)]; value formula
function concValue(P, r) {
  const Pa = P0 * (1 - r), Pb = P0 * (1 + r);
  const sa = Math.sqrt(Pa), sb = Math.sqrt(Pb), sp = Math.sqrt(P);
  const costAtP0 = P0 * (1 / Math.sqrt(P0) - 1 / Math.sqrt(Pb)) + (Math.sqrt(P0) - Math.sqrt(Pa));
  const L = C / costAtP0;
  if (P <= Pa) { const x = L * (1 / Math.sqrt(Pa) - 1 / Math.sqrt(Pb)); return x * P; }
  if (P >= Pb) { const y = L * (Math.sqrt(Pb) - Math.sqrt(Pa)); return y; }
  return L * (2 * Math.sqrt(P) - P / Math.sqrt(Pb) - Math.sqrt(Pa));
}
for (const r of [0.05, 0.10, 0.20, 0.50, 1.0]) {
  let peak = C, maxDD = 0, exitBar = null; let inRange = true;
  for (const b of bars) { if (b.c < P0 * (1 - r) || b.c > P0 * (1 + r)) { if (inRange) { exitBar = b.t; inRange = false; } } const v = concValue(b.c, r); if (v > peak) peak = v; const dd = (peak - v) / peak; if (dd > maxDD) maxDD = dd; }
  const vEnd = concValue(PEnd, r);
  out.concentrated.push({ rangePct: r * 100, finalUsd: +vEnd.toFixed(2), netPct: +((vEnd / C - 1) * 100).toFixed(2), vsHodlPct: +((vEnd / hodlEnd - 1) * 100).toFixed(2), maxDDpct: +(maxDD * 100).toFixed(2), exitRangeAt: exitBar ? new Date(exitBar).toISOString() : null });
  console.log("LP conc ±", r * 100 + "%", "final", +vEnd.toFixed(2), "net%", +((vEnd / C - 1) * 100).toFixed(2), "vsHodl%", +((vEnd / hodlEnd - 1) * 100).toFixed(2), "DD%", +(maxDD * 100).toFixed(2), "exit", exitBar ? new Date(exitBar).toISOString() : null);
}
// DefiLlama snapshot (актуальные APY пулов)
try {
  const y = JSON.parse(fs.readFileSync("/tmp/yields.json", "utf8")); const arr = y.data || y;
  const pick = (chain, proj, sym) => arr.filter(p => String(p.chain).toLowerCase() === chain && p.project === proj && String(p.symbol).includes(sym)).sort((a, b) => b.tvlUsd - a.tvlUsd).slice(0, 3).map(p => ({ project: p.project, symbol: p.symbol, tvlUsd: Math.round(p.tvlUsd), apyPct: +(p.apy || 0).toFixed(2), apyBasePct: +(p.apyBase || 0).toFixed(2), apyRewardPct: +(p.apyReward || 0).toFixed(2), apyMean30dPct: p.apyMean30d == null ? null : +(p.apyMean30d).toFixed(2), ilRisk: p.ilRisk }));
  out.defillama = { note: "снимок 2026-12-23; APY не гарантия, прошлые доходности пулов не проверены", baseEthUsdc: pick("base", "uniswap-v3", "WETH-USDC"), basePancakeV3: pick("base", "pancakeswap-amm-v3", "WETH-USDC"), tonStonGram: pick("ton", "ston.fi", "GRAM"), tonTonco: pick("ton", "tonco-v1", "TSTON"), tonDedust: pick("ton", "dedust", "GRAM") };
} catch (e) { out.defillama = { error: String(e) }; }
fs.writeFileSync("data/lp-model-results.json", JSON.stringify(out, null, 2));
console.log("JSON: data/lp-model-results.json");
