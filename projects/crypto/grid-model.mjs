#!/usr/bin/env node
// Моделирование хедж-грид систем на ETH 15m за 3 года (2023-12..2026-12) + funding ETHUSDT.
// S1: статичный хедж long+short равным номиналом (только издержки).
// S2: хедж-мартингейл «к точке безубыточности»: пара long+short, добавки в убывающую сторону на шагах d,
//     TP за точкой безубыточности (tp), плечо L, комиссия, funding, ликвидация при equity <= maintenance.
// S3: классический грид (спот/перп-механика ячеек): buy на уровне j, sell на j+1; спот с базовым запасом.
// S4: симметричный перп-грид (лонг- и шорт-лестницы одновременно), плечо L, funding, ликвидация.
import fs from "node:fs";

const ASSET = process.argv[2] || "eth";
function loadBars(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  if (cs.length && j.fetchedAt && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
  return cs.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}
const bars = loadBars(ASSET === "btc" ? "data/btc-15m-3y.json" : "data/eth-15m-3y.json");
const funding = JSON.parse(fs.readFileSync(ASSET === "btc" ? "data/funding-btc-3y.json" : "data/funding-eth-3y.json", "utf8")).rows;
console.log("bars", bars.length, new Date(bars[0].t).toISOString().slice(0, 10), "..", new Date(bars[bars.length - 1].t).toISOString().slice(0, 10), "| funding", funding.length);
const out = { generatedAt: new Date().toISOString(), bars: bars.length, range: [new Date(bars[0].t).toISOString(), new Date(bars[bars.length - 1].t).toISOString()], S1: {}, S2: [], S3: [], S4: [] };

// ---------- S1: статичный хедж ----------
{
  const P0 = bars[0].c, P1 = bars[bars.length - 1].c;
  const N = 1000; // номинал каждого плеча, USD
  const cost = (fee) => ({ feeOpenClosePct: +(4 * fee * 100).toFixed(4), usdOnFullCycle: +(4 * fee * N).toFixed(2) });
  // funding по паре равен 0 (long платит r, short получает r на том же номинале)
  out.S1 = {
    notionalPerLegUsd: N, P0, P1, longHoldPct: +((P1 / P0 - 1) * 100).toFixed(2),
    maker2bp: cost(0.0002), taker5bp: cost(0.0005),
    fundingNetPct: 0, fundingExplanation: "long платит funding, short получает тот же funding на тот же номинал -> 0 (в одной монете)",
    note: "Доходности нет: сумма P&L long+short = 0; остаются комиссии на вход и выход (4 ноги) + риск ликвидации убыточной ноги в isolated, если плечо L и движение > 1/L.",
    isolatedLiquidationMovePct: { L2: 50, L5: 20, L10: 10, L20: 5, L50: 2 },
  };
}

// ---------- общий симулятор клеточного грида ----------
function simGrid(p) {
  const { d, K, fee, through, C, L, kind, d0 } = p;
  const P0 = bars[0].c;
  const q = kind === "spot" ? (0.5 * C) / (K * P0) : (C * L) / (K * P0);
  let pos = kind === "spot" ? K * q : 0;
  let cash = kind === "spot" ? 0.5 * C : C;
  const pendingBuy = new Set(), pendingSell = new Set();
  for (let j = -K; j <= -1; j++) pendingBuy.add(j);
  for (let j = 1; j <= K; j++) pendingSell.add(j);
  const priceAt = (j) => P0 * (1 + j * d);
  let fills = 0, feesUsd = 0, fundUsd = 0, fIdx = 0;
  let peak = C, maxDD = 0, minEq = C, maxPos = 0, maxNotional = 0, liq = false, liqBar = -1, liqPrice = null;
  let roundTrips = 0;
  const buyFills = () => { let c = 0; for (const j of [...pendingBuy]) { if (bars[bi].l <= priceAt(j) * (1 - through)) { /*fill*/ } } return c; };
  for (let bi = 1; bi < bars.length && !liq; bi++) {
    const bar = bars[bi];
    // funding по открытой позиции (перп)
    if (kind === "perp") {
      while (fIdx < funding.length && funding[fIdx][0] <= bar.t) {
        const rate = funding[fIdx][1];
        cash -= pos * bar.c * rate; fundUsd += pos * bar.c * rate; fIdx++;
      }
    }
    const buys = [...pendingBuy], sells = [...pendingSell];
    const tryBuy = (j) => {
      if (!pendingBuy.has(j)) return;
      if (bar.l > priceAt(j) * (1 - through)) return;
      const P = priceAt(j), cost = q * P, f = cost * fee;
      if (kind === "spot" && cash < cost + f) return;
      cash -= cost + f; pos += q; feesUsd += f; fills++; pendingBuy.delete(j); pendingSell.add(j + 1);
    };
    const trySell = (j) => {
      if (!pendingSell.has(j)) return;
      if (bar.h < priceAt(j) * (1 + through)) return;
      const P = priceAt(j), f = q * P * fee;
      cash += q * P - f; pos -= q; feesUsd += f; fills++; pendingSell.delete(j); pendingBuy.add(j - 1); roundTrips++;
    };
    // порядок внутри бара: по направлению свечи
    const up = bar.c >= bar.o;
    const bSorted = buys.sort((a, b) => b - a); // ближайшие сверху вниз
    const sSorted = sells.sort((a, b) => a - b); // ближайшие снизу вверх
    if (up) { for (const j of bSorted) tryBuy(j); for (const j of sSorted) trySell(j); }
    else { for (const j of sSorted) trySell(j); for (const j of bSorted) tryBuy(j); }
    // equity и ликвидация на экстремуме бара
    let worstP = pos >= 0 ? bar.l : bar.h;
    let worstEq = cash + pos * worstP;
    if (kind === "perp" && pos !== 0) {
      const maint = 0.005 * Math.abs(pos) * worstP;
      if (worstEq <= maint) { liq = true; liqBar = bi; liqPrice = worstP; cash = Math.max(0, worstEq); pos = 0; }
    }
    if (liq) break;
    const eq = cash + pos * bar.c;
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak;
    if (dd > maxDD) maxDD = dd;
    if (eq < minEq) minEq = eq;
    if (Math.abs(pos) > maxPos) maxPos = Math.abs(pos);
    const no = Math.abs(pos) * bar.c; if (no > maxNotional) maxNotional = no;
  }
  // если не ликвидированы — закрываем позицию по последнему close
  let finalEq;
  if (liq) finalEq = Math.max(0, cash);
  else { const Pc = bars[bars.length - 1].c; finalEq = cash + pos * Pc - (kind === "spot" ? 0 : 0); }
  const finalNetPct = ((finalEq / C) - 1) * 100;
  const buyHoldPct = ((bars[bars.length - 1].c / P0) - 1) * 100;
  return { p, P0, q, finalEqUsd: +finalEq.toFixed(2), netPct: +finalNetPct.toFixed(2), buyHoldPct: +buyHoldPct.toFixed(2), feesUsd: +feesUsd.toFixed(2), fundingUsd: +fundUsd.toFixed(2), fills, roundTrips, maxDDpct: +(maxDD * 100).toFixed(2), minEqUsd: +minEq.toFixed(2), maxPosUnits: +maxPos.toFixed(4), maxNotionalUsd: +maxNotional.toFixed(2), liq, liqBar, liqPrice: liqPrice == null ? null : +liqPrice.toFixed(2) };
}

// ---------- S2: хедж-мартингейл к безубыточности ----------
function runHedgeMartingale(p) {
  const { d, m, tp, L, Kmax } = p; const fee = p.fee ?? 0.0005; const feeEntry = p.feeEntry ?? fee, feeAdd = p.feeAdd ?? fee, feeClose = p.feeClose ?? fee;
  const C = 1000, N = C * L / 2; // номинал каждого плеча на входе
  const cycles = [];
  let st = null, fIdx = 0;
  const openCycle = (P0, startBar) => ({ P0, startBar, branch: 0, Q: 0, avg: 0, adds: 0, nextK: 1, addUsd: 0, fees: 2 * N * feeEntry, funding: 0 });
  let nextBarToOpen = 1;
  st = openCycle(bars[0].c, 1);
  for (let bi = 1; bi < bars.length; bi++) {
    const bar = bars[bi];
    // funding
    while (fIdx < funding.length && funding[fIdx][0] <= bar.t) {
      if (st && st.branch !== 0 && st.Q > 0) st.funding += (st.branch === 1 ? +1 : -1) * st.Q * bar.c * funding[fIdx][1];
      fIdx++;
    }
    if (!st) st = openCycle(bars[bi].c, bi);
    const s = st, hi = bar.h, lo = bar.l, cl = bar.c;
    let done = false, reason = null, pnl = 0, closeFee = 0;
    // выбор ветви
    if (s.branch === 0) {
      const upL = s.P0 * (1 + d), dnL = s.P0 * (1 - d);
      const touchedUp = hi >= upL, touchedDn = lo <= dnL;
      if (touchedUp || touchedDn) s.branch = (touchedUp && touchedDn) ? (cl >= bar.o ? 1 : -1) : (touchedUp ? 1 : -1);
    }
    if (s.branch !== 0) {
      // добавки на уровнях k=1..Kmax
      if (s.branch === 1) {
        while (s.nextK <= Kmax && hi >= s.P0 * (1 + s.nextK * d)) {
          const P = s.P0 * (1 + s.nextK * d), k = s.nextK; const size = N * (m === 2 ? Math.pow(2, k - 1) : 1);
          const q = size / P; s.avg = (s.avg * s.Q + q * P) / (s.Q + q); s.Q += q; s.adds++; s.addUsd += size; s.fees += size * feeAdd; s.nextK++;
        }
      } else {
        while (s.nextK <= Kmax && lo <= s.P0 * (1 - s.nextK * d)) {
          const P = s.P0 * (1 - s.nextK * d), k = s.nextK; const size = N * (m === 2 ? Math.pow(2, k - 1) : 1);
          const q = size / P; s.avg = (s.avg * s.Q + q * P) / (s.Q + q); s.Q += q; s.adds++; s.addUsd += size; s.fees += size * fee; s.nextK++;
        }
      }
      // проверка ликвидации на экстремуме
      const Pext = s.branch === 1 ? hi : lo;
      const lossExt = s.branch === 1 ? s.Q * (Pext - s.avg) : s.Q * (s.avg - Pext);
      const eqExt = C - lossExt - s.fees - s.funding;
      const notional = 2 * N + s.addUsd;
      const maint = 0.005 * notional;
      if (s.Q > 0 && eqExt <= maint) { done = true; reason = "liq"; pnl = -C; }
      // TP
      if (!done) {
        if (s.branch === 1) {
          const tpP = s.avg * (1 - tp);
          if (lo <= tpP) { done = true; reason = tp === 0 ? "breakeven" : "tp"; pnl = s.Q * (s.avg - tpP); }
        } else {
          const tpP = s.avg * (1 + tp);
          if (hi >= tpP) { done = true; reason = tp === 0 ? "breakeven" : "tp"; pnl = s.Q * (tpP - s.avg); }
        }
      }
      if (done) {
        if (reason !== "liq") closeFee = (2 * N + s.addUsd) * feeClose;
        const net = reason === "liq" ? -C : pnl - s.fees - s.funding - closeFee;
        cycles.push({ t: bars[bi].t, net: +net.toFixed(2), reason, adds: s.adds, maxAdds: s.adds, durBars: bi - s.startBar + 1, branch: s.branch, fees: +s.fees.toFixed(2) + (reason === "liq" ? 0 : +closeFee.toFixed(2)), funding: +s.funding.toFixed(2), pnl: +pnl.toFixed(2) });
        st = null;
      }
    }
    if (!st && bi + 1 < bars.length) {
      // новый цикл открываем со следующего бара по его close
      st = openCycle(bars[bi + 1].c, bi + 1);
    }
  }
  if (st && st.branch !== 0 && st.Q > 0) {
    const cl = bars[bars.length - 1].c;
    const pnl = st.branch === 1 ? st.Q * (st.avg - cl) : st.Q * (cl - st.avg);
    const closeFee = (2 * N + st.addUsd) * feeClose;
    cycles.push({ net: +(pnl - st.fees - st.funding - closeFee).toFixed(2), reason: "end", adds: st.adds, durBars: bars.length - st.startBar, branch: st.branch, fees: +(st.fees + closeFee).toFixed(2), funding: +st.funding.toFixed(2), pnl: +pnl.toFixed(2) });
  }
  const totalNet = cycles.reduce((s, c) => s + c.net, 0);
  const reasons = {}; for (const c of cycles) reasons[c.reason] = (reasons[c.reason] || 0) + 1;
  const fees = cycles.reduce((s, c) => s + c.fees, 0), fund = cycles.reduce((s, c) => s + c.funding, 0);
  const wins = cycles.filter(c => c.net > 0).length;
  const maxAdds = cycles.reduce((s, c) => Math.max(s, c.adds), 0);
  const avgAdds = cycles.length ? cycles.reduce((s, c) => s + c.adds, 0) / cycles.length : 0;
  let eq = C, ruinCycle = null, ruinT = null; for (let k = 0; k < cycles.length; k++) { eq += cycles[k].net; if (eq <= 0 && ruinCycle === null) { ruinCycle = k + 1; ruinT = cycles[k].t; } }
  return { ruinCycle, ruinT: ruinT ? new Date(ruinT).toISOString() : null, p, cycles: cycles.length, totalNetUsd: +totalNet.toFixed(2), netPct: +((totalNet / C) * 100).toFixed(2), finalEqUsd: +(C + totalNet).toFixed(2), winRatePct: cycles.length ? +(wins * cycles.length ? wins / cycles.length * 100 : 0).toFixed(2) : null, reasons, feesUsd: +fees.toFixed(2), fundingUsd: +fund.toFixed(2), avgAdds: +avgAdds.toFixed(2), maxAdds, sample: cycles.slice(0, 5) };
}

// ---------- запуск ----------
out.S1.computed = true;
// S2
const s2sets = [
  { name: "d1_tp0.2_m2_L5_taker", d: 0.01, m: 2, tp: 0.002, L: 5, fee: 0.0005, Kmax: 8 },
  { name: "d1_tp0.2_m1_L5_taker", d: 0.01, m: 1, tp: 0.002, L: 5, fee: 0.0005, Kmax: 8 },
  { name: "d2_tp0.2_m2_L5_taker", d: 0.02, m: 2, tp: 0.002, L: 5, fee: 0.0005, Kmax: 8 },
  { name: "d1_tp0.2_m2_L10_taker", d: 0.01, m: 2, tp: 0.002, L: 10, fee: 0.0005, Kmax: 8 },
  { name: "d1_tp0_m2_L5_taker(breakeven-only)", d: 0.01, m: 2, tp: 0, L: 5, fee: 0.0005, Kmax: 8 },
  { name: "d1_tp0.2_m2_L5_maker_all", d: 0.01, m: 2, tp: 0.002, L: 5, fee: 0.0002, Kmax: 8 },
  { name: "d1_tp0.2_m2_L5_realistic(taker entry+close,maker add)", d: 0.01, m: 2, tp: 0.002, L: 5, feeEntry: 0.0005, feeAdd: 0.0002, feeClose: 0.0005, Kmax: 8 },
  { name: "d2_tp0.2_m2_L5_realistic", d: 0.02, m: 2, tp: 0.002, L: 5, feeEntry: 0.0005, feeAdd: 0.0002, feeClose: 0.0005, Kmax: 8 },
  { name: "d1_tp0.2_m2_L10_realistic", d: 0.01, m: 2, tp: 0.002, L: 10, feeEntry: 0.0005, feeAdd: 0.0002, feeClose: 0.0005, Kmax: 8 },
];
for (const s of s2sets) { const r = runHedgeMartingale(s); out.S2.push(r); console.log("S2", s.name, "cycles", r.cycles, "net%", r.netPct, "win%", r.winRatePct, "reasons", JSON.stringify(r.reasons), "fees", r.feesUsd, "fund", r.fundingUsd); }

// S3 spot grid
for (const d of [0.005, 0.01, 0.02, 0.03]) for (const fee of [0.001, 0.0002]) {
  const p = { name: `spot_d${d * 100}_fee${fee * 100}_through2bp`, kind: "spot", d, K: 10, fee, through: 0.0002, C: 1000 };
  const r = simGrid(p); out.S3.push(r); console.log("S3", p.name, "net%", r.netPct, "bh%", r.buyHoldPct, "fills", r.fills, "fees", r.feesUsd, "maxDD%", r.maxDDpct, "minEq", r.minEqUsd);
}

// S4 perp symmetric grid
for (const d of [0.005, 0.01, 0.02]) for (const L of [1, 3, 5, 10]) {
  const p = { name: `perp_d${d * 100}_L${L}_fee2bp_through2bp`, kind: "perp", d, K: 10, fee: 0.0002, through: 0.0002, C: 1000, L };
  const r = simGrid(p); out.S4.push(r); console.log("S4", p.name, "net%", r.netPct, "bh%", r.buyHoldPct, "fills", r.fills, "fees", r.feesUsd, "fund", r.fundingUsd, "maxDD%", r.maxDDpct, "liq", r.liq, r.liqBar);
}

fs.writeFileSync(ASSET === "btc" ? "data/grid-model-results-btc.json" : "data/grid-model-results-eth.json", JSON.stringify(out, null, 2));
console.log("JSON saved for asset " + ASSET);
