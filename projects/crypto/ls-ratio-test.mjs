#!/usr/bin/env node
// ls-ratio-test.mjs — проверка гипотезы «маркет-мейкер рулит ценой, ориентируясь на long/short ratio».
// Данные (Binance USDT-M futures, публичные API, последние 30 дней): globalLongShortAccountRatio (розница),
// topLongShortPositionRatio (топ-трейдеры по позициям), topLongShortAccountRatio, takerlongshortRatio,
// openInterestHist, klines 15m. Период 15m, ~2880 свечей за 30 дней.
// Гипотеза: при перекосе в лонги (ratio высокий) цена падает (шорт), при перекосе в шорты — растёт (лонг).
// Проверяем: корреляции, средние доходности после экстремумов, контрарная стратегия с издержками.
// Запуск: node ls-ratio-test.mjs
import fs from "node:fs";

const SYMBOLS = ["ETHUSDT", "BTCUSDT"];
const PERIOD = "1h", MS = 60 * 60 * 1000;
const DAYS = 30;
const t0 = Date.now() - DAYS * 86400000;

async function getJSON(url) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
      return await r.json();
    } catch (e) { if (k === 3) throw e; await new Promise(z => setTimeout(z, 700 * (k + 1))); }
  }
}
async function fetchRange(endpoint, symbol, extra = "") {
  const url = `https://fapi.binance.com/futures/data/${endpoint}?symbol=${symbol}&period=${PERIOD}&limit=1000${extra}`;
  const a = await getJSON(url);
  if (!Array.isArray(a)) return [];
  const m = new Map(); for (const x of a) m.set(x.timestamp, x);
  return [...m.values()].sort((a, b) => a.timestamp - b.timestamp);
}
async function fetchKlines(symbol) {
  const url = `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=${PERIOD}&limit=1000`;
  const a = await getJSON(url);
  const m = new Map(); for (const x of a) m.set(x[0], x);
  return [...m.values()].sort((a, b) => a[0] - b[0]);
}

function quantile(arr, q) { const a = [...arr].sort((x, y) => x - y); return a[Math.floor(q * (a.length - 1))]; }
function corr(xs, ys) {
  const n = xs.length; let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; syy += ys[i] * ys[i]; sxy += xs[i] * ys[i]; }
  return (sxy / n - (sx / n) * (sy / n)) / Math.sqrt(Math.max(1e-30, (sxx / n - (sx / n) ** 2) * (syy / n - (sy / n) ** 2)));
}

function buildSeries(klines, maps) {
  const rows = [];
  for (const k of klines) {
    const t = k[0], close = +k[4];
    const g = maps.global?.get(t), tp = maps.topPos?.get(t), ta = maps.topAcc?.get(t), tk = maps.taker?.get(t), oi = maps.oi?.get(t);
    if (!g || !tp) continue;
    rows.push({ t, close, lsGlobal: +g.longShortRatio, lsTopPos: +tp.longShortRatio, lsTopAcc: ta ? +ta.longShortRatio : null, taker: tk ? +tk.buySellRatio : null, oi: oi ? +oi.sumOpenInterest : null, funding: null });
  }
  return rows;
}

const out = { generatedAt: new Date().toISOString(), period: PERIOD, days: DAYS, symbols: {} };
const CHARTS = [];
for (const symbol of SYMBOLS) {
  console.log(`\n=== ${symbol}: качаю long/short, OI, taker, цену ...`);
  const [global, topPos, topAcc, taker, oi, klines] = await Promise.all([
    fetchRange("globalLongShortAccountRatio", symbol),
    fetchRange("topLongShortPositionRatio", symbol),
    fetchRange("topLongShortAccountRatio", symbol),
    fetchRange("takerlongshortRatio", symbol),
    fetchRange("openInterestHist", symbol),
    fetchKlines(symbol),
  ]);
  const maps = { global: new Map(global.map(x => [x.timestamp, x])), topPos: new Map(topPos.map(x => [x.timestamp, x])), topAcc: new Map(topAcc.map(x => [x.timestamp, x])), taker: new Map(taker.map(x => [x.timestamp, x])), oi: new Map(oi.map(x => [x.timestamp, x])) };
  let rows = buildSeries(klines, maps);
  // OI change за 4 бара (1ч) добавим
  for (let i = 4; i < rows.length; i++) rows[i].oiChg4 = rows[i].oi / rows[i - 4].oi - 1;
  for (let i = 16; i < rows.length; i++) rows[i].ret16 = rows[i].close / rows[i - 16].close - 1;
  const n0 = rows.length;
  console.log(`  свечей ${n0}: ${new Date(rows[0].t).toISOString()} → ${new Date(rows[rows.length - 1].t).toISOString()}`);
  const feats = ["lsGlobal", "lsTopPos", "lsTopAcc", "oiChg4"];
  const fname = { lsGlobal: "long/short розницы (accounts)", lsTopPos: "long/short топ-трейдеров (позиции)", lsTopAcc: "long/short топ-трейдеров (аккаунты)", taker: "taker buy/sell ratio", oiChg4: "ΔOI за 4 бара" };
  const sym = { stats: {}, thresholds: {}, strategy: {} };
  for (const f of feats) {
    const vals = rows.map(r => r[f]).filter(v => v !== null && v !== undefined && Number.isFinite(v));
    if (vals.length < 200) { console.log(`  ${f}: мало данных (${vals.length}), пропуск`); continue; }
    const q10 = quantile(vals, 0.10), q90 = quantile(vals, 0.90), med = quantile(vals, 0.50);
    sym.stats[f] = { n: vals.length, mean: +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(4), median: +med.toFixed(4), q10: +q10.toFixed(4), q90: +q90.toFixed(4) };
    for (const H of [1, 4, 12, 24, 48]) {
      // H — число 1h-баров: 1=1h, 4=4h, 12=12h, 24=24h, 48=48h
      const xs = [], ys = [];
      for (let i = 0; i + H < rows.length; i++) { const v = rows[i][f]; if (v === null || v === undefined || !Number.isFinite(v)) continue; xs.push(v); ys.push(rows[i + H].close / rows[i].close - 1); }
      const c = corr(xs, ys);
      const allMean = ys.reduce((a, b) => a + b, 0) / ys.length, upAll = ys.filter(y => y > 0).length / ys.length;
      // экстремумы
      const hi = [], lo = [];
      for (let i = 0; i + H < rows.length; i++) { const v = rows[i][f]; if (v === null || v === undefined || !Number.isFinite(v)) continue; const y = rows[i + H].close / rows[i].close - 1; if (v >= q90) hi.push(y); if (v <= q10) lo.push(y); }
      const m = a => a.reduce((x, y) => x + y, 0) / a.length;
      const pct = x => +(x * 100).toFixed(2);
      sym.thresholds[`${f}_H${H}`] = { corr: +c.toFixed(4), uncondMeanPct: pct(allMean), uncondUpPct: +(upAll * 100).toFixed(1), q10: +q10.toFixed(2), q90: +q90.toFixed(2), afterHigh: hi.length ? { n: hi.length, meanPct: pct(m(hi)), downPct: +((1 - hi.filter(x => x > 0).length / hi.length) * 100).toFixed(1) } : null, afterLow: lo.length ? { n: lo.length, meanPct: pct(m(lo)), upPct: +(lo.filter(x => x > 0).length / lo.length * 100).toFixed(1) } : null };
      // контрарная стратегия (непересекающиеся сигналы шагом H): high -> short, low -> long
      const step = Math.max(1, H); let tr = 0, hit = 0, gross = 0, netT = 0, netM = 0; const ct = 0.001, cm = 0.0004; // 0.10% тейкер на круг (2×0.05%), 0.04% мейкер
      for (let i = 0; i + H < rows.length; i += step) {
        const v = rows[i][f]; if (v === null || v === undefined || !Number.isFinite(v)) continue;
        const pos = v >= q90 ? -1 : v <= q10 ? 1 : 0; if (!pos) continue;
        const r = pos * (rows[i + H].close / rows[i].close - 1);
        tr++; if (r > 0) hit++; gross += r; netT += r - ct; netM += r - cm;
      }
      sym.strategy[`${f}_H${H}`] = tr ? { trades: tr, hitPct: +(hit / tr * 100).toFixed(1), meanGrossPct: pct(gross / tr), totalGrossPct: pct(gross), meanNetTakerPct: pct(netT / tr), totalNetTakerPct: pct(netT), totalNetMakerPct: pct(netM) } : null;
    }
  }
  // out-of-sample: пороги по первым 60%, проверка на последних 40%
  sym.oos = {};
  const split = Math.floor(rows.length * 0.6);
  for (const f of ["lsGlobal", "lsTopPos"]) {
    const trainVals = rows.slice(0, split).map(r => r[f]).filter(Number.isFinite);
    const q10o = quantile(trainVals, 0.1), q90o = quantile(trainVals, 0.9);
    for (const H of [4, 12, 24]) {
      let tr = 0, hit = 0, gross = 0, netT = 0, netM = 0;
      for (let i = split; i + H < rows.length; i += H) {
        const v = rows[i][f]; if (!Number.isFinite(v)) continue;
        const pos = v >= q90o ? -1 : v <= q10o ? 1 : 0; if (!pos) continue;
        const r = pos * (rows[i + H].close / rows[i].close - 1); tr++; if (r > 0) hit++; gross += r; netT += r - 0.001; netM += r - 0.0004;
      }
      sym.oos[`${f}_H${H}`] = tr ? { trades: tr, hitPct: +(hit / tr * 100).toFixed(1), meanGrossPct: +(gross / tr * 100).toFixed(2), totalGrossPct: +(gross * 100).toFixed(2), totalNetTakerPct: +(netT * 100).toFixed(2), totalNetMakerPct: +(netM * 100).toFixed(2) } : null;
    }
  }
  out.symbols[symbol] = sym;
  CHARTS.push({ symbol, rows, q: sym.stats.lsGlobal ? { q10: sym.stats.lsGlobal.q10, q90: sym.stats.lsGlobal.q90 } : null });
  // Консоль: сводка по корреляциям и экстремумам
  console.log(`  корреляции с будущей доходностью (H=1/4/16/48/96 баров):`);
  for (const f of feats) {
    if (!sym.stats[f]) continue;
    console.log(`   ${f}: ` + [1, 4, 12, 24, 48].map(H => `H${H}:${sym.thresholds[`${f}_H${H}`].corr}`).join(" "));
  }
  const g = fname.lsGlobal;
  console.log(`  ${g}: q10=${sym.stats.lsGlobal.q10} q90=${sym.stats.lsGlobal.q90}`);
  for (const H of [4, 12, 24, 48]) {
    const x = sym.thresholds[`lsGlobal_H${H}`];
    console.log(`   H${H}: после high(q90) n=${x.afterHigh.n} mean ${x.afterHigh.meanPct}% down ${x.afterHigh.downPct}% | после low(q10) n=${x.afterLow.n} mean ${x.afterLow.meanPct}% up ${x.afterLow.upPct}% | неусл mean ${x.uncondMeanPct}% up ${x.uncondUpPct}% | стратегия: ${JSON.stringify(sym.strategy[`lsGlobal_H${H}`])}`);
  }
  console.log(`  топ-трейдеры (позиции): q10=${sym.stats.lsTopPos.q10} q90=${sym.stats.lsTopPos.q90}`);
  for (const H of [4, 12, 24, 48]) {
    const x = sym.thresholds[`lsTopPos_H${H}`];
    console.log(`   H${H}: после high n=${x.afterHigh.n} mean ${x.afterHigh.meanPct}% down ${x.afterHigh.downPct}% | после low n=${x.afterLow.n} mean ${x.afterLow.meanPct}% up ${x.afterLow.upPct}% | стратегия: ${JSON.stringify(sym.strategy[`lsTopPos_H${H}`])}`);
  }
}

fs.writeFileSync("data/ls-ratio-results.json", JSON.stringify(out, null, 2));
console.log("\nJSON: data/ls-ratio-results.json");

// ===== SVG-графики =====
function svgChart({ symbol, rows, q }) {
  const W = 1200, H = 760, L = 70, R = 20, T = 50, P1H = 380, GAP = 50, P2H = 220;
  const tmin = rows[0].t, tmax = rows[rows.length - 1].t;
  const x = t => L + (t - tmin) / (tmax - tmin) * (W - L - R);
  const closes = rows.map(r => r.close), cmin = Math.min(...closes), cmax = Math.max(...closes);
  const yP = v => T + (cmax - v) / (cmax - cmin) * P1H;
  const ratios = rows.flatMap(r => [r.lsGlobal, r.lsTopPos]).filter(Number.isFinite);
  const rmin = Math.min(...ratios) * 0.95, rmax = Math.max(...ratios) * 1.05;
  const y2 = v => T + P1H + GAP + (rmax - v) / (rmax - rmin) * P2H;
  const line = (pts, color, width = 1.5) => `<polyline fill="none" stroke="${color}" stroke-width="${width}" points="${pts.map(([xx, yy]) => xx.toFixed(1) + "," + yy.toFixed(1)).join(" ")}"/>`;
  const pricePts = rows.map(r => [x(r.t), yP(r.close)]);
  const gPts = rows.map(r => [x(r.t), y2(r.lsGlobal)]);
  const tPts = rows.map(r => [x(r.t), y2(r.lsTopPos)]);
  // маркеры экстремумов глобального ratio
  const marks = rows.filter(r => r.lsGlobal >= q.q90 || r.lsGlobal <= q.q10).map(r => `<circle cx="${x(r.t).toFixed(1)}" cy="${yP(r.close).toFixed(1)}" r="3" fill="${r.lsGlobal >= q.q90 ? "#e33" : "#2a2"}"/>`).join("");
  const fmt = t => new Date(t).toISOString().slice(5, 16).replace("T", " ");
  const yTicksP = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = cmin + f * (cmax - cmin); return `<line x1="${L}" y1="${yP(v).toFixed(1)}" x2="${W - R}" y2="${yP(v).toFixed(1)}" stroke="#eee"/><text x="${L - 8}" y="${(yP(v) + 4).toFixed(1)}" font-size="11" text-anchor="end">${v.toFixed(1)}</text>`; }).join("");
  const yTicksR = [q.q10, (q.q10 + q.q90) / 2, q.q90].map(v => `<line x1="${L}" y1="${y2(v).toFixed(1)}" x2="${W - R}" y2="${y2(v).toFixed(1)}" stroke="${v === q.q10 ? "#2a2" : v === q.q90 ? "#e33" : "#eee"}" stroke-dasharray="${v === (q.q10 + q.q90) / 2 ? "" : "4 4"}"/><text x="${L - 8}" y="${(y2(v) + 4).toFixed(1)}" font-size="11" text-anchor="end">${v.toFixed(2)}</text>`).join("");
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map(f => { const t = tmin + f * (tmax - tmin); return `<text x="${x(t).toFixed(1)}" y="${T + P1H + GAP + P2H + 16}" font-size="10" text-anchor="middle">${fmt(t)}</text>`; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="${L}" y="24" font-size="16" font-weight="bold">${symbol} 1h (Binance futures, 30 дней): цена и long/short ratio</text>
<text x="${L}" y="42" font-size="11" fill="#555">Красные точки на цене — моменты, когда глобальный L/S ratio ≥ 90-го перцентиля (${q.q90}); зелёные — ≤ 10-го (${q.q10})</text>
<text x="${L}" y="${T + P1H + 24}" font-size="12" font-weight="bold">Цена (close), USDT</text>
${yTicksP}${line(pricePts, "#111", 1.2)}${marks}
<text x="${L}" y="${T + P1H + GAP + 14}" font-size="12" font-weight="bold">Long/short ratio: <tspan fill="#1f77b4">— розница (global accounts)</tspan>, <tspan fill="#ff7f0e">— топ-трейдеры (позиции)</tspan></text>
${yTicksR}${line(gPts, "#1f77b4", 1.4)}${line(tPts, "#ff7f0e", 1.4)}${xTicks}
</svg>`;
}
for (const c of CHARTS) {
  const file = `data/${c.symbol.toLowerCase()}-ls-ratio-chart.svg`;
  fs.writeFileSync(file, svgChart(c));
  console.log("SVG:", file);
}
