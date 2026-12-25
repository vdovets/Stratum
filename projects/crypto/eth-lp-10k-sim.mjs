#!/usr/bin/env node
// Unlevered LP: $10,000 in ETH/USDC, price band $1,000 wide (±$500) around entry.
// Entry "now" at live Binance ETH price (fallback: last data close), no collateral, no debt.
// Fees are a parametric APY on LP value while price is inside the band; IL is exact Uniswap v3 math.
import fs from "node:fs";
import { makeLp, makePath, load15m, resampleHourly, SCENARIOS } from "./leveraged-lp-sim.mjs";

const DAY = 86400000;
const YEAR = 365 * DAY;
const CAPITAL = 10000;
const BAND_USD = 1000;
const FEES = [0.10, 0.20, 0.30, 0.45, 0.50];
const BASE_FEE = 0.45; // Base WETH/USDC 0.05% pool estimate today: ~45–52% APY on this wide band

const flat = (P0, days) => {
  const bars = [{ t: 0, h: P0, l: P0, c: P0 }];
  for (let d = 1; d <= days; d++) bars.push({ t: d * DAY, h: P0, l: P0, c: P0 });
  return bars;
};

export const NOW_SCENARIOS = [
  { id: "flat30", title: "цена стоит 30д", bars: (P0) => flat(P0, 30) },
  { id: "flat90", title: "цена стоит 90д", bars: (P0) => flat(P0, 90) },
  ...SCENARIOS.map((s) => ({ id: s.id, title: s.title, bars: (P0) => makePath(P0, s.legs) })),
  { id: "up40_back", title: "+40% → назад", bars: (P0) => makePath(P0, [{ to: 1.4, days: 30 }, { to: 1, days: 30 }]) },
  { id: "down40_back", title: "−40% → назад", bars: (P0) => makePath(P0, [{ to: 0.6, days: 30 }, { to: 1, days: 30 }]) },
  { id: "hold_up10", title: "+10% и остаётся (30д)", bars: (P0) => makePath(P0, [{ to: 1.1, days: 30 }]) },
  { id: "hold_down10", title: "−10% и остаётся (30д)", bars: (P0) => makePath(P0, [{ to: 0.9, days: 30 }]) },
  { id: "hold_up20", title: "+20% и остаётся (30д)", bars: (P0) => makePath(P0, [{ to: 1.2, days: 30 }]) },
  { id: "hold_down20", title: "−20% и остаётся (30д)", bars: (P0) => makePath(P0, [{ to: 0.8, days: 30 }]) },
];

export function simulateLp(bars, options = {}) {
  const o = { capitalUsd: CAPITAL, rangeUsd: BAND_USD, feeApy: BASE_FEE, swapFee: 0.0005, ...options };
  const P0 = bars[0].c;
  const lo = 1 - o.rangeUsd / (2 * P0);
  const hi = 1 + o.rangeUsd / (2 * P0);
  if (!(lo > 0) || !(hi > lo)) throw new Error(`bad band ${o.rangeUsd} at P0=${P0}`);

  // entry from all-cash: buy the ETH leg, pay swap fee on it; the rest stays USDC
  const probe = makeLp(P0, o.capitalUsd, lo, hi);
  const xValFrac = probe.xValueFrac;
  const V0 = o.capitalUsd / (1 + o.swapFee * xValFrac);
  const entryCost = o.capitalUsd - V0;
  const lp = makeLp(P0, V0, lo, hi);

  let scale = 1, feesUsd = 0, inRangeMs = 0, firstExitDays = null;
  let peak = o.capitalUsd, maxDD = 0, prevP = P0;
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
    if (firstExitDays == null && !lp.inRange(b.c)) firstExitDays = +(tYears * 365).toFixed(1);
    const eq = scale * lp.value(b.c);
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? (peak - eq) / peak : 0;
    if (dd > maxDD) maxDD = dd;
    prevP = b.c;
  }
  const PEnd = bars[bars.length - 1].c;
  const days = (bars[bars.length - 1].t - bars[0].t) / DAY;
  const lpValRaw = lp.value(PEnd);
  const holdTokens = lp.x0 * PEnd + lp.y0;
  const finalEquity = scale * lpValRaw;
  const hodlEth = o.capitalUsd * (PEnd / P0);
  const hodl50 = (o.capitalUsd / 2) * (1 + PEnd / P0);

  return {
    p0: +P0.toFixed(4),
    pEnd: +PEnd.toFixed(4),
    pa: +(P0 * lo).toFixed(4),
    pb: +(P0 * hi).toFixed(4),
    rangeHalfPct: +(((hi - lo) / 2) * 100).toFixed(2),
    capitalUsd: o.capitalUsd,
    rangeUsd: o.rangeUsd,
    feeApyPct: +(o.feeApy * 100).toFixed(1),
    xValueFrac: +xValFrac.toFixed(4),
    ethAmount: +(lp.x0).toFixed(6),
    usdAmount: +(lp.y0).toFixed(2),
    entryCostUsd: +entryCost.toFixed(2),
    priceChangePct: +((PEnd / P0 - 1) * 100).toFixed(2),
    finalEquity: +finalEquity.toFixed(2),
    netPct: +((finalEquity / o.capitalUsd - 1) * 100).toFixed(2),
    netUsd: +(finalEquity - o.capitalUsd).toFixed(2),
    feesUsd: +feesUsd.toFixed(2),
    ilPct: holdTokens > 0 ? +((lpValRaw / holdTokens - 1) * 100).toFixed(2) : 0,
    lpValueUsd: +finalEquity.toFixed(2),
    holdTokensUsd: +holdTokens.toFixed(2),
    holdTokensNetPct: +((holdTokens / o.capitalUsd - 1) * 100).toFixed(2),
    hodlEthUsd: +hodlEth.toFixed(2),
    hodlEthNetPct: +((hodlEth / o.capitalUsd - 1) * 100).toFixed(2),
    hodl50Usd: +hodl50.toFixed(2),
    hodl50NetPct: +((hodl50 / o.capitalUsd - 1) * 100).toFixed(2),
    maxDDPct: +(maxDD * 100).toFixed(2),
    days: +days.toFixed(1),
    inRangeDays: +(inRangeMs / DAY).toFixed(1),
    firstExitDays,
  };
}

function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function aggregateLp(results) {
  const nets = results.map((r) => r.netPct).sort((a, b) => a - b);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  return {
    n: results.length,
    meanNetPct: +mean(results.map((r) => r.netPct)).toFixed(2),
    medianNetPct: +quantile(nets, 0.5).toFixed(2),
    p10NetPct: +quantile(nets, 0.1).toFixed(2),
    p90NetPct: +quantile(nets, 0.9).toFixed(2),
    meanNetUsd: +mean(results.map((r) => r.netUsd)).toFixed(2),
    meanFeesUsd: +mean(results.map((r) => r.feesUsd)).toFixed(2),
    meanIlPct: +mean(results.map((r) => r.ilPct)).toFixed(2),
    meanMaxDDPct: +mean(results.map((r) => r.maxDDPct)).toFixed(1),
    meanInRangeDays: +mean(results.map((r) => r.inRangeDays)).toFixed(1),
    meanHoldTokensNetPct: +mean(results.map((r) => r.holdTokensNetPct)).toFixed(2),
    meanHoldEthNetPct: +mean(results.map((r) => r.hodlEthNetPct)).toFixed(2),
  };
}

function windowBacktestLp(bars, { windowDays, stepDays = 7, startTs, endTs, opts, filterStartPrice }) {
  const out = [];
  const ms = windowDays * DAY;
  let idx = 0;
  for (let start = startTs; start + ms <= endTs; start += stepDays * DAY) {
    while (idx < bars.length && bars[idx].t < start) idx++;
    if (idx >= bars.length) break;
    const i0 = idx;
    let i1 = i0;
    while (i1 + 1 < bars.length && bars[i1 + 1].t <= start + ms) i1++;
    if (i1 <= i0) continue;
    const slice = bars.slice(i0, i1 + 1);
    if (filterStartPrice && !filterStartPrice(slice[0].c)) continue;
    const r = simulateLp(slice, opts);
    out.push({ ...r, start: new Date(start).toISOString(), windowDays });
  }
  return out;
}

function stayStats(bars, rangeUsd, maxDays = 365, stepDays = 7) {
  const durations = [], half = [];
  const maxMs = maxDays * DAY;
  let idx = 0;
  for (let start = bars[0].t; start + maxMs <= bars[bars.length - 1].t; start += stepDays * DAY) {
    while (idx < bars.length && bars[idx].t < start) idx++;
    if (idx >= bars.length) break;
    const P0 = bars[idx].c;
    const Pa = P0 - rangeUsd / 2, Pb = P0 + rangeUsd / 2;
    half.push((rangeUsd / 2 / P0) * 100);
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
    meanHalfPct: +(half.reduce((s, x) => s + x, 0) / (half.length || 1)).toFixed(2),
  };
}

async function getNowPrice() {
  try {
    const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT", { signal: AbortSignal.timeout(10000) });
    if (r.ok) { const j = await r.json(); return { price: Number(j.price), source: "binance" }; }
  } catch { /* fallback below */ }
  return null;
}

function main() {
  const t0 = Date.now();
  const bars15 = load15m("data/eth-15m-3y.json");
  const bars1h = resampleHourly(bars15);
  const snapshotPath = "data/eth-lp-pool-snapshot.json";
  let snap = null;
  try { snap = JSON.parse(fs.readFileSync(snapshotPath, "utf8")); } catch { /* no snapshot */ }

  // synchronous fallback price: last data close; live Binance price from snapshot (fresh fetch optional)
  const dataLast = bars15[bars15.length - 1].c;
  const P0 = snap?.binanceEthUsd ?? dataLast;
  const priceSource = snap ? `snapshot ${snap.fetchedAt} (Binance ${snap.binanceEthUsd})` : `data last close ${dataLast}`;
  const lo = 1 - BAND_USD / (2 * P0), hi = 1 + BAND_USD / (2 * P0);
  const probe = makeLp(P0, CAPITAL, lo, hi);
  const V0 = CAPITAL / (1 + 0.0005 * probe.xValueFrac);

  const out = {
    generatedAt: new Date().toISOString(),
    entry: {
      priceUsd: P0, priceSource,
      rangeUsd: BAND_USD, halfUsd: BAND_USD / 2,
      rangeLow: +(P0 - BAND_USD / 2).toFixed(2), rangeHigh: +(P0 + BAND_USD / 2).toFixed(2),
      rangeHalfPct: +(((hi - lo) / 2) * 100).toFixed(2),
      capitalUsd: CAPITAL, xValueFrac: +probe.xValueFrac.toFixed(4),
      ethAmount: +probe.x0.toFixed(6), usdAmount: +probe.y0.toFixed(2),
      entrySwapFeeUsd: +(CAPITAL - V0).toFixed(2),
      poolSnapshot: snap,
      feeApyScenariosPct: FEES.map((f) => f * 100),
      baseFeeApyPct: BASE_FEE * 100,
      note: "Без залога и займа. Комиссия LP — параметр feeApy на стоимость LP, пока цена в диапазоне; IL — точная формула Uniswap v3; вход — свап ETH-ноги с комиссией 0.05%; газ/выход не включены.",
    },
    nowScenarios: [],
    feeSensitivity: [],
    historical: {},
    stay: {},
  };

  // 1) now scenarios at base fee + fee sensitivity for flat90/up10_back
  for (const sc of NOW_SCENARIOS) {
    const bars = sc.bars(P0);
    for (const fee of FEES) {
      const r = simulateLp(bars, { capitalUsd: CAPITAL, rangeUsd: BAND_USD, feeApy: fee });
      out.nowScenarios.push({ scenario: sc.id, title: sc.title, ...r });
    }
  }
  // explicit fee sensitivity table on flat90 and up10_back
  for (const scId of ["flat90", "up10_back", "down30_back"]) {
    const sc = NOW_SCENARIOS.find((s) => s.id === scId);
    for (const fee of FEES) {
      const r = simulateLp(sc.bars(P0), { capitalUsd: CAPITAL, rangeUsd: BAND_USD, feeApy: fee });
      out.feeSensitivity.push({
        scenario: scId, feeApyPct: fee * 100, netPct: r.netPct, netUsd: r.netUsd,
        feesUsd: r.feesUsd, ilPct: r.ilPct, inRangeDays: r.inRangeDays,
      });
    }
  }

  // 2) historical rolling windows: width $1000 absolute at each entry, $10k, feeApy 20% and 45%
  for (const fee of [0.20, 0.45]) {
    const key = `fee${Math.round(fee * 100)}`;
    out.historical[key] = {};
    for (const w of [30, 90, 365]) {
      const runs = windowBacktestLp(bars1h, {
        windowDays: w, stepDays: 7, startTs: bars1h[0].t, endTs: bars1h[bars1h.length - 1].t,
        opts: { capitalUsd: CAPITAL, rangeUsd: BAND_USD, feeApy: fee },
      });
      out.historical[key][`${w}d`] = aggregateLp(runs);
    }
  }

  // 2b) historical windows at current-price regime: entry price $1000–2000 (ETH was below 2000 since 2025-03)
  out.historicalLowPrice = { fee45: {} };
  for (const w of [30, 90, 365]) {
    const runs = windowBacktestLp(bars1h, {
      windowDays: w, stepDays: 7, startTs: bars1h[0].t, endTs: bars1h[bars1h.length - 1].t,
      opts: { capitalUsd: CAPITAL, rangeUsd: BAND_USD, feeApy: 0.45 },
      filterStartPrice: (p) => p >= 1000 && p <= 2000,
    });
    out.historicalLowPrice.fee45[`${w}d`] = aggregateLp(runs);
  }

  // 3) stay time for $1000 and $2000 width (historical avg price ~= $2867)
  out.stay = {
    w1000: stayStats(bars1h, 1000),
    w2000: stayStats(bars1h, 2000),
  };

  fs.writeFileSync("data/eth-lp-10k-results.json", JSON.stringify(out, null, 2));

  // ---- console summary ----
  const f = (x, n = 2) => (x == null ? "—" : Number(x).toFixed(n));
  console.log(`=== ВХОД СЕЙЧАС: ETH $${P0} (${priceSource}) ===`);
  console.log(`Диапазон ±$${BAND_USD / 2}: [$${f(P0 - BAND_USD / 2)}; $${f(P0 + BAND_USD / 2)}] = ±${f(((hi - lo) / 2) * 100)}% | капитал $${CAPITAL}`);
  console.log(`Состав входа: ${f(probe.x0, 4)} ETH ($${f(probe.x0 * P0)}) + $${f(probe.y0)} USDC (доли ${f(probe.xValueFrac * 100, 1)}% / ${f((1 - probe.xValueFrac) * 100, 1)}%), свап-комиссия ~$${f(CAPITAL - V0)}`);
  if (snap) for (const p of snap.basePools) console.log(`  Base ${p.feeTier / 10000}% пул: оценка $${p.estDailyFeeUsd}/день = ${p.estApyPctOn10k}% APY на $10k (share ${p.sharePct}%, объём $${Math.round(p.volume24Usd)})`);

  console.log("\n=== Сценарии от текущей цены (fee 45%/год) ===");
  for (const scId of ["flat30", "flat90", "up10_back", "down10_back", "up20_back", "down20_back", "up30_back", "down30_back", "up40_back", "down40_back", "up50_back", "down50_back", "pump2x_dump", "hold_up20", "hold_down20"]) {
    const r = out.nowScenarios.find((x) => x.scenario === scId && x.feeApyPct === 45);
    if (!r) continue;
    console.log(`${scId.padEnd(14)} eq=$${f(r.finalEquity, 0)} net=${f(r.netPct)}% ($${f(r.netUsd, 0)}) fees=$${f(r.feesUsd, 0)} IL=${f(r.ilPct)}% inRange=${f(r.inRangeDays, 0)}д HODL-токены=${f(r.holdTokensNetPct)}% HODL-ETH=${f(r.hodlEthNetPct)}%`);
  }

  console.log("\n=== Чувствительность к fee APY (сценарий / net% за период) ===");
  for (const scId of ["flat90", "up10_back", "down30_back"]) {
    const rows = out.feeSensitivity.filter((x) => x.scenario === scId);
    console.log(`${scId}: ` + rows.map((r) => `${r.feeApyPct}%→${f(r.netPct)}% ($${f(r.netUsd, 0)})`).join(" | "));
  }

  console.log("\n=== История: $10k, ширина $1000 (±$500) на каждую точку входа, 1h-окна, шаг 7д ===");
  for (const key of ["fee20", "fee45"]) {
    for (const w of ["30d", "90d", "365d"]) {
      const h = out.historical[key][w];
      console.log(`${key} ${w}: n=${h.n} net mean=${f(h.meanNetPct)}% med=${f(h.medianNetPct)}% p10=${f(h.p10NetPct)} p90=${f(h.p90NetPct)} mean$=${f(h.meanNetUsd, 0)} fees=$${f(h.meanFeesUsd, 0)} IL=${f(h.meanIlPct)}% inRange=${f(h.meanInRangeDays, 0)}д | HODL-токены=${f(h.meanHoldTokensNetPct)}% HODL-ETH=${f(h.meanHoldEthNetPct)}%`);
    }
  }
  console.log("\n=== История при старте ETH $1000–2000 (как сейчас), fee 45%, ширина $1000 ===");
  for (const w of ["30d", "90d", "365d"]) {
    const h = out.historicalLowPrice.fee45[w];
    console.log(`low ${w}: n=${h.n} net mean=${f(h.meanNetPct)}% med=${f(h.medianNetPct)}% p10=${f(h.p10NetPct)} p90=${f(h.p90NetPct)} mean$=${f(h.meanNetUsd, 0)} fees=$${f(h.meanFeesUsd, 0)} IL=${f(h.meanIlPct)}% inRange=${f(h.meanInRangeDays, 0)}д | HODL-токены=${f(h.meanHoldTokensNetPct)}% HODL-ETH=${f(h.meanHoldEthNetPct)}%`);
  }
  console.log("\nВремя в диапазоне (исторически, средняя цена ETH ~$2867):");
  for (const w of ["w1000", "w2000"]) console.log(`${w}: медиана ${f(out.stay[w].medianDays, 1)}д, ≥30д ${f(out.stay[w].stillIn30Pct, 1)}%, ≥90д ${f(out.stay[w].stillIn90Pct, 1)}%, средняя полуширина ${f(out.stay[w].meanHalfPct)}%`);
  console.log(`\nJSON: data/eth-lp-10k-results.json (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
