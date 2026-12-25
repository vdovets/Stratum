#!/usr/bin/env node
// btc-eth-ratio.mjs — паттерны ротации BTC/ETH по ratio BTC/ETH (конвертация 1 монеты в другую).
// Данные: Binance spot 1d klines BTCUSDT и ETHUSDT за ~3 года (2023-12-22 → сегодня-1).
// Стратегии: hold BTC / hold ETH; моментум (какая монета сильнее за L дней); ratio EMA-кросс;
//            ratio z-score mean-reversion; ratio RSI(14) контр-тренд; ratio Bollinger-тренд.
// Издержки: 0.2% за конвертацию (продажа одной + покупка другой на споте, 2×0.1%), вариант 0.1% и 0%.
// OOS: параметры выбираем по первым 60% (train), проверяем на последних 40% (test).
// Запуск: node btc-eth-ratio.mjs
import fs from "node:fs";

async function get(u) {
  for (let k = 0; k < 4; k++) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
    catch (e) { if (k === 3) throw e; await new Promise(z => setTimeout(z, 700 * (k + 1))); }
  }
}
async function fetchDaily(sym) {
  let all = [], s = Date.parse("2023-12-22T00:00:00Z");
  for (let p = 0; p < 4; p++) {
    const a = await get(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=1d&limit=1000&startTime=${s}`);
    if (!a.length) break; all.push(...a); s = a[a.length - 1][0] + 86400000; if (a.length < 1000) break;
  }
  const m = new Map(); for (const c of all) m.set(Math.floor(c[0] / 86400000) * 86400000, +c[4]);
  fs.writeFileSync(`data/${sym}-1d-3y.json`, JSON.stringify({ symbol: sym, interval: "1d", candles: all }));
  return m;
}
const btcM = await fetchDaily("BTCUSDT"), ethM = await fetchDaily("ETHUSDT");
const today = Math.floor(Date.now() / 86400000) * 86400000;
const days = [...btcM.keys()].filter(d => ethM.has(d) && d < today).sort((a, b) => a - b);
const N = days.length;
const B = days.map(d => btcM.get(d)), E = days.map(d => ethM.get(d)), R = days.map((d, i) => B[i] / E[i]);
const fmtD = d => new Date(d).toISOString().slice(0, 10);
console.log(`Дней ${N}: ${fmtD(days[0])} → ${fmtD(days[N - 1])}`);
console.log(`BTC ${B[0].toFixed(0)} → ${B[N - 1].toFixed(0)} (${((B[N - 1] / B[0] - 1) * 100).toFixed(1)}%) | ETH ${E[0].toFixed(0)} → ${E[N - 1].toFixed(0)} (${((E[N - 1] / E[0] - 1) * 100).toFixed(1)}%) | Ratio ${R[0].toFixed(2)} → ${R[N - 1].toFixed(2)} (${((R[N - 1] / R[0] - 1) * 100).toFixed(1)}%)`);
console.log(`Ratio: min ${Math.min(...R).toFixed(2)} max ${Math.max(...R).toFixed(2)} mean ${(R.reduce((a, b) => a + b, 0) / N).toFixed(2)}`);

// индикаторы
function sma(a, n) { const o = new Array(a.length).fill(null); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function std(a, n, mean) { const o = new Array(a.length).fill(null); for (let i = n - 1; i < a.length; i++) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += (a[j] - mean[i]) ** 2; o[i] = Math.sqrt(s / n); } return o; }
function ema(a, n) { const k = 2 / (n + 1), o = new Array(a.length).fill(null); let p = 0; for (let i = 0; i < a.length; i++) { if (i < n) { p += a[i]; if (i === n - 1) o[i] = p / n; } else o[i] = a[i] * k + o[i - 1] * (1 - k); } return o; }
function rsi(a, n = 14) { const o = new Array(a.length).fill(null); let g = 0, l = 0; for (let i = 1; i < a.length; i++) { const ch = a[i] - a[i - 1]; const up = Math.max(ch, 0), dn = Math.max(-ch, 0); if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; o[i] = 100 - 100 / (1 + g / Math.max(1e-12, l)); } } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; o[i] = 100 - 100 / (1 + g / Math.max(1e-12, l)); } } return o; }

// симулятор: старт 1 BTC; decision[i] ∈ {0=ETH,1=BTC,null=держать}; конвертация по close i с издержкой cost
function simulate(decision, cost = 0.002) {
  let holdB = 1, holdE = 0, cur = 1, switches = 0, fees = 0;
  const eq = [B[0]]; let segSwitch = [];
  for (let i = 1; i < N; i++) {
    const d = decision[i];
    if (d !== null && d !== undefined && d !== cur) {
      const V = holdB * B[i] + holdE * E[i];
      if (d === 1) { holdB = V * (1 - cost) / B[i]; holdE = 0; } else { holdE = V * (1 - cost) / E[i]; holdB = 0; }
      cur = d; switches++; fees += V * cost;
    }
    eq.push(holdB * B[i] + holdE * E[i]);
  }
  const rets = []; for (let i = 1; i < N; i++) rets.push(eq[i] / eq[i - 1] - 1);
  const years = N / 365.25;
  const tot = eq[N - 1] / eq[0] - 1, cagr = Math.pow(eq[N - 1] / eq[0], 1 / years) - 1;
  const m = rets.reduce((a, b) => a + b, 0) / rets.length, v = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / rets.length) * Math.sqrt(365);
  let peak = eq[0], dd = 0; for (const x of eq) { if (x > peak) peak = x; dd = Math.min(dd, x / peak - 1); }
  return { eq, totalPct: +(tot * 100).toFixed(2), cagrPct: +(cagr * 100).toFixed(2), volPct: +(v * 100).toFixed(2), sharpe: +(cagr / v).toFixed(2), maxDDPct: +(dd * 100).toFixed(2), switches, feesPct: +(fees / eq[0] * 100).toFixed(2), finalBtc: +(eq[N - 1] / B[N - 1]).toFixed(4), finalEth: +(eq[N - 1] / E[N - 1]).toFixed(2) };
}

// стратегии: decision-массивы
const strategies = {};
strategies["holdBTC"] = new Array(N).fill(1);
strategies["holdETH"] = new Array(N).fill(0);
// моментум: какая монета сильнее за L дней
for (const L of [7, 14, 30, 60, 90, 120, 180]) {
  for (const step of [1, 7]) {
    const dec = new Array(N).fill(null);
    for (let i = L; i < N; i++) {
      if (step > 1 && (i - L) % step !== 0) { dec[i] = dec[i - 1] ?? 1; continue; }
      dec[i] = (B[i] / B[i - L] > E[i] / E[i - L]) ? 1 : 0;
    }
    strategies[`mom_L${L}_step${step}`] = dec;
  }
}
// ratio EMA-кросс
for (const n of [10, 20, 50, 100]) {
  const e = ema(R, n); const dec = new Array(N).fill(null);
  for (let i = 0; i < N; i++) dec[i] = e[i] === null ? null : (R[i] > e[i] ? 1 : 0);
  strategies[`ratioEMA_${n}`] = dec;
}
// ratio z-score mean-reversion: z>thr -> ETH(0), z<-thr -> BTC(1), иначе держим
for (const n of [20, 50, 100]) {
  const ma = sma(R, n), sd = std(R, n, ma); const dec = new Array(N).fill(null); let prev = 1;
  for (let i = 0; i < N; i++) {
    if (ma[i] === null) { dec[i] = null; continue; }
    const z = (R[i] - ma[i]) / Math.max(1e-9, sd[i]);
    if (z > 1.5) prev = 0; else if (z < -1.5) prev = 1; dec[i] = prev;
  }
  strategies[`ratioZrev_${n}`] = dec;
}
// ratio RSI(14) контр-тренд: RSI>70 -> ETH, RSI<30 -> BTC, иначе держим
{
  const rs = rsi(R, 14); const dec = new Array(N).fill(null); let prev = 1;
  for (let i = 0; i < N; i++) { if (rs[i] === null) { dec[i] = null; continue; } if (rs[i] > 70) prev = 0; else if (rs[i] < 30) prev = 1; dec[i] = prev; }
  strategies["ratioRSI14_rev"] = dec;
}
// ratio Bollinger-тренд: R > MA+2sd -> BTC, R < MA-2sd -> ETH, иначе держим
{
  const n = 50, ma = sma(R, n), sd = std(R, n, ma); const dec = new Array(N).fill(null); let prev = 1;
  for (let i = 0; i < N; i++) { if (ma[i] === null) { dec[i] = null; continue; } if (R[i] > ma[i] + 2 * sd[i]) prev = 1; else if (R[i] < ma[i] - 2 * sd[i]) prev = 0; dec[i] = prev; }
  strategies["ratioBollTrend_50"] = dec;
}

const results = {};
for (const [name, dec] of Object.entries(strategies)) {
  const r = simulate(dec, 0.002);
  results[name] = { totalPct: r.totalPct, cagrPct: r.cagrPct, volPct: r.volPct, sharpe: r.sharpe, maxDDPct: r.maxDDPct, switches: r.switches, feesPct: r.feesPct, finalBtc: r.finalBtc, finalEth: r.finalEth, _eq: r.eq, _dec: dec };
}
// сортировка по итоговой доходности
const sorted = Object.entries(results).sort((a, b) => b[1].totalPct - a[1].totalPct);
console.log("\n=== Все стратегии, полный период (издержки 0.2% за конвертацию) ===");
for (const [n, r] of sorted) console.log(`${n.padEnd(22)} total ${String(r.totalPct).padStart(8)}% CAGR ${String(r.cagrPct).padStart(6)}% vol ${String(r.volPct).padStart(5)}% Sharpe ${String(r.sharpe).padStart(5)} maxDD ${String(r.maxDDPct).padStart(7)}% switches ${String(r.switches).padStart(4)} fees ${r.feesPct}% | 1 BTC → ${r.finalBtc} BTC / ${r.finalEth} ETH`);

// OOS: train = первая 60%, test = последние 40%; выбираем лучший по train CAGR, смотрим test
const split = Math.floor(N * 0.6);
function segMetrics(eq, a, b) {
  const years = (b - a) / 365.25; const tot = eq[b] / eq[a] - 1; const cagr = Math.pow(eq[b] / eq[a], 1 / years) - 1;
  const rets = []; for (let i = a + 1; i <= b; i++) rets.push(eq[i] / eq[i - 1] - 1);
  const m = rets.reduce((x, y) => x + y, 0) / rets.length, v = Math.sqrt(rets.reduce((x, y) => x + (y - m) ** 2, 0) / rets.length) * Math.sqrt(365);
  let peak = eq[a], dd = 0; for (let i = a; i <= b; i++) { if (eq[i] > peak) peak = eq[i]; dd = Math.min(dd, eq[i] / peak - 1); }
  return { totalPct: +(tot * 100).toFixed(2), cagrPct: +(cagr * 100).toFixed(2), volPct: +(v * 100).toFixed(2), sharpe: +(cagr / v).toFixed(2), maxDDPct: +(dd * 100).toFixed(2) };
}
const trainScores = Object.entries(results).map(([n, r]) => ({ name: n, train: segMetrics(r._eq, 0, split), test: segMetrics(r._eq, split, N - 1) }));
const bestTrain = [...trainScores].sort((a, b) => b.train.cagrPct - a.train.cagrPct)[0];
const bestTest = [...trainScores].sort((a, b) => b.test.cagrPct - a.test.cagrPct)[0];
console.log(`\n=== OOS: train ${fmtD(days[0])} → ${fmtD(days[split])} (60%), test ${fmtD(days[split])} → ${fmtD(days[N - 1])} (40%) ===`);
console.log(`Лучший по train: ${bestTrain.name} | train ${JSON.stringify(bestTrain.train)} | test ${JSON.stringify(bestTrain.test)}`);
console.log(`Лучший по test (для справки, выбран задним числом): ${bestTest.name} | train ${JSON.stringify(bestTest.train)} | test ${JSON.stringify(bestTest.test)}`);
for (const s of ["holdBTC", "holdETH", ...Object.keys(results).filter(n => n.startsWith("mom_L"))].slice(0, 4)) { const r = results[s]; if (!r) continue; console.log(`  ${s}: train ${JSON.stringify(segMetrics(r._eq, 0, split))} test ${JSON.stringify(segMetrics(r._eq, split, N - 1))}`); }

// паттерны: статистика ratio после z-экстремумов (fwd 30д) — для графика и вывода
const ma50 = sma(R, 50), sd50 = std(R, 50, ma50);
const stat = { up: [], dn: [] };
for (let i = 50; i + 30 < N; i++) { const z = (R[i] - ma50[i]) / Math.max(1e-9, sd50[i]); const fwd = R[i + 30] / R[i] - 1; if (z > 1.5) stat.up.push(fwd); if (z < -1.5) stat.dn.push(fwd); }
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const pat = { zUpN: stat.up.length, zUpMeanFwd30Pct: +(avg(stat.up) * 100).toFixed(2), zUpDownPct: stat.up.length ? +(stat.up.filter(x => x < 0).length / stat.up.length * 100).toFixed(1) : null, zDnN: stat.dn.length, zDnMeanFwd30Pct: +(avg(stat.dn) * 100).toFixed(2), zDnUpPct: stat.dn.length ? +(stat.dn.filter(x => x > 0).length / stat.dn.length * 100).toFixed(1) : null };
console.log("\n=== Паттерн: ratio z-score vs MA50 (порог ±1.5), будущий 30д return ratio ===", pat);

// сохраняем
const out = { generatedAt: new Date().toISOString(), days: { from: fmtD(days[0]), to: fmtD(days[N - 1]), n: N }, prices: { btc0: B[0], btcN: B[N - 1], eth0: E[0], ethN: E[N - 1], ratio0: R[0], ratioN: R[N - 1], ratioMin: Math.min(...R), ratioMax: Math.max(...R) }, pattern: pat, results: Object.fromEntries(Object.entries(results).map(([n, r]) => { const { _eq, _dec, ...rest } = r; return [n, rest]; })), oos: { split: fmtD(days[split]), bestByTrain: bestTrain.name, train: bestTrain.train, test: bestTrain.test, bestByTest: bestTest.name, testOfBestByTest: bestTest.test } };
fs.writeFileSync("data/btc-eth-ratio-results.json", JSON.stringify(out, null, 2));
console.log("\nJSON: data/btc-eth-ratio-results.json");

// ===== SVG: ratio + MA50 + полосы ±1.5sd + сигналы лучшего по train; и кривые ==
const chosen = strategies[bestTrain.name] || strategies.holdBTC;
const W = 1200, H = 800, L = 70, Rr = 20, T = 50, P1H = 380, GAP = 60, P2H = 220;
const x = i => L + i / (N - 1) * (W - L - Rr);
const rmin = Math.min(...R, ...ma50.filter(v => v !== null)) * 0.97, rmax = Math.max(...R, ...ma50.filter(v => v !== null)) * 1.03;
const y1 = v => T + (rmax - v) / (rmax - rmin) * P1H;
const line = (pts, color, w = 1.5, dash = "") => `<polyline fill="none" stroke="${color}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""} points="${pts.map(([xx, yy]) => xx.toFixed(1) + "," + yy.toFixed(1)).join(" ")}"/>`;
const ptsR = R.map((v, i) => [x(i), y1(v)]);
const ptsMA = ma50.map((v, i) => v === null ? null : [x(i), y1(v)]).filter(Boolean);
const upB = ma50.map((v, i) => v === null ? null : [x(i), y1(v + 1.5 * sd50[i])]).filter(Boolean);
const dnB = ma50.map((v, i) => v === null ? null : [x(i), y1(v - 1.5 * sd50[i])]).filter(Boolean);
// сигналы переключения выбранной стратегии
let prevIts = 1; const sw = [];
for (let i = 0; i < N; i++) { const d = chosen[i]; if (d !== null && d !== undefined && d !== prevIts) { sw.push([x(i), y1(R[i]), d]); prevIts = d; } }
const swMarks = sw.map(([xx, yy, d]) => `<circle cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" r="4" fill="${d === 1 ? "#2a2" : "#e33"}"/>`).join("");
const yT = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = rmin + f * (rmax - rmin); return `<line x1="${L}" y1="${y1(v).toFixed(1)}" x2="${W - Rr}" y2="${y1(v).toFixed(1)}" stroke="#eee"/><text x="${L - 8}" y="${(y1(v) + 4).toFixed(1)}" font-size="11" text-anchor="end">${v.toFixed(1)}</text>`; }).join("");
const xT = [0, 0.25, 0.5, 0.75, 1].map(f => { const i = Math.round(f * (N - 1)); return `<text x="${x(i).toFixed(1)}" y="${T + P1H + GAP + P2H + 16}" font-size="10" text-anchor="middle">${fmtD(days[i]).slice(2)}</text>`; }).join("");
// equity кривые: holdBTC, holdETH, bestTrain (нормируем на 1)
const eqBTC = results.holdBTC._eq.map(v => v / results.holdBTC._eq[0]);
const eqETH = results.holdETH._eq.map(v => v / results.holdETH._eq[0]);
const eqBest = results[bestTrain.name]._eq.map(v => v / results[bestTrain.name]._eq[0]);
const emin = Math.min(...eqBTC, ...eqETH, ...eqBest) * 0.95, emax = Math.max(...eqBTC, ...eqETH, ...eqBest) * 1.05;
const y2 = v => T + P1H + GAP + (emax - v) / (emax - emin) * P2H;
const eqPts = arr => arr.map((v, i) => [x(i), y2(v)]);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="${L}" y="24" font-size="16" font-weight="bold">BTC/ETH ratio, 1d (Binance spot): паттерны ротации</text>
<text x="${L}" y="42" font-size="11" fill="#555">Чёрная — ratio BTC/ETH; синяя — MA50; пунктир — ±1.5σ; зелёные/красные точки — переключения стратегии «${bestTrain.name}» (лучшая на train)</text>
${yT}${line(ptsR, "#111", 1.2)}${line(ptsMA, "#1f77b4", 1.6)}${line(upB, "#999", 1, "4 4")}${line(dnB, "#999", 1, "4 4")}${swMarks}
<text x="${L}" y="${T + P1H + 24}" font-size="12" font-weight="bold">Ratio BTC/ETH</text>
<text x="${L}" y="${T + P1H + GAP + 14}" font-size="12" font-weight="bold">Доходность: <tspan fill="#111">— hold BTC</tspan>, <tspan fill="#ff7f0e">— hold ETH</tspan>, <tspan fill="#2a7">— ${bestTrain.name}</tspan></text>
${line(eqPts(eqBTC), "#111", 1.4)}${line(eqPts(eqETH), "#ff7f0e", 1.4)}${line(eqPts(eqBest), "#2a7", 1.6)}${xT}
</svg>`;
fs.writeFileSync("data/btc-eth-ratio-chart.svg", svg);
console.log("SVG: data/btc-eth-ratio-chart.svg");
