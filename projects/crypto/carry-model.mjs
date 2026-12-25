#!/usr/bin/env node
// Кэрри-бот: спот лонг + перп шорт (дельта-нейтрально), сбор funding.
// Данные: spot 15m 3y, perp 15m 3y (Binance fapi), funding 8h 3y.
import fs from "node:fs";
function loadBars(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  if (cs.length && j.fetchedAt && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
  return cs.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function buildSeries(asset) {
  const spot = loadBars(asset === "btc" ? "data/btc-15m-3y.json" : "data/eth-15m-3y.json");
  const perp = loadBars(asset === "btc" ? "data/btc-perp-15m-3y.json" : "data/eth-perp-15m-3y.json");
  const pm = new Map(perp.map(b => [b.t, b]));
  const bars = [];
  for (const s of spot) { const p = pm.get(s.t); if (p) bars.push({ t: s.t, hs: s.h, ls: s.l, cs: s.c, hp: p.h, lp: p.l, cp: p.c }); }
  const funding = JSON.parse(fs.readFileSync(asset === "btc" ? "data/funding-btc-3y.json" : "data/funding-eth-3y.json", "utf8")).rows;
  return { bars, funding };
}
function annualizedMean(funding, count, lookback = 21) {
  const from = Math.max(0, count - lookback); let s = 0, c = 0;
  for (let i = from; i < count; i++) { s += funding[i][1]; c++; }
  return c ? (s / c) * 3 * 365 * 100 : 0;
}
function run(series, p) {
  const { N = 1000, marginFrac = 0.5, feeSpot = 0.00075, feePerp = 0.0005, mode = "always", thr = 5, exitThr = 0, lookback = 21, decisionEvery = 96 } = p;
  const bars = series.bars, funding = series.funding;
  const C = N * (1 + marginFrac);
  let cash = C; // вся сумма: при входе N уходит в спот, остаётся marginFrac*N как маржа
  let inPos = false, q = 0, entryPerp = 0, entrySp = 0;
  let feesPaid = 0, fundRecv = 0, switches = 0, timeIn = 0;
  let peak = C, maxDD = 0, minMarginRatio = Infinity, liq = false, liqT = null;
  let fIdx = 0, decIdx = 0;
  let basisSum = 0, basisN = 0, basisMaxAbs = 0;
  let lastDec = -1;
  const enter = (b) => {
    const fee = N * (feeSpot + feePerp);
    q = N / b.cs; entrySp = b.cs; entryPerp = b.cp;
    cash -= N + fee; feesPaid += fee; inPos = true; switches++;
  };
  const exit = (b) => {
    const exitFee = q * b.cs * feeSpot + q * b.cp * feePerp;
    cash += q * b.cs + q * (entryPerp - b.cp) - exitFee; feesPaid += exitFee;
    q = 0; entrySp = 0; entryPerp = 0; inPos = false; switches++;
  };
  if (mode === "always") enter(bars[0]);
  for (let bi = 1; bi < bars.length; bi++) {
    const b = bars[bi];
    // 1) funding события, наступившие к этому бару
    while (fIdx < funding.length && funding[fIdx][0] <= b.t) {
      if (inPos) { const inc = q * b.cp * funding[fIdx][1]; cash += inc; fundRecv += inc; }
      fIdx++;
    }
    // 2) решение раз в сутки (00:00 UTC) по funding строго до t
    if (b.t % 86400000 === 0 && decisionEvery && bi > 96) {
      while (decIdx < funding.length && funding[decIdx][0] < b.t) decIdx++;
      if (mode === "filter") {
        const ann = annualizedMean(funding, decIdx, lookback);
        if (!inPos && ann > thr) enter(b);
        else if (inPos && ann < exitThr) exit(b);
      }
    }
    // 3) ликвидация шорт-перпа (изолированная маржа) на экстремуме бара
    if (inPos) {
      const marginWorst = cash + q * (entryPerp - b.hp); // cash здесь = маржа после комиссий/funding
      const maint = 0.005 * q * b.hp;
      const ratio = marginWorst / maint;
      if (ratio < minMarginRatio) minMarginRatio = ratio;
      if (marginWorst <= maint) {
        // ликвидация перпа: маржа обнуляется, спот продаём по close
        cash = q * b.cs; // остаётся выручка от спота
        inPos = false; liq = true; liqT = b.t; q = 0; entryPerp = 0;
        break; // после ликвидации останавливаемся
      }
    }
    // 4) эквити и DD
    const eq = inPos ? (q * b.cs + cash + q * (entryPerp - b.cp)) : cash;
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak; if (dd > maxDD) maxDD = dd;
    if (inPos) timeIn++;
    const bas = b.cp / b.cs - 1; basisSum += bas; basisN++; if (Math.abs(bas) > basisMaxAbs) basisMaxAbs = Math.abs(bas);
  }
  if (inPos) exit(bars[bars.length - 1]);
  const finalEq = cash;
  const netPct = (finalEq / C - 1) * 100;
  const years = (bars[bars.length - 1].t - bars[0].t) / (365 * 86400000);
  return { p: { mode, marginFrac, thr: mode === "filter" ? thr : null, feeSpot, feePerp }, netPct: +netPct.toFixed(2), finalEqUsd: +finalEq.toFixed(2), cagrSimplePct: +(netPct / years).toFixed(2), maxDDpct: +(maxDD * 100).toFixed(2), switches, fundingRecvUsd: +fundRecv.toFixed(2), feesUsd: +feesPaid.toFixed(2), timeInPct: +(timeIn / (bars.length - 1) * 100).toFixed(1), liq, liqT: liqT ? new Date(liqT).toISOString() : null, minMarginRatio: Number.isFinite(minMarginRatio) ? +minMarginRatio.toFixed(2) : null, avgBasisPct: +(basisSum / basisN * 100).toFixed(4), maxAbsBasisPct: +(basisMaxAbs * 100).toFixed(3), C };
}
const out = { generatedAt: new Date().toISOString(), note: "spot long + perp short, delta-neutral; marginFrac = доля M от N (маржа под шорт); C = N+M; fees: spot 0.075% taker (BNB) / perp 0.05%; CEX ликвидация изолированной маржи > maint 0.5%", assets: {} };
for (const asset of ["eth", "btc"]) {
  const series = buildSeries(asset);
  const tests = [];
  for (const marginFrac of [2.0, 1.5, 1.0, 0.5, 0.3]) tests.push({ mode: "always", marginFrac, feeSpot: 0.00075, feePerp: 0.0005 });
  for (const marginFrac of [2.0, 1.5, 1.0]) for (const thr of [3, 5, 8]) tests.push({ mode: "filter", marginFrac, thr, feeSpot: 0.00075, feePerp: 0.0005 });
  tests.push({ mode: "always", marginFrac: 0.5, feeSpot: 0.0002, feePerp: 0.0002 });
  tests.push({ mode: "filter", marginFrac: 0.5, thr: 5, feeSpot: 0.0002, feePerp: 0.0002 });
  out.assets[asset] = { bars: series.bars.length, results: [] };
  for (const t of tests) { const r = run(series, t); out.assets[asset].results.push(r); console.log(asset, JSON.stringify(t), "=> net%", r.netPct, "cagr%", r.cagrSimplePct, "DD%", r.maxDDpct, "switches", r.switches, "fund$", r.fundingRecvUsd, "fees$", r.feesUsd, "time%", r.timeInPct, "liq", r.liq, r.liqT, "minMaint", r.minMarginRatio, "basis%", r.avgBasisPct); }
}
fs.writeFileSync("data/carry-model-results.json", JSON.stringify(out, null, 2));
console.log("JSON: data/carry-model-results.json");
