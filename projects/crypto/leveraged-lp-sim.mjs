#!/usr/bin/env node
// Leveraged LP via lending: collateral <> borrowed asset <> 50/50 LP in crypto/USD pool, wide price band.
// A: collateral USD (USDC), borrow crypto (ETH/BTC), swap part to USD, LP.  Net overlay = LP - crypto debt (short-biased).
// B: collateral crypto (ETH/BTC), borrow USD (USDC), swap part to crypto, LP. Net overlay = LP - USD debt (long-biased).
// Model: capital $50,000, band width in dollars (e.g. $500/$1000), parametric fee/borrow APYs.
// Scenario / historical-window stress test, not a live forecast.
import fs from "node:fs";

export const CAPITAL = 50000;
const DAY = 86400000;
const YEAR = 365 * DAY;

export const DEFAULTS = {
  capitalUsd: CAPITAL,
  ltv: 0.5,
  rangeLo: 0.5, // fallback relative band
  rangeHi: 2.0,
  feeApy: 0.10, // on LP value while price is inside the band
  borrowCryptoApy: 0.02,
  borrowUsdApy: 0.05,
  ltStable: 0.85,
  ltCrypto: 0.80,
  penalty: 0.05,
  swapFee: 0.0005,
};

// ---------- LP position (Uniswap v3 style) ----------
// lo/hi are multiplicatively relative to P0: Pa = P0*lo, Pb = P0*hi. null/null => full range.
export function makeLp(P0, V0, lo, hi) {
  if (lo == null || hi == null) {
    const L = V0 / (2 * Math.sqrt(P0));
    const x0 = L / Math.sqrt(P0);
    const y0 = L * Math.sqrt(P0);
    return {
      full: true, P0, V0, L, Pa: 0, Pb: Infinity, x0, y0,
      value: (P) => 2 * L * Math.sqrt(P),
      tokens: (P) => ({ x: L / Math.sqrt(P), y: L * Math.sqrt(P) }),
      inRange: () => true,
      xValueFrac: 0.5,
      yValueFrac: 0.5,
    };
  }
  const Pa = P0 * lo, Pb = P0 * hi;
  const sa = Math.sqrt(Pa), sb = Math.sqrt(Pb), s0 = Math.sqrt(P0);
  const costAtP0 = (1 / s0 - 1 / sb) * P0 + (s0 - sa);
  const L = V0 / costAtP0;
  const tokens = (P) => {
    if (P <= Pa) return { x: L * (1 / sa - 1 / sb), y: 0 };
    if (P >= Pb) return { x: 0, y: L * (sb - sa) };
    const s = Math.sqrt(P);
    return { x: L * (1 / s - 1 / sb), y: L * (s - sa) };
  };
  const value = (P) => { const t = tokens(P); return t.x * P + t.y; };
  const t0 = tokens(P0);
  return {
    full: false, P0, V0, L, Pa, Pb, x0: t0.x, y0: t0.y,
    value, tokens,
    inRange: (P) => P >= Pa && P <= Pb,
    xValueFrac: (t0.x * P0) / V0,
    yValueFrac: t0.y / V0,
  };
}

// Resolve relative lo/hi from absolute dollar width around P0.
// rangeUsd  = full band width (Pa = P0 - w/2, Pb = P0 + w/2)
// rangeHalfUsd = half band width (Pa = P0 - h, Pb = P0 + h)
function resolveRange(o, P0) {
  let lo = o.rangeLo, hi = o.rangeHi;
  if (o.rangeHalfUsd != null) {
    const r = o.rangeHalfUsd / P0;
    lo = 1 - r; hi = 1 + r;
  } else if (o.rangeUsd != null) {
    const r = o.rangeUsd / (2 * P0);
    lo = 1 - r; hi = 1 + r;
  }
  if (lo != null && (!(lo > 0) || !(hi > lo))) throw new Error(`bad range for P0=${P0}: lo=${lo} hi=${hi}`);
  return { lo, hi };
}

// ---------- Single simulation ----------
// bars: [{t,h,l,c}] sorted by t; entry at bars[0].c.
export function simulate(bars, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const strat = o.strategy; // "A" | "B"
  if (strat !== "A" && strat !== "B") throw new Error("strategy must be A or B");
  const C0 = o.capitalUsd;
  const P0 = bars[0].c;
  const debtVal0 = o.ltv * C0;
  const { lo, hi } = resolveRange(o, P0);

  // initial LP composition & swap fee on the part that has to be swapped
  const probe = makeLp(P0, debtVal0, lo, hi);
  const swapFraction = strat === "A" ? probe.yValueFrac : probe.xValueFrac;
  const entryCost = o.swapFee * debtVal0 * swapFraction;
  const V0 = debtVal0 - entryCost;
  const lp = makeLp(P0, V0, lo, hi);
  const halfPct = lo == null ? null : +(((hi - lo) / 2) * 100).toFixed(2);

  // debt in borrowed currency
  const debtUnits0 = strat === "A" ? debtVal0 / P0 : debtVal0; // crypto units for A, USD for B
  const collUnits = strat === "B" ? C0 / P0 : C0; // crypto units for B, USD for A
  const debtAt = (tYears) => debtUnits0 * Math.exp((strat === "A" ? o.borrowCryptoApy : o.borrowUsdApy) * tYears);

  let scale = 1; // fee compounding multiplier on LP value
  let feesUsd = 0;
  let inRangeMs = 0;
  let firstExitDays = null;
  let peak = C0;
  let maxDD = 0;
  let liquidated = false;
  let liqT = null, liqPrice = null, liqReason = null;
  let prevP = P0;
  let finalEquity = null, finalP = null;
  let exited = false;

  const equityAt = (P, tYears) => {
    const lpVal = scale * lp.value(P);
    const debt = debtAt(tYears);
    if (strat === "A") {
      return { equity: C0 + lpVal - debt * P, lpVal, debtValue: debt * P };
    }
    return { equity: collUnits * P + lpVal - debt, lpVal, debtValue: debt };
  };

  // equity at liquidation: liquidator seizes collateral with bonus, LP stays ours (not collateral)
  const liqEquityAt = (P, tYears) => {
    const lpVal = scale * lp.value(P);
    const debtValue = strat === "A" ? debtAt(tYears) * P : debtAt(tYears);
    const collateralValue = strat === "A" ? C0 : collUnits * P;
    const take = Math.min(collateralValue, debtValue * (1 + o.penalty));
    const debtRepaid = take / (1 + o.penalty);
    const remainingCollateral = collateralValue - take;
    const remainingDebt = debtValue - debtRepaid;
    // if collateral is not enough to cover full debt, the rest of debt is paid from LP at liquidation valuation
    const equity = remainingCollateral + lpVal - remainingDebt;
    return Math.max(0, equity); // owner can walk away, no negative equity
  };

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const dt = (b.t - bars[i - 1].t) / YEAR;
    const tYears = (b.t - bars[0].t) / YEAR;

    if (dt > 0 && lp.inRange(prevP)) {
      inRangeMs += dt * YEAR;
      const growth = Math.exp(o.feeApy * dt) - 1;
      feesUsd += scale * lp.value(prevP) * growth;
      scale *= 1 + growth;
    }
    if (firstExitDays == null && !lp.inRange(b.c)) {
      firstExitDays = +(tYears * 365).toFixed(1);
    }

    // liquidation check with intrabar extremes (exact threshold price)
    if (strat === "A") {
      // collateral USD, debt crypto: price rising is dangerous
      const liqPriceNow = (C0 * o.ltStable) / debtAt(tYears);
      if (b.h >= liqPriceNow) {
        liquidated = true; liqT = b.t; liqPrice = liqPriceNow; liqReason = "price up";
        finalEquity = liqEquityAt(liqPriceNow, tYears);
        finalP = liqPriceNow;
        break;
      }
    } else {
      // collateral crypto, debt USD: price falling is dangerous
      const liqPriceNow = (debtAt(tYears) * P0) / (C0 * o.ltCrypto);
      if (b.l <= liqPriceNow) {
        liquidated = true; liqT = b.t; liqPrice = liqPriceNow; liqReason = "price down";
        finalEquity = liqEquityAt(liqPriceNow, tYears);
        finalP = liqPriceNow;
        break;
      }
    }

    const { equity } = equityAt(b.c, tYears);
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? (peak - equity) / peak : 0;
    if (dd > maxDD) maxDD = dd;
    prevP = b.c;
  }

  const tEnd = liquidated ? (liqT - bars[0].t) / YEAR : (bars[bars.length - 1].t - bars[0].t) / YEAR;
  const PEnd = liquidated ? finalP : bars[bars.length - 1].c;

  if (!liquidated) {
    const { equity } = equityAt(PEnd, tEnd);
    finalEquity = equity;
  }

  const debtValueEnd = strat === "A" ? debtAt(tEnd) * PEnd : debtAt(tEnd);
  const lpValRaw = lp.value(PEnd);
  const lpValWithFees = scale * lpValRaw;
  const ilPct = (lp.x0 * PEnd + lp.y0) > 0 ? (lpValRaw / (lp.x0 * PEnd + lp.y0) - 1) * 100 : 0;
  const interestUsd = strat === "A"
    ? (debtAt(tEnd) - debtUnits0) * PEnd
    : (debtAt(tEnd) - debtUnits0);
  const collateralValue = strat === "A" ? C0 : collUnits * PEnd;
  const overlayPnlUsd = lpValWithFees - debtValueEnd; // LP (incl fees) minus debt; independent of collateral

  return {
    strategy: strat,
    capitalUsd: C0,
    rangeHalfPct: halfPct,
    priceChangePct: +((PEnd / P0 - 1) * 100).toFixed(2),
    finalEquity: +finalEquity.toFixed(2),
    netPct: +((finalEquity / C0 - 1) * 100).toFixed(2),
    liquidated,
    liqT: liqT == null ? null : new Date(liqT).toISOString(),
    liqPrice: liqPrice == null ? null : +liqPrice.toFixed(4),
    liqReason,
    feesUsd: +feesUsd.toFixed(2),
    interestUsd: +interestUsd.toFixed(2),
    ilPct: +ilPct.toFixed(2),
    maxDDPct: +(maxDD * 100).toFixed(2),
    lpValueUsd: +lpValWithFees.toFixed(2),
    debtValueUsd: +debtValueEnd.toFixed(2),
    collateralValueUsd: +collateralValue.toFixed(2),
    overlayPnlUsd: +overlayPnlUsd.toFixed(2),
    overlayPnlPct: +((overlayPnlUsd / C0) * 100).toFixed(2),
    pEnd: +PEnd.toFixed(4),
    days: +(tEnd * 365).toFixed(1),
    inRangeDays: +(inRangeMs / DAY).toFixed(1),
    firstExitDays,
  };
}

// ---------- Data ----------
export function load15m(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  const fetched = j.fetchedAt ? Date.parse(j.fetchedAt) : Infinity;
  if (cs.length && fetched && cs[cs.length - 1][0] + 900000 > fetched) cs = cs.slice(0, -1);
  return cs.map((r) => ({ t: r[0], h: +r[2], l: +r[3], c: +r[4] }));
}

export function resampleHourly(bars) {
  const out = [];
  let cur = null;
  for (const b of bars) {
    const key = Math.floor(b.t / 3600000);
    if (!cur || cur.key !== key) {
      if (cur) out.push({ t: cur.key * 3600000, h: cur.h, l: cur.l, c: cur.c });
      cur = { key, h: b.h, l: b.l, c: b.c };
    } else {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
    }
  }
  if (cur) out.push({ t: cur.key * 3600000, h: cur.h, l: cur.l, c: cur.c });
  return out;
}

// ---------- Synthetic paths: "market goes one way then the other" ----------
export function makePath(P0, legs) {
  // legs: [{to: <multiplier of P0 at leg end>, days: n}]
  let cur = P0, t = 0;
  const bars = [{ t: 0, h: P0, l: P0, c: P0 }];
  for (const leg of legs) {
    const target = P0 * leg.to;
    const r = Math.pow(target / cur, 1 / leg.days);
    for (let d = 1; d <= leg.days; d++) {
      const prev = cur;
      cur = prev * r;
      bars.push({ t: t + d * DAY, h: Math.max(prev, cur), l: Math.min(prev, cur), c: cur });
    }
    t += leg.days * DAY;
  }
  return bars;
}

export const SCENARIOS = [
  { id: "up5_back", title: "+5% → назад", legs: [{ to: 1.05, days: 30 }, { to: 1, days: 30 }] },
  { id: "down5_back", title: "−5% → назад", legs: [{ to: 0.95, days: 30 }, { to: 1, days: 30 }] },
  { id: "up10_back", title: "+10% → назад", legs: [{ to: 1.10, days: 30 }, { to: 1, days: 30 }] },
  { id: "down10_back", title: "−10% → назад", legs: [{ to: 0.90, days: 30 }, { to: 1, days: 30 }] },
  { id: "up20_back", title: "+20% → назад", legs: [{ to: 1.20, days: 30 }, { to: 1, days: 30 }] },
  { id: "down20_back", title: "−20% → назад", legs: [{ to: 0.80, days: 30 }, { to: 1, days: 30 }] },
  { id: "up30_back", title: "+30% → назад", legs: [{ to: 1.3, days: 30 }, { to: 1, days: 30 }] },
  { id: "down30_back", title: "−30% → назад", legs: [{ to: 0.7, days: 30 }, { to: 1, days: 30 }] },
  { id: "up50_back", title: "+50% → назад", legs: [{ to: 1.5, days: 45 }, { to: 1, days: 45 }] },
  { id: "down50_back", title: "−50% → назад", legs: [{ to: 0.5, days: 45 }, { to: 1, days: 45 }] },
  { id: "pump2x_dump", title: "+100% → −75% (0.5)", legs: [{ to: 2, days: 45 }, { to: 0.5, days: 45 }] },
  { id: "dump50_pump2x", title: "−50% → +100%", legs: [{ to: 0.5, days: 45 }, { to: 2, days: 45 }] },
];

// ---------- Historical rolling windows ----------
function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function aggregate(results) {
  const nets = results.map((r) => r.netPct).sort((a, b) => a - b);
  const dds = results.map((r) => r.maxDDPct);
  const liq = results.filter((r) => r.liquidated).length;
  const cap = results[0]?.capitalUsd ?? CAPITAL;
  const inR = results.filter((r) => r.inRangeDays != null).map((r) => r.inRangeDays);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  return {
    n: results.length,
    liquidatedPct: +((liq / (results.length || 1)) * 100).toFixed(1),
    meanNetPct: +mean(results.map((r) => r.netPct)).toFixed(2),
    medianNetPct: +quantile(nets, 0.5).toFixed(2),
    p10NetPct: +quantile(nets, 0.1).toFixed(2),
    p90NetPct: +quantile(nets, 0.9).toFixed(2),
    minNetPct: +quantile(nets, 0).toFixed(2),
    maxNetPct: +quantile(nets, 1).toFixed(2),
    meanMaxDDPct: +mean(dds).toFixed(1),
    meanFeesUsd: +mean(results.map((r) => r.feesUsd)).toFixed(2),
    meanInterestUsd: +mean(results.map((r) => r.interestUsd)).toFixed(2),
    meanOverlayPnlUsd: +mean(results.map((r) => r.overlayPnlUsd)).toFixed(2),
    meanNetUsd: +mean(results.map((r) => r.finalEquity - cap)).toFixed(2),
    meanInRangeDays: inR.length ? +mean(inR).toFixed(1) : null,
  };
}

export function windowBacktest(bars, { windowDays, stepDays = 7, startTs, endTs, opts }) {
  const out = [];
  const ms = windowDays * DAY;
  const step = stepDays * DAY;
  let idx = 0;
  for (let start = startTs; start + ms <= endTs; start += step) {
    while (idx < bars.length && bars[idx].t < start) idx++;
    if (idx >= bars.length) break;
    const i0 = idx;
    let i1 = i0;
    while (i1 + 1 < bars.length && bars[i1 + 1].t <= start + ms) i1++;
    if (i1 <= i0) continue;
    const slice = bars.slice(i0, i1 + 1);
    const P0 = slice[0].c, PEnd = slice[slice.length - 1].c;
    for (const strategy of ["A", "B"]) {
      const r = simulate(slice, { ...opts, strategy });
      out.push({
        ...r, start: new Date(start).toISOString(), windowDays,
        holdCryptoPct: +((PEnd / P0 - 1) * 100).toFixed(2),
      });
    }
  }
  return out;
}

// How long does a position sit in a $ width band after entry (first exit, capped at maxDays)?
export function stayStats(bars, { rangeUsd, maxDays = 365, stepDays = 7 }) {
  const durations = [];
  const halfPcts = [];
  const maxMs = maxDays * DAY;
  let idx = 0;
  for (let start = bars[0].t; start + maxMs <= bars[bars.length - 1].t; start += stepDays * DAY) {
    while (idx < bars.length && bars[idx].t < start) idx++;
    if (idx >= bars.length) break;
    const P0 = bars[idx].c;
    const Pa = P0 - rangeUsd / 2, Pb = P0 + rangeUsd / 2;
    halfPcts.push((rangeUsd / 2 / P0) * 100);
    let exitT = null;
    for (let j = idx + 1; j < bars.length && bars[j].t <= start + maxMs; j++) {
      if (bars[j].h >= Pb || bars[j].l <= Pa) { exitT = bars[j].t; break; }
    }
    durations.push(exitT == null ? maxDays : (exitT - start) / DAY);
  }
  const sorted = [...durations].sort((a, b) => a - b);
  const mean = durations.reduce((s, x) => s + x, 0) / (durations.length || 1);
  return {
    n: durations.length,
    medianDays: +quantile(sorted, 0.5).toFixed(1),
    meanDays: +mean.toFixed(1),
    p10Days: +quantile(sorted, 0.1).toFixed(1),
    p90Days: +quantile(sorted, 0.9).toFixed(1),
    stillIn30Pct: +((durations.filter((d) => d >= 30).length / (durations.length || 1)) * 100).toFixed(1),
    stillIn90Pct: +((durations.filter((d) => d >= 90).length / (durations.length || 1)) * 100).toFixed(1),
    stillIn365Pct: +((durations.filter((d) => d >= 365).length / (durations.length || 1)) * 100).toFixed(1),
    meanHalfPct: +(halfPcts.reduce((s, x) => s + x, 0) / (halfPcts.length || 1)).toFixed(2),
  };
}

// ---------- Main ----------
function fmt(x, n = 2) { return x == null ? "—" : Number(x).toFixed(n); }

function main() {
  const t0 = Date.now();
  const assets = {
    ETH: resampleHourly(load15m("data/eth-15m-3y.json")),
    BTC: resampleHourly(load15m("data/btc-15m-3y.json")),
  };
  const baseOpts = { ...DEFAULTS };
  const widthVariants = [
    { id: "w500", rangeUsd: 500, title: "полная ширина $500 (±$250)" },
    { id: "w1000", rangeUsd: 1000, title: "полная ширина $1000 (±$500)" },
    { id: "w2000", rangeUsd: 2000, title: "полная ширина $2000 (±$1000)" },
  ];

  const out = {
    generatedAt: new Date().toISOString(),
    assumptions: {
      capitalUsd: CAPITAL,
      ...DEFAULTS,
      note: "Модель допущений, не бэктест реального протокола. LP-позиция НЕ залог: при ликвидации забирается только залог, LP остаётся у владельца. Комиссии LP начисляются на стоимость LP, пока цена в диапазоне. APY пула/займа — параметры, а не история. Ширина диапазона — в долларах цены вокруг точки входа (rangeUsd — полная ширина); если имелась в виду полуширина $500/$1000, это варианты w1000/w2000.",
      entrySwapNote: "комиссия свапа при входе (0.05% на обмениваемую часть займа); комиссия выхода и газ не включены",
    },
    synthetic: [],
    historical: {},
    stay: {},
    sensitivity: {},
    liquidationLevels: {},
  };

  // 1) synthetic scenarios (ETH/BTC anchored at current-ish prices; $ band width is absolute)
  const P0s = { ETH: 1500, BTC: 45000 };
  for (const [asset, p0] of Object.entries(P0s)) {
    for (const wv of widthVariants) {
      for (const sc of SCENARIOS) {
        const bars = makePath(p0, sc.legs);
        for (const strategy of ["A", "B"]) {
          const r = simulate(bars, { ...baseOpts, rangeUsd: wv.rangeUsd, strategy });
          out.synthetic.push({ asset, width: wv.id, widthTitle: wv.title, scenario: sc.id, title: sc.title, ...r });
        }
      }
    }
  }

  // 2) historical rolling windows (1h bars) by width
  for (const [asset, bars] of Object.entries(assets)) {
    out.historical[asset] = {};
    out.stay[asset] = {};
    const startTs = bars[0].t;
    const endTs = bars[bars.length - 1].t;
    for (const wv of widthVariants) {
      out.historical[asset][wv.id] = {};
      out.stay[asset][wv.id] = stayStats(bars, { rangeUsd: wv.rangeUsd });
      for (const w of [30, 90, 365]) {
        const runs = windowBacktest(bars, { windowDays: w, stepDays: 7, startTs, endTs, opts: { ...baseOpts, rangeUsd: wv.rangeUsd } });
        const byStrategy = {};
        for (const strategy of ["A", "B"]) {
          const res = runs.filter((r) => r.strategy === strategy);
          byStrategy[strategy] = aggregate(res);
        }
        byStrategy.holdCryptoMeanPct = +(runs.filter((r) => r.strategy === "A").reduce((s, r) => s + r.holdCryptoPct, 0) / (runs.length / 2 || 1)).toFixed(2);
        out.historical[asset][wv.id][`${w}d`] = byStrategy;
      }
    }
  }

  // 3) sensitivity (ETH, w500/w1000)
  const ethBars = SCENARIOS.map((sc) => ({ sc, bars: makePath(P0s.ETH, sc.legs) }));
  const sens = { ltv: [], feeApy: [], borrowCryptoApy: [], borrowUsdApy: [] };
  for (const ltv of [0.3, 0.5, 0.7]) {
    for (const widthUsd of [500, 1000]) {
      for (const scId of ["up20_back", "down20_back", "up50_back", "down50_back", "pump2x_dump"]) {
        const sc = ethBars.find((x) => x.sc.id === scId);
        for (const strategy of ["A", "B"]) {
          const r = simulate(sc.bars, { ...baseOpts, rangeUsd: widthUsd, ltv, strategy });
          sens.ltv.push({ ltv, widthUsd, scenario: scId, strategy, netPct: r.netPct, netUsd: +(r.finalEquity - CAPITAL).toFixed(2), liquidated: r.liquidated, liqPrice: r.liqPrice });
        }
      }
    }
  }
  for (const feeApy of [0, 0.05, 0.10, 0.20, 0.30, 0.50]) {
    const sc = ethBars.find((x) => x.sc.id === "up10_back");
    for (const strategy of ["A", "B"]) {
      const r = simulate(sc.bars, { ...baseOpts, rangeUsd: 500, feeApy, strategy });
      sens.feeApy.push({ feeApyPct: feeApy * 100, widthUsd: 500, scenario: "up10_back", strategy, netPct: r.netPct, netUsd: +(r.finalEquity - CAPITAL).toFixed(2), feesUsd: r.feesUsd, liquidated: r.liquidated });
    }
  }
  for (const borrowCryptoApy of [0, 0.02, 0.05, 0.10]) {
    const sc = ethBars.find((x) => x.sc.id === "up10_back");
    const r = simulate(sc.bars, { ...baseOpts, rangeUsd: 500, borrowCryptoApy, strategy: "A" });
    sens.borrowCryptoApy.push({ borrowCryptoApyPct: borrowCryptoApy * 100, strategy: "A", netPct: r.netPct, netUsd: +(r.finalEquity - CAPITAL).toFixed(2), interestUsd: r.interestUsd });
  }
  for (const borrowUsdApy of [0, 0.05, 0.10, 0.15]) {
    const sc = ethBars.find((x) => x.sc.id === "up10_back");
    const r = simulate(sc.bars, { ...baseOpts, rangeUsd: 500, borrowUsdApy, strategy: "B" });
    sens.borrowUsdApy.push({ borrowUsdApyPct: borrowUsdApy * 100, strategy: "B", netPct: r.netPct, netUsd: +(r.finalEquity - CAPITAL).toFixed(2), interestUsd: r.interestUsd });
  }
  out.sensitivity = sens;

  // 4) analytic liquidation thresholds vs LTV
  for (const [asset] of Object.entries(P0s)) {
    out.liquidationLevels[asset] = [0.3, 0.4, 0.5, 0.6, 0.7].map((ltv) => ({
      ltvPct: ltv * 100,
      A_liqUpPct: +((DEFAULTS.ltStable / ltv - 1) * 100).toFixed(1),
      B_liqDownPct: +((1 - ltv / DEFAULTS.ltCrypto) * 100).toFixed(1),
    }));
  }

  fs.writeFileSync("data/leveraged-lp-50k-results.json", JSON.stringify(out, null, 2));

  // ---- console summary ----
  console.log(`=== Синтетика: ETH P0=$1500, капитал $${CAPITAL}, LTV 50%, fee 10%/год, ставки 2%/5% ===`);
  for (const wv of widthVariants.slice(0, 2)) {
    console.log(`--- ${wv.title} ---`);
    for (const scId of ["up10_back", "down10_back", "up20_back", "down20_back", "up50_back", "down50_back", "pump2x_dump"]) {
      for (const strategy of ["A", "B"]) {
        const r = out.synthetic.find((x) => x.asset === "ETH" && x.width === wv.id && x.scenario === scId && x.strategy === strategy);
        console.log(`${scId.padEnd(14)} ${strategy} eq=$${fmt(r.finalEquity, 0)} net=${fmt(r.netPct)}% ($${fmt(r.finalEquity - CAPITAL, 0)}) liq=${r.liquidated ? "ДА @" + fmt(r.liqPrice) : "нет"} fees=$${fmt(r.feesUsd, 0)} int=$${fmt(r.interestUsd, 0)} inRange=${fmt(r.inRangeDays, 0)}д`);
      }
    }
  }
  console.log("\n=== Время в диапазоне (первый выход, 1h-бары, шаг 7д) ===");
  for (const asset of ["ETH", "BTC"]) {
    for (const wv of widthVariants) {
      const s = out.stay[asset][wv.id];
      console.log(`${asset} ${wv.id}: медиана ${fmt(s.medianDays, 1)}д, среднее ${fmt(s.meanDays, 1)}д, p10=${fmt(s.p10Days, 1)} p90=${fmt(s.p90Days, 1)}; ≥30д ${fmt(s.stillIn30Pct, 1)}%, ≥90д ${fmt(s.stillIn90Pct, 1)}%, ≥365д ${fmt(s.stillIn365Pct, 1)}%; полуширина ~${fmt(s.meanHalfPct)}%`);
    }
  }
  console.log("\n=== История: 1h-окна, net% (среднее/медиана), ликвидации ===");
  for (const asset of ["ETH", "BTC"]) {
    for (const wv of widthVariants.slice(0, 2)) {
      for (const w of ["30d", "90d", "365d"]) {
        const h = out.historical[asset][wv.id][w];
        console.log(`${asset} ${wv.id} ${w}: A mean=${fmt(h.A.meanNetPct)}% med=${fmt(h.A.medianNetPct)}% ($${fmt(h.A.meanNetUsd, 0)}) liq=${fmt(h.A.liquidatedPct, 1)}% inRange=${fmt(h.A.meanInRangeDays, 0)}д | B mean=${fmt(h.B.meanNetPct)}% med=${fmt(h.B.medianNetPct)}% ($${fmt(h.B.meanNetUsd, 0)}) liq=${fmt(h.B.liquidatedPct, 1)}% | holdCrypto=${fmt(h.holdCryptoMeanPct)}%`);
      }
    }
  }
  console.log("\n=== Порог ликвидации от LTV ===");
  for (const row of out.liquidationLevels.ETH) console.log(`LTV ${row.ltvPct}%: A ликв. при росте +${row.A_liqUpPct}% | B ликв. при падении −${row.B_liqDownPct}%`);
  console.log(`\nJSON: data/leveraged-lp-50k-results.json (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
