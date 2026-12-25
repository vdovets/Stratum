#!/usr/bin/env node
// eth-predict.mjs — машина прогноза направления ETH/USDT на 15м / 1ч / 1д.
// Данные: Binance spot klines ETHUSDT 15m за ~3 года (кэш data/eth-15m-3y.json),
//         Fear&Greed (alternative.me, со сдвигом на день), funding ETHUSDT (Binance fapi).
// Признаки: тренд/моментум/волатильность/объём/уровни/шум/F&G/funding — только прошлые данные.
// Модель: логистическая регрессия (L2), walk-forward: обучение на прошлом, тест блоками по 30 дней.
// Метрики: hit rate, baselines (always up/down, momentum, mean reversion, coin flip), AUC,
//          PnL с издержками на переворот позиции, разбивка по годам, важность признаков.
// Пишет: data/eth-predict-results.json, data/eth-blind.json (без меток), data/eth-blind-labels.json.
// Запуск: node eth-predict.mjs

import fs from "node:fs";

const H = { accept: "application/json", "user-agent": "Mozilla/5.0 (eth-predict)" };
const CACHE15 = "data/eth-15m-3y.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status === 418) { await sleep(3000 * (i + 1)); last = new Error("HTTP " + r.status); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
      return await r.json();
    } catch (e) { last = e; await sleep(800 * (i + 1)); }
  }
  throw last;
}

// ---------- 1. Данные ----------
const START = Date.parse("2023-12-22T00:00:00Z");
let bars15;
if (fs.existsSync(CACHE15)) {
  const c = JSON.parse(fs.readFileSync(CACHE15, "utf8"));
  if (c.candles?.length > 50000 && c.candles[c.candles.length - 1][0] > Date.now() - 3 * 86400e3) {
    bars15 = c.candles.map((r) => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] }));
    console.log("Кэш 15m:", bars15.length, "свечей");
  }
}
if (!bars15) {
  console.log("Качаю 15m с", new Date(START).toISOString(), "...");
  const raw = [];
  let start = START;
  while (true) {
    const k = await getJSON(`https://api.binance.com/api/v3/klines?symbol=ETHUSDT&interval=15m&limit=1000&startTime=${start}`);
    if (!Array.isArray(k) || !k.length) break;
    for (const r of k) raw.push([r[0], Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4]), Number(r[5])]);
    const last = k[k.length - 1][0];
    if (raw.length % 20000 < 1000) console.log("  ...", raw.length, new Date(last).toISOString());
    if (k.length < 1000) break;
    start = last + 15 * 60 * 1000;
  }
  bars15 = raw.map((r) => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] }));
  fs.writeFileSync(CACHE15, JSON.stringify({ symbol: "ETHUSDT", interval: "15m", fetchedAt: new Date().toISOString(), candles: raw }));
  console.log("Загружено 15m:", bars15.length, "свечей");
}

const fngRaw = (await getJSON("https://api.alternative.me/fng/?limit=0&format=json")).data || [];
const fng = fngRaw.map((x) => ({ day: Number(x.timestamp) * 1000, v: Number(x.value) })).sort((a, b) => a.day - b.day);

let funding = [];
try {
  let fstart = START;
  while (true) {
    const f = await getJSON(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=ETHUSDT&limit=1000&startTime=${fstart}`);
    if (!Array.isArray(f) || !f.length) break;
    for (const x of f) funding.push([x.fundingTime, Number(x.fundingRate)]);
    if (f.length < 1000) break;
    fstart = f[f.length - 1].fundingTime + 1;
  }
  funding.sort((a, b) => a[0] - b[0]);
  console.log("Funding записей:", funding.length);
} catch (e) { console.log("Funding недоступен:", e.message); }

function fngAt(t) {
  // используем только завершённые дни: строго до начала текущих суток UTC
  const dayStart = Math.floor(t / 86400000) * 86400000;
  let lo = 0, hi = fng.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (fng[m].day < dayStart) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans >= 0 ? fng[ans] : null;
}
function fundingAt(t) {
  let lo = 0, hi = funding.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (funding[m][0] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans >= 0 ? funding[ans][1] : 0;
}
function fundingSum24(t) {
  let s = 0;
  for (let i = funding.length - 1; i >= 0; i--) { if (funding[i][0] > t) continue; if (funding[i][0] < t - 86400000) break; s += funding[i][1]; }
  return s;
}

// ---------- 2. Ресемплинг ----------
function resample(b15, ms) {
  const m = new Map();
  for (const b of b15) {
    const k = Math.floor(b.t / ms) * ms;
    const g = m.get(k);
    if (!g) m.set(k, { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, n: 1 });
    else { g.h = Math.max(g.h, b.h); g.l = Math.min(g.l, b.l); g.c = b.c; g.v += b.v; g.n++; }
  }
  let out = [...m.values()].sort((a, b) => a.t - b.t);
  if (out.length && out[out.length - 1].n < Math.round(ms / 900000)) out = out.slice(0, -1); // неполный последний бар
  return out;
}
// последний 15m бар может быть неполным (Binance отдаёт текущую свечу) — убрать до расчётов
if (bars15.length && bars15[bars15.length - 1].t + 15 * 60 * 1000 > Date.now()) bars15.pop();
const bars1h = resample(bars15, 3600000);
const bars1d = resample(bars15, 86400000);

// ---------- 3. Признаки ----------
const FEATS = [
  "r1", "r3", "r10", "r20", // доходности (в %) — моментум
  "rsi14",                  // RSI
  "macdHist",               // MACD-гистограмма / ATR
  "bbPos",                  // позиция в полосах Боллинджера (z-score)
  "ema20", "ema50", "ema100", // лог-расстояние до EMA
  "ema20slope", "ema50slope", // наклоны EMA
  "atrPct",                 // ATR/цена
  "vol20", "vol100",        // реализованная волатильность
  "volRatio",               // vol20/vol100
  "volZ",                   // z-score объёма
  "er20",                   // efficiency ratio (тренд vs шум)
  "ac1_50",                 // автокорреляция доходностей lag-1 за 50 баров
  "vr5_100",                // variance ratio (шум/память)
  "entropy50",              // энтропия знаков за 50 баров
  "streak",                 // серия однонаправленных баров
  "pos20",                  // позиция в 20-барном диапазоне
  "distHi100", "distLo100", // расстояния до max/min за 100 баров
  "wickPos",                // позиция закрытия в диапазоне бара
  "rangePct",               // (high-low)/close
  "trendR2_50",             // R² линейного тренда за 50 баров
  "fg", "fgChg7",           // Fear&Greed (вчерашний), изменение за 7 дней
  "funding", "funding24",   // фандинг (последний и сумма за 24ч), в б.п.
  "hourSin", "hourCos",     // время суток (0 для дневных)
];
const WARM = 120;
const Z = (arr, i, w) => { let s = 0, s2 = 0; for (let j = i - w + 1; j <= i; j++) { const x = arr[j]; s += x; s2 += x * x; } const m = s / w; return { m, sd: Math.sqrt(Math.max(0, s2 / w - m * m)) }; };

function buildRows(bars, fngFn, fundFn, fundSumFn, intraday) {
  const n = bars.length;
  const c = bars.map((b) => b.c), h = bars.map((b) => b.h), l = bars.map((b) => b.l), v = bars.map((b) => b.v), t = bars.map((b) => b.t);
  const r1 = new Array(n).fill(0);
  for (let i = 1; i < n; i++) r1[i] = Math.log(c[i] / c[i - 1]);
  const ema = (p) => { const out = new Array(n).fill(NaN); const a = 2 / (p + 1); let e = c[0]; out[0] = e; for (let i = 1; i < n; i++) { e = a * c[i] + (1 - a) * e; out[i] = e; } return out; };
  const lv = v.map((x) => Math.log1p(x));
  const e12 = ema(12), e26 = ema(26), e20 = ema(20), e50 = ema(50), e100 = ema(100);
  const macd = new Array(n).fill(0); for (let i = 0; i < n; i++) macd[i] = e12[i] - e26[i];
  const sig = new Array(n).fill(NaN); { const a = 2 / 10; let s = macd[0]; sig[0] = s; for (let i = 1; i < n; i++) { s = a * macd[i] + (1 - a) * s; sig[i] = s; } }
  const hist = new Array(n).fill(0); for (let i = 0; i < n; i++) hist[i] = macd[i] - sig[i];
  // RSI(14) Wilder
  const rsi = new Array(n).fill(NaN);
  { let ag = 0, al = 0; for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1]; const up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= 14) { ag += up; al += dn; if (i === 14) { ag /= 14; al /= 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } else { ag = (ag * 13 + up) / 14; al = (al * 13 + dn) / 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } }
  // ATR(14) Wilder
  const atr = new Array(n).fill(NaN);
  { let a = 0; for (let i = 1; i < n; i++) { const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); if (i <= 14) { a += tr; if (i === 14) { a /= 14; atr[i] = a; } } else { a = (a * 13 + tr) / 14; atr[i] = a; } } }
  const bbSd = new Array(n).fill(NaN); { for (let i = 19; i < n; i++) bbSd[i] = Z(c, i, 20).sd; }
  const rows = [];
  const noise = { ac1: [], vr5: [], er20: [], entropy: [], trendR2: [] };
  for (let i = WARM; i < n - 1; i++) {
    if (!Number.isFinite(e100[i]) || !Number.isFinite(rsi[i])) continue;
    const sma20 = Z(c, i, 20).m;
    const bbPos = bbSd[i] > 0 ? (c[i] - sma20) / bbSd[i] : 0;
    const vol20 = Z(r1, i, 20).sd * 100, vol100 = Z(r1, i, 100).sd * 100;
    const volRatio = vol100 > 0 ? vol20 / vol100 : 1;
    // объём
    // объём
    const vz = Z(lv, i, 50);
    const volZ = vz.sd > 0 ? (lv[i] - vz.m) / vz.sd : 0;
    // efficiency ratio 20
    let sumAbs = 0; for (let j = i - 19; j <= i; j++) sumAbs += Math.abs(c[j] - c[j - 1]);
    const er20 = sumAbs > 0 ? Math.abs(c[i] - c[i - 20]) / sumAbs : 0;
    // autocorr lag1 за 50
    let sxy = 0, sxx = 0, syy = 0, mx = 0, my = 0; for (let j = i - 49; j <= i; j++) { mx += r1[j]; my += r1[j - 1]; } mx /= 50; my /= 50;
    for (let j = i - 49; j <= i; j++) { const a = r1[j] - mx, b = r1[j - 1] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    const ac1 = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
    // variance ratio(5) на окне 100
    let v1 = 0, v5 = 0, m1 = 0, m5 = 0, cnt = 0;
    for (let j = i - 99; j <= i; j++) { if (j - 5 >= 0) { m1 += r1[j]; m5 += Math.log(c[j] / c[j - 5]); cnt++; } }
    m1 /= cnt; m5 /= cnt;
    for (let j = i - 99; j <= i; j++) { if (j - 5 >= 0) { const a = r1[j] - m1, b = Math.log(c[j] / c[j - 5]) - m5; v1 += a * a; v5 += b * b; } }
    const vr5 = v1 > 0 ? (v5 / cnt) / (5 * (v1 / cnt)) : 1;
    // энтропия знаков за 50
    let up = 0; for (let j = i - 49; j <= i; j++) if (r1[j] > 0) up++;
    const p = up / 50; const entropy = (p > 0 ? -p * Math.log2(p) : 0) + (p < 1 ? -(1 - p) * Math.log2(1 - p) : 0);
    // серия
    let streak = 0; const sign = r1[i] >= 0 ? 1 : -1; for (let j = i; j >= 1; j--) { if ((r1[j] >= 0 ? 1 : -1) === sign) streak++; else break; }
    // диапазон
    let mn20 = Infinity, mx20 = -Infinity, mn100 = Infinity, mx100 = -Infinity;
    for (let j = i - 99; j <= i; j++) { if (j >= i - 19) { mn20 = Math.min(mn20, c[j]); mx20 = Math.max(mx20, c[j]); } mn100 = Math.min(mn100, c[j]); mx100 = Math.max(mx100, c[j]); }
    const pos20 = mx20 > mn20 ? (c[i] - mn20) / (mx20 - mn20) : 0.5;
    // R² тренда за 50 (линейная регрессия log c на t)
    let sx = 0, sy = 0, sxy2 = 0, sxx2 = 0, syy2 = 0;
    for (let j = i - 49; j <= i; j++) { const y = Math.log(c[j]); sx += j; sy += y; }
    const mX = sx / 50, mY = sy / 50;
    for (let j = i - 49; j <= i; j++) { const y = Math.log(c[j]); sxy2 += (j - mX) * (y - mY); sxx2 += (j - mX) ** 2; syy2 += (y - mY) ** 2; }
    const trendR2 = syy2 > 0 ? Math.min(1, (sxy2 * sxy2) / (sxx2 * syy2)) : 0;
    // F&G
    const fgRec = fngFn(t[i]); const fg = fgRec ? fgRec.v / 100 : 0.5;
    const fgPrev = fngFn(t[i] - 7 * 86400000); const fgChg7 = fgRec && fgPrev ? (fgRec.v - fgPrev.v) / 100 : 0;
    // funding
    const fr = fundFn(t[i]) * 10000, fr24 = fundSumFn(t[i]) * 10000;
    // время
    const hour = intraday ? (t[i] % 86400000) / 3600000 : 12;
    const hourSin = Math.sin(2 * Math.PI * hour / 24), hourCos = Math.cos(2 * Math.PI * hour / 24);
    const x = [
      r1[i] * 100, Math.log(c[i] / c[i - 3]) * 100, Math.log(c[i] / c[i - 10]) * 100, Math.log(c[i] / c[i - 20]) * 100,
      (rsi[i] - 50) / 50,
      atr[i] > 0 ? hist[i] / atr[i] : 0,
      bbPos,
      Math.log(c[i] / e20[i]), Math.log(c[i] / e50[i]), Math.log(c[i] / e100[i]),
      Math.log(e20[i] / e20[i - 5]), Math.log(e50[i] / e50[i - 5]),
      atr[i] / c[i] * 100,
      vol20, vol100, volRatio, volZ,
      er20, ac1, vr5, entropy, streak,
      pos20, Math.log(c[i] / mx100), Math.log(c[i] / mn100),
      h[i] > l[i] ? (c[i] - l[i]) / (h[i] - l[i]) : 0.5, (h[i] - l[i]) / c[i] * 100,
      trendR2,
      fg, fgChg7, fr, fr24, hourSin, hourCos,
    ];
    const y = c[i + 1] > c[i] ? 1 : 0;
    const ret = Math.log(c[i + 1] / c[i]);
    rows.push({ t: t[i], x, y, ret, r1: r1[i] });
    if (Number.isFinite(ac1)) noise.ac1.push(ac1);
    if (Number.isFinite(vr5)) noise.vr5.push(vr5);
    noise.er20.push(er20); noise.entropy.push(entropy); noise.trendR2.push(trendR2);
  }
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const summary = { n: rows.length, ac1: avg(noise.ac1), vr5: avg(noise.vr5), er20: avg(noise.er20), entropy: avg(noise.entropy), trendR2: avg(noise.trendR2) };
  return { rows, summary };
}

const F = (b15, bars, intraday) => buildRows(bars, fngAt, fundingAt, fundingSum24, intraday);
const data15 = F(bars15, bars15, true);
const data1h = F(bars15, bars1h, true);
const data1d = F(bars15, bars1d, false);
console.log("Признаков:", FEATS.length, "| строк 15m/1h/1d:", data15.rows.length, data1h.rows.length, data1d.rows.length);

// ---------- 4. Логистическая регрессия ----------
function trainLR(rows, from, to, epochs, lr, l2) {
  const D = rows[0].x.length, N = to - from;
  const mean = new Float64Array(D), sd = new Float64Array(D);
  for (let i = from; i < to; i++) { const x = rows[i].x; for (let j = 0; j < D; j++) mean[j] += x[j]; }
  for (let j = 0; j < D; j++) mean[j] /= N;
  for (let i = from; i < to; i++) { const x = rows[i].x; for (let j = 0; j < D; j++) { const d = x[j] - mean[j]; sd[j] += d * d; } }
  for (let j = 0; j < D; j++) sd[j] = Math.sqrt(sd[j] / N) || 1;
  const X = new Float64Array(N * D), Y = new Float64Array(N);
  for (let k = 0; k < N; k++) { const r = rows[from + k]; Y[k] = r.y; for (let j = 0; j < D; j++) X[k * D + j] = (r.x[j] - mean[j]) / sd[j]; }
  const w = new Float64Array(D); let b = 0;
  for (let e = 0; e < epochs; e++) {
    const g = new Float64Array(D); let gb = 0;
    for (let k = 0; k < N; k++) {
      let z = b; const off = k * D;
      for (let j = 0; j < D; j++) z += w[j] * X[off + j];
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      const err = p - Y[k]; gb += err;
      for (let j = 0; j < D; j++) g[j] += err * X[off + j];
    }
    for (let j = 0; j < D; j++) w[j] -= lr * (g[j] / N + l2 * w[j]);
    b -= lr * gb / N;
  }
  return { w, b, mean, sd };
}
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function predict(m, x) { let z = m.b; for (let j = 0; j < x.length; j++) z += m.w[j] * (x[j] - m.mean[j]) / m.sd[j]; return sigmoid(z); }

function auc(preds) {
  const a = preds.map((p) => ({ s: p.p, y: p.y })).sort((u, v) => u.s - v.s);
  let rankSum = 0, i = 0; const ranks = new Array(a.length);
  while (i < a.length) { let j = i; while (j + 1 < a.length && a[j + 1].s === a[i].s) j++; const r = (i + j) / 2 + 1; for (let k = i; k <= j; k++) ranks[k] = r; i = j + 1; }
  let nPos = 0, sumPos = 0;
  for (let k = 0; k < a.length; k++) { if (a[k].y === 1) { nPos++; sumPos += ranks[k]; } }
  const nNeg = a.length - nPos; if (!nPos || !nNeg) return 0.5;
  return (sumPos - nPos * (nPos + 1) / 2) / (nPos * nNeg);
}

function walkForward(name, rows, intervalMs, opts) {
  const n = rows.length;
  const testStart = Math.floor(n * opts.trainFrac);
  const block = Math.round(opts.blockDays * 86400000 / intervalMs);
  const preds = [];
  for (let bs = testStart; bs < n; bs += block) {
    const be = Math.min(n, bs + block);
    const from = Math.max(0, bs - opts.maxTrain);
    const m = trainLR(rows, from, bs, opts.epochs, opts.lr, 1e-3);
    for (let i = bs; i < be; i++) {
      const p = predict(m, rows[i].x);
      preds.push({ t: rows[i].t, p, y: rows[i].y, ret: rows[i].ret, r1: rows[i].r1, ok: (p >= 0.5 ? 1 : 0) === rows[i].y });
    }
  }
  const N = preds.length;
  const hit = preds.filter((p) => p.ok).length / N;
  const alwaysUp = preds.filter((p) => p.y === 1).length / N;
  const alwaysDown = 1 - alwaysUp;
  const momentum = preds.filter((p) => ((p.r1 >= 0 ? 1 : 0) === p.y)).length / N;
  const meanRev = preds.filter((p) => ((p.r1 >= 0 ? 0 : 1) === p.y)).length / N;
  const A = auc(preds);
  // PnL: долго/шорт по предсказанию; издержки на переворот позиции
  const pnl = (costRate) => {
    let eq = 0, cost = 0, prev = 0, flips = 0;
    for (const p of preds) {
      const pos = p.p >= 0.5 ? 1 : -1;
      if (pos !== prev) { cost += costRate; flips++; }
      eq += pos * p.ret - (pos !== prev ? costRate : 0);
      prev = pos;
    }
    return { gross: eq + cost, net: eq, cost, flips };
  };
  const p0 = pnl(0), p2 = pnl(0.0002), p10 = pnl(0.0010);
  const longReturn = preds.reduce((s, p) => s + p.ret, 0);
  if (longReturn !== undefined) { /* noop */ }
  const byYear = {};
  for (const p of preds) { const yr = new Date(p.t).getUTCFullYear(); (byYear[yr] ||= { n: 0, ok: 0 }); byYear[yr].n++; if (p.ok) byYear[yr].ok++; }
  for (const k of Object.keys(byYear)) byYear[k].hit = +(byYear[k].ok / byYear[k].n * 100).toFixed(2);
  // фильтр уверенности |p-0.5| >= 0.05
  const conf = preds.filter((p) => Math.abs(p.p - 0.5) >= 0.05);
  const confHit = conf.length ? conf.filter((p) => p.ok).length / conf.length : null;
  // веса (последняя модель на конце теста)
  const finalM = trainLR(rows, Math.max(0, n - opts.maxTrain), n, opts.epochs, opts.lr, 1e-3);
  const weights = FEATS.map((f, j) => ({ f, w: +finalM.w[j].toFixed(3) })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 8);
  return {
    name, n: N, rowsTotal: rows.length, hit: +(hit * 100).toFixed(2), baselines: { alwaysUp: +(alwaysUp * 100).toFixed(2), alwaysDown: +(alwaysDown * 100).toFixed(2), momentum: +(momentum * 100).toFixed(2), meanRev: +(meanRev * 100).toFixed(2), coin: 50 },
    auc: +A.toFixed(4),
    pnlGrossPct: +(p0.gross * 100).toFixed(2), pnlNet2bpPct: +(p2.net * 100).toFixed(2), pnlNet10bpPct: +(p10.net * 100).toFixed(2),
    flips: p0.flips, longHoldPct: +(longReturn * 100).toFixed(2),
    byYear, conf05: { n: conf.length, hit: confHit == null ? null : +(confHit * 100).toFixed(2) }, weights, preds,
  };
}

const results = {};
results["15m"] = walkForward("15m", data15.rows, 15 * 60000, { trainFrac: 0.4, blockDays: 30, maxTrain: 12000, epochs: 40, lr: 0.5 });
results["1h"] = walkForward("1h", data1h.rows, 3600000, { trainFrac: 0.4, blockDays: 30, maxTrain: 6000, epochs: 40, lr: 0.5 });
results["1d"] = walkForward("1d", data1d.rows, 86400000, { trainFrac: 0.4, blockDays: 30, maxTrain: 100000, epochs: 150, lr: 0.5 });

// ---------- 5. Слепая выборка для субагента ----------
// 40 дат из общей тестовой зоны, где есть строки 15m/1h/1d на 00:00 UTC.
const map15 = new Map(data15.rows.map((r) => [r.t, r]));
const map1h = new Map(data1h.rows.map((r) => [r.t, r]));
const map1d = new Map(data1d.rows.map((r) => [r.t, r]));
const t15 = Math.min(...[results["15m"].preds[0].t, results["1h"].preds[0].t, results["1d"].preds[0].t]);
const dayRows = data1d.rows.filter((r) => r.t >= t15 && r.t % 86400000 === 0);
const pick = [];
for (let k = 0; k < 40; k++) {
  const idx = Math.floor((k + 0.5) / 40 * dayRows.length);
  const r = dayRows[Math.min(dayRows.length - 1, idx)];
  if (r && map15.has(r.t) && map1h.has(r.t)) pick.push(r);
}
const blind = [], labels = {};
const featObj = (r) => { const o = {}; FEATS.forEach((f, j) => { o[f] = +r.x[j].toFixed(3); }); return o; };
for (let k = 0; k < pick.length; k++) {
  const r = pick[k]; const id = k + 1;
  const sig = (ms) => new Date(r.t + ms).toISOString();
  blind.push({ id, utc: new Date(r.t).toISOString(), signalTime: { h15: sig(15 * 60000), h1h: sig(3600000), h1d: sig(86400000) }, f15: featObj(map15.get(r.t)), f1h: featObj(map1h.get(r.t)), f1d: featObj(r) });
  labels[id] = { t: r.t, h15: map15.get(r.t).y, h1h: map1h.get(r.t).y, h1d: r.y };
}
fs.writeFileSync("data/eth-blind.json", JSON.stringify({ note: "Признаки без меток. Предсказать направление следующего бара для 15m/1h/1d: up/down.", rows: blind }));
fs.writeFileSync("data/eth-blind-labels.json", JSON.stringify(labels));

// ---------- 6. Сохранение ----------
const slim = {};
for (const [k, r] of Object.entries(results)) {
  slim[k] = { ...r, preds: undefined };
  // распределение вероятностей
  const ps = r.preds.map((p) => p.p);
  slim[k].probMean = +(ps.reduce((s, x) => s + x, 0) / ps.length).toFixed(3);
  slim[k].probMin = +Math.min(...ps).toFixed(3); slim[k].probMax = +Math.max(...ps).toFixed(3);
  slim[k].predCount = r.preds.length;
}
const out = {
  generatedAt: new Date().toISOString(),
  data: { source: "Binance ETHUSDT 15m spot", from: new Date(bars15[0].t).toISOString(), to: new Date(bars15[bars15.length - 1].t).toISOString(), bars15: bars15.length, bars1h: bars1h.length, bars1d: bars1d.length },
  features: FEATS, warmupBars: WARM,
  noise: { "15m": data15.summary, "1h": data1h.summary, "1d": data1d.summary },
  results: slim,
  blindRows: blind.length,
};
fs.writeFileSync("data/eth-predict-results.json", JSON.stringify(out, null, 2));

console.log("\n=== ИТОГИ WALK-FORWARD ===");
for (const [k, r] of Object.entries(results)) {
  console.log(`${k.padEnd(3)} n=${r.n} | hit ${r.hit}% (up ${r.baselines.alwaysUp} down ${r.baselines.alwaysDown} mom ${r.baselines.momentum} mr ${r.baselines.meanRev}) | AUC ${r.auc} | PnL gross ${r.pnlGrossPct}% net2bp ${r.pnlNet2bpPct}% net10bp ${r.pnlNet10bpPct}% flips ${r.flips} | conf05 n=${r.conf05.n} hit=${r.conf05.hit}% | byYear ${JSON.stringify(r.byYear)}`);
}
console.log("\nШум (средние):", JSON.stringify(out.noise, null, 0));
console.log("Слепая выборка: data/eth-blind.json,", blind.length, "строк; метки: data/eth-blind-labels.json");
