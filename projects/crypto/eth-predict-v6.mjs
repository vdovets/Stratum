#!/usr/bin/env node
// eth-predict-v2.mjs — единая машина прогноза ETH: все наработки в одном наборе признаков.
// База (34): тренд/вола/объём/уровни/шум/F&G/funding/время.
// Свечи (18): полая/не полая, тело/хвосты, дожи, молот, падающая звезда, поглощения, марубозу,
//             три солдата/вороны, inside bar, длинные хвосты, пин-бары.
// Позиционирование ETH (12): OI (лог), ΔOI 1ч/4ч/24ч, OI z-score, long/short розницы и топ-трейдеров,
//             taker buy/sell, изменения LS за 4ч, средний taker за 1ч.
// BTC-контекст (7): доходности BTC 15м/1ч/4ч, вола 5ч, long/short и taker BTC, ΔOI BTC 4ч.
// Модель: L2-логистика, walk-forward блоками 30 дней; сравнение base(34) vs full(71);
// горизонты 15m / 1h / 1d (каждый на своих барах: ETH 15m, ресемпл 1h, ресемпл 1d).
// Данные: data/eth-15m-3y.json, data/btc-15m-3y.json, data/metrics15-{ETH,BTC}USDT.json,
//         alternative.me F&G, Binance fapi funding ETHUSDT.
// Запуск: node eth-predict-v2.mjs
import fs from "node:fs";

// ---------- 0. утилиты ----------
async function getJSON(url) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status === 418) { await new Promise(z => setTimeout(z, 2500 * (i + 1))); last = new Error("HTTP " + r.status); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
      return await r.json();
    } catch (e) { last = e; await new Promise(z => setTimeout(z, 700 * (i + 1))); }
  }
  throw last;
}
function loadBars(path) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  // последний бар мог быть неполным на момент загрузки кэша
  if (cs.length && j.fetchedAt && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
  return cs.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}
function resample(b15, ms) {
  const m = new Map();
  for (const b of b15) {
    const k = Math.floor(b.t / ms) * ms, g = m.get(k);
    if (!g) m.set(k, { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, n: 1 });
    else { g.h = Math.max(g.h, b.h); g.l = Math.min(g.l, b.l); g.c = b.c; g.v += b.v; g.n++; }
  }
  let out = [...m.values()].sort((a, b) => a.t - b.t);
  if (out.length && out[out.length - 1].n < Math.round(ms / 900000)) out = out.slice(0, -1);
  return out;
}

// ---------- 1. данные ----------
const START = Date.parse("2023-12-22T00:00:00Z");
let bars15 = loadBars("data/eth-15m-3y.json");
const btc15 = loadBars("data/btc-15m-3y.json");
console.log("ETH 15m:", bars15.length, "| BTC 15m:", btc15.length);

const fngRaw = (await getJSON("https://api.alternative.me/fng/?limit=0&format=json")).data || [];
const fng = fngRaw.map(x => ({ day: Number(x.timestamp) * 1000, v: Number(x.value) })).sort((a, b) => a.day - b.day);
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
  console.log("Funding записей:", funding.length, "| F&G дней:", fng.length);
} catch (e) { console.log("Funding недоступен:", e.message); }
// денежная масса: стейблкоины (DeFiLlama), дневные; для бара — завершённый предыдущий день
const stRaw = JSON.parse(fs.readFileSync("data/stablecoins-daily.json", "utf8")).rows;
const stByDay = new Map(stRaw.map(([t, u]) => [Math.floor(t / 86400000) * 86400000, u]));
const stDays = [...stByDay.keys()].sort((a, b) => a - b);
const stFeat = new Map();
for (let i = 0; i < stDays.length; i++) {
  const d = stDays[i], u = stByDay.get(d);
  const u1 = stByDay.get(d - 86400000), u7 = stByDay.get(d - 7 * 86400000), u30 = stByDay.get(d - 30 * 86400000);
  if (!u1 || !u7 || !u30) continue;
  const c1 = u / u1 - 1, c7 = u / u7 - 1, c30 = u / u30 - 1;
  let s = 0, s2 = 0, cnt = 0;
  for (let k = i - 90; k <= i; k++) { if (k < 0) continue; const dk = stDays[k]; if (dk < d - 90 * 86400000) continue; const uk = stByDay.get(dk), uk30 = stByDay.get(dk - 30 * 86400000); if (!uk || !uk30) continue; const ch = uk / uk30 - 1; s += ch; s2 += ch * ch; cnt++; }
  const m = s / cnt, sd = Math.sqrt(Math.max(0, s2 / cnt - m * m));
  stFeat.set(d, [Math.log(u), c1, c7, c30, sd > 0 ? (c30 - m) / sd : 0]);
}
function stAt(t) { const d = Math.floor(t / 86400000) * 86400000 - 86400000; return stFeat.get(d) || null; }

// ---------- v4: внешние дневные слои (ончейн BTC, макро, опционы, премии); для бара — предыдущий завершённый день ----------
const v4raw = JSON.parse(fs.readFileSync("data/v4-external-daily.json", "utf8"));
const v4Day = t => Math.floor(t / 86400000) * 86400000;
const v4Map = arr => { const m = new Map(); for (const [t, v] of arr || []) m.set(v4Day(t), +v); return m; };
const mHr = v4Map(v4raw.onchain["hash-rate"]), mDiff = v4Map(v4raw.onchain["difficulty"]), mPool = v4Map(v4raw.onchain["mempool-size"]), mRev = v4Map(v4raw.onchain["miners-revenue"]);
const mDxy = v4Map(v4raw.fred["DTWEXBGS"]), mUs10 = v4Map(v4raw.fred["DGS10"]), mWalcl = v4Map(v4raw.fred["WALCL"]), mRrp = v4Map(v4raw.fred["RRPONTSYD"]), mTga = v4Map(v4raw.fred["WTREGEN"]), mM2 = v4Map(v4raw.fred["M2SL"]), mSpx = v4Map(v4raw.fred["SP500"]), mKrw = v4Map(v4raw.fred["DEXKOUS"]);
const mDvol = v4Map(v4raw.dvol), mCb = v4Map(v4raw.coinbase), mUp = v4Map(v4raw.upbit), mBn = v4Map(v4raw.binanceDaily);
const V4_NEW = ["oc_hashLog", "oc_hashChg30", "oc_hashRibbon", "oc_hashZ90", "oc_diffChg30", "oc_priceDiffZ", "oc_puell", "oc_mempoolZ", "oc_mempoolChg7", "oc_minerRevZ", "mc_dxyLog", "mc_dxyChg30", "mc_dxyZ90", "mc_us10y", "mc_us10yChg30", "mc_netLiqLog", "mc_netLiqChg30", "mc_netLiqZ90", "mc_m2Chg30", "mc_spxLog", "mc_spxChg30", "mc_spxZ90", "opt_dvol", "opt_dvolChg7", "opt_dvolZ90", "pr_coinbase", "pr_coinbaseZ30", "pr_kimchi", "pr_kimchiZ30"];
const v4Feat = new Map();
{
  const start = v4Day(Date.parse("2021-12-01T00:00:00Z")), end = v4Day(Date.parse("2026-12-23T00:00:00Z"));
  const days = []; for (let d = start; d < end; d += 86400000) days.push(d);
  const N = days.length;
  const series = (m) => { const a = new Array(N).fill(NaN); let last = NaN; for (let i = 0; i < N; i++) { const v = m.get(days[i]); if (v != null && Number.isFinite(v)) last = v; a[i] = last; } return a; };
  const sHr = series(mHr), sDiff = series(mDiff), sPool = series(mPool), sRev = series(mRev);
  const sDxy = series(mDxy), sUs10 = series(mUs10), sWalcl = series(mWalcl), sRrp = series(mRrp), sTga = series(mTga), sM2 = series(mM2), sSpx = series(mSpx), sKrw = series(mKrw);
  const sDvol = series(mDvol), sCb = series(mCb), sUp = series(mUp), sBn = series(mBn);
  const sNet = days.map((_, i) => (Number.isFinite(sWalcl[i]) && Number.isFinite(sTga[i]) && Number.isFinite(sRrp[i])) ? sWalcl[i] - sTga[i] - sRrp[i] * 1000 : NaN);
  const logS = a => a.map(x => Number.isFinite(x) && x > 0 ? Math.log(x) : NaN);
  const sHrL = logS(sHr), sDiffL = logS(sDiff), sDxyL = logS(sDxy), sSpxL = logS(sSpx), sNetL = logS(sNet), sM2L = logS(sM2), sPoolL = logS(sPool), sRevL = logS(sRev), sCbL = logS(sCb), sBnL = logS(sBn), sDvolL = logS(sDvol), sUpL = logS(sUp), sKrwL = logS(sKrw), sPriceL = logS(sBn);
  const sPd = sPriceL.map((x, i) => Number.isFinite(x) && Number.isFinite(sDiffL[i]) ? x - sDiffL[i] : NaN);
  const ma = (a, i, w) => { let s = 0, c = 0; for (let j = Math.max(0, i - w + 1); j <= i; j++) if (Number.isFinite(a[j])) { s += a[j]; c++; } return c === w ? s / w : NaN; };
  const zWin = (a, i, w) => { let s = 0, s2 = 0, c = 0; for (let j = Math.max(0, i - w + 1); j <= i; j++) { const x = a[j]; if (Number.isFinite(x)) { s += x; s2 += x * x; c++; } } if (c < w) return NaN; const mu = s / c, sd = Math.sqrt(Math.max(0, s2 / c - mu * mu)); return sd > 0 ? (a[i] - mu) / sd : 0; };
  const g = (a, i, k) => { const x0 = a[i], xk = i - k >= 0 ? a[i - k] : NaN; return Number.isFinite(x0) && Number.isFinite(xk) && x0 > 0 && xk > 0 ? Math.log(x0 / xk) : 0; };
  const num = x => Number.isFinite(x) ? x : 0;
  const sCbPrem = sCbL.map((x, i) => Number.isFinite(x) && Number.isFinite(sBnL[i]) && sBnL[i] > 0 ? x - sBnL[i] : NaN);
  const sKim = sUpL.map((x, i) => Number.isFinite(x) && Number.isFinite(sKrwL[i]) && sKrwL[i] > 0 && Number.isFinite(sBnL[i]) && sBnL[i] > 0 ? x - sKrwL[i] - sBnL[i] : NaN);
  for (let i = 0; i < N; i++) {
    const hrMa30 = ma(sHr, i, 30), hrMa60 = ma(sHr, i, 60);
    const rib = Number.isFinite(hrMa30) && Number.isFinite(hrMa60) && hrMa60 > 0 ? hrMa30 / hrMa60 - 1 : NaN;
    const revMa365 = ma(sRevL, i, 365);
    const puell = Number.isFinite(sRevL[i]) && Number.isFinite(revMa365) ? sRevL[i] - revMa365 : NaN;
    const v = [
      num(sHrL[i]), num(g(sHr, i, 30)), num(rib), num(zWin(sHrL, i, 90)),
      num(g(sDiff, i, 30)), num(zWin(sPd, i, 90)), num(puell), num(zWin(sPoolL, i, 30)), num(g(sPool, i, 7)), num(zWin(sRevL, i, 90)),
      num(sDxyL[i]), num(g(sDxy, i, 30)), num(zWin(sDxyL, i, 90)), num(sUs10[i]), num(Number.isFinite(sUs10[i]) && Number.isFinite(sUs10[i - 30]) ? sUs10[i] - sUs10[i - 30] : NaN),
      num(sNetL[i]), num(g(sNet, i, 30)), num(zWin(sNetL, i, 90)), num(g(sM2, i, 30)), num(sSpxL[i]), num(g(sSpx, i, 30)), num(zWin(sSpxL, i, 90)),
      num(sDvol[i]), num(g(sDvol, i, 7)), num(zWin(sDvolL, i, 90)),
      num(sCbPrem[i]), num(zWin(sCbPrem, i, 30)), num(sKim[i]), num(zWin(sKim, i, 30)),
    ];
    v4Feat.set(days[i], v);
  }
}
function v4At(t) { return v4Feat.get(v4Day(t) - 86400000) || new Array(V4_NEW.length).fill(0); }
function fngAt(t) {
  const dayStart = Math.floor(t / 86400000) * 86400000;
  let lo = 0, hi = fng.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (fng[m].day < dayStart) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans >= 0 ? fng[ans] : null;
}
function fundingAt(t) { let lo = 0, hi = funding.length - 1, ans = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (funding[m][0] <= t) { ans = m; lo = m + 1; } else hi = m - 1; } return ans >= 0 ? funding[ans][1] : 0; }
function fundingSum24(t) { let s = 0; for (let i = funding.length - 1; i >= 0; i--) { if (funding[i][0] > t) continue; if (funding[i][0] < t - 86400000) break; s += funding[i][1]; } return s; }

// метрики 15m: плотные массивы
function loadMetrics(sym) {
  const j = JSON.parse(fs.readFileSync(`data/metrics15-${sym}.json`, "utf8"));
  const from = Date.parse(j.from);
  const rows = j.rows;
  const col = k => rows.map(r => r[k]);
  return { from, rows, oiUsd: col(1), oi: col(2), cntTop: col(3), sumTop: col(4), cntLS: col(5), taker: col(6), idxOf: t => { const i = (t - from) / 900000; return Number.isInteger(i) && i >= 0 && i < rows.length ? i : -1; } };
}
const mEth = loadMetrics("ETHUSDT"), mBtc = loadMetrics("BTCUSDT");
// BTC close по 15m (ключ — время открытия бара)
const btcClose = new Map(btc15.map(b => [b.t, b.c]));
// BTC 15m доходности для волатильности
function btcFeatures(tc, mB) {
  const c0 = btcClose.get(tc), c15 = btcClose.get(tc - 900000), c1h = btcClose.get(tc - 3600000), c4h = btcClose.get(tc - 4 * 3600000);
  if (!c0 || !c15 || !c1h || !c4h) return null;
  let r15 = [], ok = true;
  for (let j = 0; j < 20; j++) { const a = btcClose.get(tc - j * 900000), b = btcClose.get(tc - (j + 1) * 900000); if (!a || !b) { ok = false; break; } r15.push(Math.log(a / b)); }
  if (!ok) return null;
  const mean = r15.reduce((a, b) => a + b, 0) / r15.length; const sd = Math.sqrt(r15.reduce((a, b) => a + (b - mean) ** 2, 0) / r15.length);
  const ib = mB.idxOf(tc); if (ib < 16) return null;
  const oiNow = mB.oiUsd[ib], oi4h = mB.oiUsd[ib - 16]; if (oiNow == null || oi4h == null || mB.cntLS[ib] == null || mB.taker[ib] == null) return null;
  return [Math.log(c0 / c15) * 100, Math.log(c0 / c1h) * 100, Math.log(c0 / c4h) * 100, sd * 100, mB.cntLS[ib], mB.taker[ib], oiNow / oi4h - 1];
}

// ---------- 2. признаки ----------
const FEATS_BASE = ["r1", "r3", "r10", "r20", "rsi14", "macdHist", "bbPos", "ema20", "ema50", "ema100", "ema20slope", "ema50slope", "atrPct", "vol20", "vol100", "volRatio", "volZ", "er20", "ac1_50", "vr5_100", "entropy50", "streak", "pos20", "distHi100", "distLo100", "wickPos", "rangePct", "trendR2_50", "fg", "fgChg7", "funding", "funding24", "hourSin", "hourCos"];
const FEATS_EXTRA = ["bull", "bodyPct", "uWickPct", "lWickPct", "doji", "hammerDn", "shootStarUp", "bullEngulf", "bearEngulf", "marubozuBull", "marubozuBear", "threeWhite", "threeBlack", "insideBar", "longLowerWick", "longUpperWick", "pinBull", "pinBear", "logOI", "oiCChg4", "oiCChg16", "oiCChg96", "oiZ96", "cntTopLS", "sumTopLS", "cntLS", "takerLS", "dCntLS16", "dTopPos16", "takerMean4", "btc_r15m", "btc_r1h", "btc_r4h", "btc_vol5h", "btc_cntLS", "btc_takerLS", "btc_oiChg4h", "gt_div", "gt_lsZ96", "gt_lsChg24", "gt_fundOI", "gt_crowdMom", "gt_topPain", "st_logTotal", "st_chg1d", "st_chg7d", "st_chg30d", "st_z30", "pUp200", "pUpRSI", "pUpVol", "pUpFG"];
const FEATS_V4 = V4_NEW;
const V5_NEW = ["stochRsi", "willR", "adx14", "diDiff", "obvZ", "obvSlope", "adlZ", "cmf20", "rvol", "ichKijun", "ichCloud", "mayer200", "piCycleGap"];
const FEATS_V5 = V5_NEW;
const V6_NEW = ["wt1", "wtCross", "wtRangePos", "mfi", "mfiChg4", "sqzOn", "sqzDur", "sqzMom", "sqzMomSlope", "vpPocDist", "vpVaPos", "vpVaWidth", "smcHighDist", "smcLowDist", "smcRangePos", "fvgUp", "fvgDn", "sweepLow", "sweepHigh", "smcBos", "kcPos", "bbKcRatio", "donPos20", "hmaDist", "haTrend", "garchVol", "garchRatio", "kfResid", "kfSlope", "pivDist"];
const FEATS_V6 = V6_NEW;
const FEATS = [...FEATS_BASE, ...FEATS_EXTRA, ...FEATS_V4, ...FEATS_V5, ...FEATS_V6];
const WARM = 120;
const Z = (arr, i, w) => { let s = 0, s2 = 0; for (let j = i - w + 1; j <= i; j++) { const x = arr[j]; s += x; s2 += x * x; } const m = s / w; return { m, sd: Math.sqrt(Math.max(0, s2 / w - m * m)) }; };

function buildDataset(bars, intervalMs, intraday) {
  const n = bars.length;
  const c = bars.map(b => b.c), h = bars.map(b => b.h), l = bars.map(b => b.l), o = bars.map(b => b.o), v = bars.map(b => b.v), t = bars.map(b => b.t);
  // --- база ---
  const r1 = new Array(n).fill(0); for (let i = 1; i < n; i++) r1[i] = Math.log(c[i] / c[i - 1]);
  const ema = (p) => { const out = new Array(n).fill(NaN); const a = 2 / (p + 1); let e = c[0]; out[0] = e; for (let i = 1; i < n; i++) { e = a * c[i] + (1 - a) * e; out[i] = e; } return out; };
  const lv = v.map(x => Math.log1p(x));
  const e12 = ema(12), e26 = ema(26), e20 = ema(20), e50 = ema(50), e100 = ema(100);
  const macd = new Array(n).fill(0); for (let i = 0; i < n; i++) macd[i] = e12[i] - e26[i];
  const sig = new Array(n).fill(NaN); { const a = 2 / 10; let s = macd[0]; sig[0] = s; for (let i = 1; i < n; i++) { s = a * macd[i] + (1 - a) * s; sig[i] = s; } }
  const hist = new Array(n).fill(0); for (let i = 0; i < n; i++) hist[i] = macd[i] - sig[i];
  const rsi = new Array(n).fill(NaN); { let ag = 0, al = 0; for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= 14) { ag += up; al += dn; if (i === 14) { ag /= 14; al /= 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } else { ag = (ag * 13 + up) / 14; al = (al * 13 + dn) / 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } }
  const atr = new Array(n).fill(NaN); { let a = 0; for (let i = 1; i < n; i++) { const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); if (i <= 14) { a += tr; if (i === 14) { a /= 14; atr[i] = a; } } else { a = (a * 13 + tr) / 14; atr[i] = a; } } }
  const bbSd = new Array(n).fill(NaN); for (let i = 19; i < n; i++) bbSd[i] = Z(c, i, 20).sd;

  // --- свечи (по барам этого таймфрейма) ---
  const CF = []; for (let i = 0; i < n; i++) { const rng = h[i] - l[i], body = Math.abs(c[i] - o[i]), up = h[i] - Math.max(o[i], c[i]), dn = Math.min(o[i], c[i]) - l[i]; CF.push({ rng, body, up, dn, bull: c[i] > o[i], bear: c[i] < o[i], bp: rng > 0 ? body / rng : 0, upP: rng > 0 ? up / rng : 0, dnP: rng > 0 ? dn / rng : 0 }); }
  const trend5 = (i) => i < 6 ? 0 : Math.log(c[i - 1] / c[i - 6]);
  const candleArr = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const f = CF[i], p = CF[i - 1], p2 = CF[i - 2]; const tr = trend5(i);
    const hammerShape = f.bp <= 0.35 && f.dn >= 2 * f.body && f.up <= Math.max(f.body, 0.1 * f.rng);
    const starShape = f.bp <= 0.35 && f.up >= 2 * f.body && f.dn <= Math.max(f.body, 0.1 * f.rng);
    candleArr[i] = [
      f.bull ? 1 : 0, f.bp * 100, f.upP * 100, f.dnP * 100,
      (f.rng > 0 && f.bp <= 0.1) ? 1 : 0,
      (hammerShape && tr < 0) ? 1 : 0, (starShape && tr > 0) ? 1 : 0,
      (p && p.bear && f.bull && c[i] >= o[i - 1] && o[i] <= c[i - 1] && f.body > p.body) ? 1 : 0,
      (p && p.bull && f.bear && c[i] <= o[i - 1] && o[i] >= c[i - 1] && f.body > p.body) ? 1 : 0,
      (f.bull && f.bp >= 0.9) ? 1 : 0, (f.bear && f.bp >= 0.9) ? 1 : 0,
      (i >= 2 && f.bull && p.bull && p2.bull && c[i] > c[i - 1] && c[i - 1] > c[i - 2] && f.bp >= 0.4 && p.bp >= 0.4 && p2.bp >= 0.4) ? 1 : 0,
      (i >= 2 && f.bear && p.bear && p2.bear && c[i] < c[i - 1] && c[i - 1] < c[i - 2] && f.bp >= 0.4 && p.bp >= 0.4 && p2.bp >= 0.4) ? 1 : 0,
      (i >= 1 && h[i] < h[i - 1] && l[i] > l[i - 1]) ? 1 : 0,
      f.dnP >= 0.6 ? 1 : 0, f.upP >= 0.6 ? 1 : 0,
      (f.dn >= 2 * f.body && f.dnP >= 0.6) ? 1 : 0, (f.up >= 2 * f.body && f.upP >= 0.6) ? 1 : 0,
    ];
  }
  // --- метрики ETH и BTC-контекст на бар (тейк-профит по времени закрытия −15м) ---
  const mArr = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const tc = t[i] + intervalMs - 900000;
    const ie = mEth.idxOf(tc); if (ie < 96) continue;
    const oi = mEth.oiUsd[ie]; if (oi == null || mEth.oiUsd[ie - 4] == null || mEth.oiUsd[ie - 16] == null || mEth.oiUsd[ie - 96] == null) continue;
    if (mEth.cntTop[ie] == null || mEth.sumTop[ie] == null || mEth.cntLS[ie] == null || mEth.taker[ie] == null) continue;
    const z = Z(mEth.oiUsd, ie, 96);
    let tmean = 0, cnt = 0; for (let j = ie - 3; j <= ie; j++) { if (mEth.taker[j] != null) { tmean += mEth.taker[j]; cnt++; } }
    if (!cnt) continue;
    const bf = btcFeatures(tc, mBtc); if (!bf) continue;
    const zls = Z(mEth.cntLS, ie, 96);
    const k24 = Math.round(86400000 / intervalMs);
    const r24 = i >= k24 ? Math.log(c[i] / c[i - k24]) : 0;
    const lsVal = mEth.cntLS[ie], topVal = mEth.sumTop[ie];
    const gt = [
      topVal - lsVal,
      zls.sd > 0 ? (lsVal - zls.m) / zls.sd : 0,
      lsVal - mEth.cntLS[ie - 96],
      fundingSum24(t[i]) * 10000 * Math.log(oi),
      (r24 >= 0 ? 1 : -1) * (lsVal - 1),
      (topVal - 1) * r24,
    ];
    mArr[i] = [
      Math.log(oi), mEth.oi[ie] / mEth.oi[ie - 4] - 1, mEth.oi[ie] / mEth.oi[ie - 16] - 1, mEth.oi[ie] / mEth.oi[ie - 96] - 1,
      z.sd > 0 ? (oi - z.m) / z.sd : 0,
      mEth.cntTop[ie], mEth.sumTop[ie], mEth.cntLS[ie], mEth.taker[ie],
      mEth.cntLS[ie] - mEth.cntLS[ie - 16], mEth.sumTop[ie] - mEth.sumTop[ie - 16], tmean / cnt,
      ...bf,
      ...gt,
    ];
  }

  // --- строки ---
  // денежная масса по барам
  const stArr = new Array(n).fill(null);
  for (let i = 0; i < n; i++) stArr[i] = stAt(t[i]);
  // внешние слои v4 (ончейн/макро/опционы/премии) по предыдущему завершённому дню
  const v4Arr = new Array(n).fill(null);
  for (let i = 0; i < n; i++) v4Arr[i] = v4At(t[i]);
  // вероятности: эмпирические условные частоты по прошлым барам (без будущего)
  const yUp = new Array(n).fill(0); for (let j = 0; j + 1 < n; j++) yUp[j] = c[j + 1] > c[j] ? 1 : 0;
  const upPref = new Int32Array(n + 1); for (let j = 0; j < n; j++) upPref[j + 1] = upPref[j] + yUp[j];
  const rsiB = new Array(n), volB = new Array(n), fgB = new Array(n);
  const vScale = Math.sqrt(intervalMs / 900000);
  const volEdges = [0.2, 0.35, 0.55, 0.9].map(x => x * vScale);
  for (let i = 0; i < n; i++) {
    rsiB[i] = rsi[i] == null || !Number.isFinite(rsi[i]) ? -1 : Math.max(0, Math.min(9, Math.floor(rsi[i] / 10)));
    const v20 = Z(r1, i, 20).sd * 100;
    volB[i] = v20 < volEdges[0] ? 0 : v20 < volEdges[1] ? 1 : v20 < volEdges[2] ? 2 : v20 < volEdges[3] ? 3 : 4;
    const fgRec = fngAt(t[i]); const fg = fgRec ? fgRec.v / 100 : 0.5;
    fgB[i] = Math.max(0, Math.min(3, Math.floor(fg * 4)));
  }
  function prefFor(buckets, B) {
    const cnt = [], upB = [];
    for (let b = 0; b < B; b++) { const pc = new Int32Array(n + 1), pu = new Int32Array(n + 1); for (let i = 0; i < n; i++) { pc[i + 1] = pc[i] + (buckets[i] === b ? 1 : 0); pu[i + 1] = pu[i] + (buckets[i] === b ? yUp[i] : 0); } cnt.push(pc); upB.push(pu); }
    return { cnt, up: upB };
  }
  const prefR = prefFor(rsiB, 10), prefV = prefFor(volB, 5), prefF = prefFor(fgB, 4);
  const probArr = new Array(n);
  for (let i = 0; i < n; i++) {
    const j0 = Math.max(0, i - 200); const p200 = i > 0 ? (upPref[i] - upPref[j0]) / (i - j0) : 0.5;
    const lo = Math.max(0, i - 2000);
    const cond = (pref, b) => { if (b < 0) return p200; const cB = pref.cnt[b][i] - pref.cnt[b][lo]; const uB = pref.up[b][i] - pref.up[b][lo]; return cB >= 20 ? uB / cB : p200; };
    probArr[i] = [p200, cond(prefR, rsiB[i]), cond(prefV, volB[i]), cond(prefF, fgB[i])];
  }
  // --- v5 классика: дневные серии (Mayer/Pi Cycle) и накопительные массивы ---
  const dMap = new Map(); for (const b of bars) dMap.set(Math.floor(b.t / 86400000) * 86400000, b.c);
  const dks = [...dMap.keys()].sort((a, b) => a - b), dcs = dks.map(d => dMap.get(d));
  const smaW = (a, w) => a.map((_, i) => { if (i < w - 1) return NaN; let s = 0; for (let j = i - w + 1; j <= i; j++) s += a[j]; return s / w; });
  const dS111 = smaW(dcs, 111), dS200 = smaW(dcs, 200), dS350 = smaW(dcs, 350);
  const dMayer = new Map(), dPi = new Map();
  for (let i = 0; i < dks.length; i++) { if (Number.isFinite(dS200[i]) && dS200[i] > 0) dMayer.set(dks[i], dcs[i] / dS200[i] - 1); if (Number.isFinite(dS111[i]) && Number.isFinite(dS350[i]) && dS350[i] > 0) dPi.set(dks[i], dS111[i] / (2 * dS350[i]) - 1); }
  const dLag = (map, t) => { const d = Math.floor(t / 86400000) * 86400000 - 86400000; const v = map.get(d); return v == null ? 0 : v; };
  const obv = new Array(n).fill(0), adl = new Array(n).fill(0);
  for (let i = 1; i < n; i++) { obv[i] = obv[i - 1] + (c[i] > c[i - 1] ? 1 : c[i] < c[i - 1] ? -1 : 0) * v[i]; adl[i] = adl[i - 1] + (h[i] > l[i] ? ((2 * c[i] - h[i] - l[i]) / (h[i] - l[i])) * v[i] : 0); }
  const plusDI = new Array(n).fill(NaN), minusDI = new Array(n).fill(NaN), adxArr = new Array(n).fill(NaN), DX = new Array(n).fill(NaN);
  { let trS = 0, pS = 0, mS = 0; for (let i = 1; i < n; i++) { const up = h[i] - h[i - 1], dn = l[i - 1] - l[i]; const pdm = (up > dn && up > 0) ? up : 0, mdm = (dn > up && dn > 0) ? dn : 0; const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); if (i <= 14) { trS += tr; pS += pdm; mS += mdm; if (i === 14) { const pdi = trS > 0 ? 100 * pS / trS : 0, mdi = trS > 0 ? 100 * mS / trS : 0; plusDI[i] = pdi; minusDI[i] = mdi; DX[i] = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; } } else { trS = trS - trS / 14 + tr; pS = pS - pS / 14 + pdm; mS = mS - mS / 14 + mdm; const pdi = trS > 0 ? 100 * pS / trS : 0, mdi = trS > 0 ? 100 * mS / trS : 0; plusDI[i] = pdi; minusDI[i] = mdi; DX[i] = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; } } }
  { let s = 0; for (let i = 14; i < 28 && i < n; i++) s += DX[i]; if (n > 27) { adxArr[27] = s / 14; for (let i = 28; i < n; i++) adxArr[i] = (adxArr[i - 1] * 13 + DX[i]) / 14; } }
  // --- v6: открытые системы (WaveTrend/Squeeze/VP/SMC/Keltner/Donchian/HMA/HA/GARCH/Kalman/пивот) ---
  const emaA = (a, p) => { const out = new Array(n).fill(NaN); const al = 2 / (p + 1); let e = a[0]; out[0] = e; for (let i = 1; i < n; i++) { e = al * a[i] + (1 - al) * e; out[i] = e; } return out; };
  const hlc3 = new Array(n); for (let i = 0; i < n; i++) hlc3[i] = (h[i] + l[i] + c[i]) / 3;
  const esaV = emaA(hlc3, 10), devA = new Array(n); for (let i = 0; i < n; i++) devA[i] = Math.abs(hlc3[i] - esaV[i]);
  const dArrV = emaA(devA, 10), ciV = new Array(n); for (let i = 0; i < n; i++) { const dd = dArrV[i]; ciV[i] = dd > 1e-12 ? (hlc3[i] - esaV[i]) / (0.015 * dd) : 0; }
  const wt1A = emaA(ciV, 21), wt2A = new Array(n).fill(NaN); for (let i = 3; i < n; i++) wt2A[i] = (wt1A[i] + wt1A[i - 1] + wt1A[i - 2] + wt1A[i - 3]) / 4;
  const mfiA = new Array(n).fill(50); { const tp = new Array(n), mf = new Array(n); for (let i = 0; i < n; i++) { tp[i] = (h[i] + l[i] + c[i]) / 3; mf[i] = tp[i] * v[i]; } let pos = 0, neg = 0; for (let i = 1; i < n; i++) { const up = tp[i] > tp[i - 1]; if (i <= 14) { if (up) pos += mf[i]; else neg += mf[i]; if (i === 14) mfiA[i] = pos + neg > 0 ? 100 * pos / (pos + neg) : 50; } else { const j = i - 14; if (tp[j] > tp[j - 1]) pos -= mf[j]; else neg -= mf[j]; if (up) pos += mf[i]; else neg += mf[i]; mfiA[i] = pos + neg > 0 ? 100 * pos / (pos + neg) : 50; } } }
  const sqzOnA = new Array(n).fill(0), sqzDurA = new Array(n).fill(0), sqzMomA = new Array(n).fill(0), sqzMomSlopeA = new Array(n).fill(0);
  { const src = new Array(n).fill(0), momA = new Array(n).fill(NaN); let run = 0; for (let i = 0; i < n; i++) { if (i < 20) continue; let hh = -Infinity, ll = Infinity, s = 0, s2 = 0, aSum = 0; for (let j = i - 19; j <= i; j++) { hh = Math.max(hh, h[j]); ll = Math.min(ll, l[j]); s += c[j]; s2 += c[j] * c[j]; aSum += Number.isFinite(atr[j]) ? atr[j] : 0; } const m = s / 20, sd = Math.sqrt(Math.max(0, s2 / 20 - m * m)); src[i] = c[i] - ((hh + ll) / 2 + m) / 2; const atr20 = aSum / 20; const on = (m + 2 * sd < m + 1.5 * atr20) && (m - 2 * sd > m - 1.5 * atr20); sqzOnA[i] = on ? 1 : 0; run = on ? run + 1 : 0; sqzDurA[i] = Math.min(run, 100) / 100; for (let k = 0; k < 20; k++) { const x = k, y = src[i - 19 + k]; const sx = 190, sxx = 2470; s = 0; } }
    for (let i = 19; i < n; i++) { let sx = 0, sy = 0, sxx = 0, sxy = 0; for (let j = 0; j < 20; j++) { const x = j, y = src[i - 19 + j]; sx += x; sy += y; sxx += x * x; sxy += x * y; } const slope = (20 * sxy - sx * sy) / (20 * sxx - sx * sx); const ic = (sy - slope * sx) / 20; momA[i] = ic + slope * 19; const at = Number.isFinite(atr[i]) && atr[i] > 0 ? atr[i] : NaN; sqzMomA[i] = Number.isFinite(at) ? momA[i] / at : 0; }
    for (let i = 29; i < n; i++) { const at = Number.isFinite(atr[i]) && atr[i] > 0 ? atr[i] : NaN; sqzMomSlopeA[i] = Number.isFinite(at) && Number.isFinite(momA[i]) && Number.isFinite(momA[i - 10]) ? (momA[i] - momA[i - 10]) / at : 0; } }
  const sHighA = new Array(n).fill(NaN), sLowA = new Array(n).fill(NaN);
  { let lsh = NaN, lsl = NaN; for (let i = 0; i < n; i++) { const j = i - 5; if (j - 5 >= 0 && j + 5 < n) { let isH = true, isL = true; for (let k = j - 5; k <= j + 5; k++) { if (k !== j && h[k] > h[j]) isH = false; if (k !== j && l[k] < l[j]) isL = false; } if (isH) lsh = h[j]; if (isL) lsl = l[j]; } sHighA[i] = lsh; sLowA[i] = lsl; } }
  const hmaDistA = new Array(n).fill(0), haTrendA = new Array(n).fill(0);
  { const wma = (a, i, w) => { let s = 0, sw = 0; for (let j = 0; j < w; j++) { const x = a[i - w + 1 + j]; const wt = j + 1; s += x * wt; sw += wt; } return s / sw; };
    const w10 = new Array(n).fill(NaN), w20 = new Array(n).fill(NaN); for (let i = 9; i < n; i++) w10[i] = wma(c, i, 10); for (let i = 19; i < n; i++) w20[i] = wma(c, i, 20);
    const raw = new Array(n).fill(NaN); for (let i = 19; i < n; i++) raw[i] = 2 * w10[i] - w20[i];
    for (let i = 22; i < n; i++) { const hma = wma(raw, i, 4); const at = Number.isFinite(atr[i]) && atr[i] > 0 ? atr[i] : NaN; hmaDistA[i] = Number.isFinite(at) ? (c[i] - hma) / at : 0; }
    let haO = (o[0] + h[0] + l[0] + c[0]) / 4, prevHaC = haO, streakHA = 0;
    for (let i = 0; i < n; i++) { const haC = (o[i] + h[i] + l[i] + c[i]) / 4; const haOpen = i === 0 ? (o[0] + c[0]) / 2 : (haO + prevHaC) / 2; if (i > 0) { const bull = haC > haOpen; streakHA = bull ? streakHA + 1 : 0; } haTrendA[i] = Math.min(streakHA, 10) / 10; haO = haOpen; prevHaC = haC; } }
  const garchVolA = new Array(n).fill(0), garchRatioA = new Array(n).fill(0);
  { let varPrev = NaN, sumR2 = 0; for (let i = 1; i < n; i++) { const r = r1[i]; sumR2 += r * r; if (i > 200) sumR2 -= r1[i - 200] * r1[i - 200]; const uncond = Math.max(1e-12, sumR2 / Math.min(i, 200)); if (!Number.isFinite(varPrev)) varPrev = uncond; const varT = 0.05 * uncond + 0.10 * r1[i - 1] * r1[i - 1] + 0.85 * varPrev; garchVolA[i] = Math.sqrt(varT) * 100; const sd20 = i >= 20 ? Z(r1, i, 20).sd * 100 : NaN; garchRatioA[i] = Number.isFinite(sd20) && sd20 > 0 ? garchVolA[i] / sd20 : 1; varPrev = varT; } }
  const kfResidA = new Array(n).fill(0), kfSlopeA = new Array(n).fill(0);
  { let x = Math.log(c[0]), P = 1, xPrev = x; for (let i = 1; i < n; i++) { const vol = i >= 20 ? Math.max(1e-4, Z(r1, i, 20).sd) : 1e-3; const y = Math.log(c[i]); const q = vol * vol * 0.05, R = vol * vol; P += q; const K = P / (P + R); x += K * (y - x); P = (1 - K) * P; kfResidA[i] = (y - x) / vol; kfSlopeA[i] = (x - xPrev) / vol; xPrev = x; } }
  const dpiv = new Map(); { const dHL = new Map(); for (const b of bars) { const d = Math.floor(b.t / 86400000) * 86400000; const rec = dHL.get(d); if (!rec) dHL.set(d, { h: b.h, l: b.l, c: b.c }); else { if (b.h > rec.h) rec.h = b.h; if (b.l < rec.l) rec.l = b.l; rec.c = b.c; } } for (const [d, r] of dHL) dpiv.set(d, (r.h + r.l + r.c) / 3); }
  const pivLag = (t) => { const d = Math.floor(t / 86400000) * 86400000 - 86400000; const p = dpiv.get(d); return p == null ? NaN : p; };
  const rows = []; const noise = { ac1: [], vr5: [], er20: [], entropy: [], trendR2: [] };
  for (let i = WARM; i < n - 1; i++) {
    if (!Number.isFinite(e100[i]) || !Number.isFinite(rsi[i])) continue;
    if (!mArr[i]) continue;
    if (!stArr[i]) continue;
    const sma20 = Z(c, i, 20).m;
    const bbPos = bbSd[i] > 0 ? (c[i] - sma20) / bbSd[i] : 0;
    const vol20 = Z(r1, i, 20).sd * 100, vol100 = Z(r1, i, 100).sd * 100;
    const volRatio = vol100 > 0 ? vol20 / vol100 : 1;
    const vz = Z(lv, i, 50); const volZ = vz.sd > 0 ? (lv[i] - vz.m) / vz.sd : 0;
    let sumAbs = 0; for (let j = i - 19; j <= i; j++) sumAbs += Math.abs(c[j] - c[j - 1]);
    const er20 = sumAbs > 0 ? Math.abs(c[i] - c[i - 20]) / sumAbs : 0;
    let sxy = 0, sxx = 0, syy = 0, mx = 0, my = 0; for (let j = i - 49; j <= i; j++) { mx += r1[j]; my += r1[j - 1]; } mx /= 50; my /= 50;
    for (let j = i - 49; j <= i; j++) { const a = r1[j] - mx, b = r1[j - 1] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    const ac1 = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
    let v1 = 0, v5 = 0, m1 = 0, m5 = 0, cnt2 = 0;
    for (let j = i - 99; j <= i; j++) { if (j - 5 >= 0) { m1 += r1[j]; m5 += Math.log(c[j] / c[j - 5]); cnt2++; } }
    m1 /= cnt2; m5 /= cnt2;
    for (let j = i - 99; j <= i; j++) { if (j - 5 >= 0) { const a = r1[j] - m1, b = Math.log(c[j] / c[j - 5]) - m5; v1 += a * a; v5 += b * b; } }
    const vr5 = v1 > 0 ? (v5 / cnt2) / (5 * (v1 / cnt2)) : 1;
    let up = 0; for (let j = i - 49; j <= i; j++) if (r1[j] > 0) up++;
    const p = up / 50; const entropy = (p > 0 ? -p * Math.log2(p) : 0) + (p < 1 ? -(1 - p) * Math.log2(1 - p) : 0);
    let streak = 0; const sg = r1[i] >= 0 ? 1 : -1; for (let j = i; j >= 1; j--) { if ((r1[j] >= 0 ? 1 : -1) === sg) streak++; else break; }
    let mn20 = Infinity, mx20 = -Infinity, mn100 = Infinity, mx100 = -Infinity;
    for (let j = i - 99; j <= i; j++) { if (j >= i - 19) { mn20 = Math.min(mn20, c[j]); mx20 = Math.max(mx20, c[j]); } mn100 = Math.min(mn100, c[j]); mx100 = Math.max(mx100, c[j]); }
    const pos20 = mx20 > mn20 ? (c[i] - mn20) / (mx20 - mn20) : 0.5;
    let sx = 0, sy = 0, sxy2 = 0, sxx2 = 0, syy2 = 0; for (let j = i - 49; j <= i; j++) { const y = Math.log(c[j]); sx += j; sy += y; }
    const mX = sx / 50, mY = sy / 50;
    for (let j = i - 49; j <= i; j++) { const y = Math.log(c[j]); sxy2 += (j - mX) * (y - mY); sxx2 += (j - mX) ** 2; syy2 += (y - mY) ** 2; }
    const trendR2 = syy2 > 0 ? Math.min(1, (sxy2 * sxy2) / (sxx2 * syy2)) : 0;
    const fgRec = fngAt(t[i]); const fg = fgRec ? fgRec.v / 100 : 0.5;
    const fgPrev = fngAt(t[i] - 7 * 86400000); const fgChg7 = fgRec && fgPrev ? (fgRec.v - fgPrev.v) / 100 : 0;
    const fr = fundingAt(t[i]) * 10000, fr24 = fundingSum24(t[i]) * 10000;
    const hour = intraday ? (t[i] % 86400000) / 3600000 : 12;
    const hourSin = Math.sin(2 * Math.PI * hour / 24), hourCos = Math.cos(2 * Math.PI * hour / 24);
    const xb = [
      r1[i] * 100, Math.log(c[i] / c[i - 3]) * 100, Math.log(c[i] / c[i - 10]) * 100, Math.log(c[i] / c[i - 20]) * 100,
      (rsi[i] - 50) / 50, atr[i] > 0 ? hist[i] / atr[i] : 0, bbPos,
      Math.log(c[i] / e20[i]), Math.log(c[i] / e50[i]), Math.log(c[i] / e100[i]),
      Math.log(e20[i] / e20[i - 5]), Math.log(e50[i] / e50[i - 5]),
      atr[i] / c[i] * 100, vol20, vol100, volRatio, volZ, er20, ac1, vr5, entropy, streak,
      pos20, Math.log(c[i] / mx100), Math.log(c[i] / mn100),
      h[i] > l[i] ? (c[i] - l[i]) / (h[i] - l[i]) : 0.5, (h[i] - l[i]) / c[i] * 100, trendR2,
      fg, fgChg7, fr, fr24, hourSin, hourCos,
    ];
    // v5: классика из статей (значения текущего бара; дневные Mayer/Pi — по прошлому завершённому дню)
    let hh9 = -Infinity, ll9 = Infinity, hh26 = -Infinity, ll26 = Infinity, hh52 = -Infinity, ll52 = Infinity;
    for (let j = i - 51; j <= i; j++) { hh52 = Math.max(hh52, h[j]); ll52 = Math.min(ll52, l[j]); if (j >= i - 25) { hh26 = Math.max(hh26, h[j]); ll26 = Math.min(ll26, l[j]); } if (j >= i - 8) { hh9 = Math.max(hh9, h[j]); ll9 = Math.min(ll9, l[j]); } }
    const tenkan = (hh9 + ll9) / 2, kijun = (hh26 + ll26) / 2, spanB = (hh52 + ll52) / 2;
    let rsiMn = Infinity, rsiMx = -Infinity; for (let j = i - 13; j <= i; j++) { const rv = rsi[j]; if (Number.isFinite(rv)) { rsiMn = Math.min(rsiMn, rv); rsiMx = Math.max(rsiMx, rv); } }
    const stochRsi = rsiMx > rsiMn ? (rsi[i] - rsiMn) / (rsiMx - rsiMn) : 0.5;
    let hh14 = -Infinity, ll14 = Infinity, sv20 = 0, mfv20 = 0, sumVol20 = 0;
    for (let j = i - 19; j <= i; j++) { if (j >= i - 13) { hh14 = Math.max(hh14, h[j]); ll14 = Math.min(ll14, l[j]); } sv20 += v[j]; sumVol20 += v[j]; if (h[j] > l[j]) mfv20 += ((2 * c[j] - h[j] - l[j]) / (h[j] - l[j])) * v[j]; }
    const willR = hh14 > ll14 ? (hh14 - c[i]) / (hh14 - ll14) : 0.5;
    const cmf20 = sv20 > 0 ? mfv20 / sv20 : 0;
    const rvol = sumVol20 > 0 ? v[i] / (sumVol20 / 20) : 1;
    const zv = Z(obv, i, 50); const obvZ = zv.sd > 0 ? (obv[i] - zv.m) / zv.sd : 0;
    const za = Z(adl, i, 50); const adlZ = za.sd > 0 ? (adl[i] - za.m) / za.sd : 0;
    const obvSlope = sumVol20 > 0 && i >= 20 ? (obv[i] - obv[i - 20]) / sumVol20 : 0;
    const adxv = Number.isFinite(adxArr[i]) ? adxArr[i] / 100 : 0;
    const didiff = Number.isFinite(plusDI[i]) && Number.isFinite(minusDI[i]) ? (plusDI[i] - minusDI[i]) / 100 : 0;
    const v5f = [
      stochRsi, willR, adxv, didiff, obvZ, obvSlope, adlZ, cmf20, rvol,
      atr[i] > 0 ? (c[i] - kijun) / atr[i] : 0, atr[i] > 0 ? (c[i] - ((tenkan + kijun) / 2 + spanB) / 2) / atr[i] : 0,
      dLag(dMayer, t[i]), dLag(dPi, t[i]),
    ];
    // --- v6: открытые системы ---
    const atrP = Number.isFinite(atr[i]) && atr[i] > 0 ? atr[i] : NaN;
    const wt1 = Number.isFinite(wt1A[i]) ? wt1A[i] / 50 : 0, wt2 = Number.isFinite(wt2A[i]) ? wt2A[i] / 50 : 0;
    let wtMn = Infinity, wtMx = -Infinity; for (let j = i - 59; j <= i; j++) { if (Number.isFinite(wt1A[j])) { wtMn = Math.min(wtMn, wt1A[j]); wtMx = Math.max(wtMx, wt1A[j]); } }
    const wtRangePos = wtMx > wtMn ? Math.max(0, Math.min(1, (wt1A[i] - wtMn) / (wtMx - wtMn))) - 0.5 : 0;
    const mfi = Number.isFinite(mfiA[i]) ? (mfiA[i] - 50) / 50 : 0, mfiChg4 = i >= 4 && Number.isFinite(mfiA[i]) && Number.isFinite(mfiA[i - 4]) ? (mfiA[i] - mfiA[i - 4]) / 100 : 0;
    const lsh = sHighA[i], lsl = sLowA[i];
    const smcHighDist = Number.isFinite(lsh) && atrP ? (lsh - c[i]) / atrP : 0;
    const smcLowDist = Number.isFinite(lsl) && atrP ? (c[i] - lsl) / atrP : 0;
    const smcRangePos = Number.isFinite(lsh) && Number.isFinite(lsl) && lsh > lsl ? Math.max(0, Math.min(1, (c[i] - lsl) / (lsh - lsl))) : 0.5;
    const fvgUp = i >= 2 && l[i] > h[i - 2] && atrP ? Math.min(3, (l[i] - h[i - 2]) / atrP) : 0;
    const fvgDn = i >= 2 && h[i] < l[i - 2] && atrP ? Math.min(3, (h[i] - l[i - 2]) / atrP) : 0;
    const sweepLow = Number.isFinite(lsl) && l[i] < lsl && c[i] > lsl ? 1 : 0;
    const sweepHigh = Number.isFinite(lsh) && h[i] > lsh && c[i] < lsh ? 1 : 0;
    const bosUp = Number.isFinite(lsh) && c[i] > lsh && i >= 1 && Number.isFinite(sHighA[i - 1]) && c[i - 1] <= sHighA[i - 1] ? 1 : 0;
    const bosDn = Number.isFinite(lsl) && c[i] < lsl && i >= 1 && Number.isFinite(sLowA[i - 1]) && c[i - 1] >= sLowA[i - 1] ? 1 : 0;
    const smcBos = bosUp - bosDn;
    let vpPocD = 0, vpVaPos = 0.5, vpVaW = 0;
    { const W = Math.min(96, i + 1), start = i - W + 1; let lo = Infinity, hi = -Infinity; for (let j = start; j <= i; j++) { lo = Math.min(lo, l[j]); hi = Math.max(hi, h[j]); } if (hi > lo && W >= 20) { const NB = 16, bins = new Float64Array(NB); const bw = (hi - lo) / NB; for (let j = start; j <= i; j++) { const tp = (h[j] + l[j] + c[j]) / 3; const b = Math.max(0, Math.min(NB - 1, Math.floor((tp - lo) / bw))); bins[b] += v[j]; } let pocB = 0; for (let b = 1; b < NB; b++) if (bins[b] > bins[pocB]) pocB = b; const poc = lo + (pocB + 0.5) * bw; const order = [...bins.keys()].sort((a, b) => bins[b] - bins[a]); let acc = 0, total = 0; for (let b = 0; b < NB; b++) total += bins[b]; let vaLoB = NB, vaHiB = 0; for (const b of order) { acc += bins[b]; vaLoB = Math.min(vaLoB, b); vaHiB = Math.max(vaHiB, b); if (acc >= 0.7 * total) break; } const vaLo = lo + vaLoB * bw, vaHi = lo + (vaHiB + 1) * bw; if (atrP) { vpPocD = (c[i] - poc) / atrP; vpVaPos = Math.max(0, Math.min(1, (c[i] - vaLo) / (vaHi - vaLo || 1))); vpVaW = (vaHi - vaLo) / atrP; } } }
    let donHi = -Infinity, donLo = Infinity; for (let j = i - 20; j <= i - 1; j++) { donHi = Math.max(donHi, h[j]); donLo = Math.min(donLo, l[j]); }
    const donPos20 = donHi > donLo ? Math.max(0, Math.min(1, (c[i] - donLo) / (donHi - donLo))) : 0.5;
    const kcZ = Z(c, i, 20); const kcPos = atrP ? (c[i] - kcZ.m) / (1.5 * atrP) : 0; const bbKcRatio = atrP > 0 ? (kcZ.sd * 4) / (3 * atrP) : 1;
    const haTrend = haTrendA[i];
    const garchVol = garchVolA[i] / 100, garchRatio = garchRatioA[i];
    const kfResid = kfResidA[i], kfSlope = kfSlopeA[i];
    const pivP = pivLag(t[i]); const pivDist = Number.isFinite(pivP) && atrP ? (c[i] - pivP) / atrP : 0;
    const v6f = [
      wt1, wt1 - wt2, wtRangePos, mfi, mfiChg4,
      sqzOnA[i], sqzDurA[i], sqzMomA[i], sqzMomSlopeA[i],
      vpPocD, vpVaPos, vpVaW,
      smcHighDist, smcLowDist, smcRangePos, fvgUp, fvgDn, sweepLow, sweepHigh, smcBos,
      kcPos, bbKcRatio, donPos20, hmaDistA[i], haTrend,
      garchVol, garchRatio, kfResid, kfSlope, pivDist,
    ];
    const x = [...xb, ...candleArr[i], ...mArr[i], ...stArr[i], ...probArr[i], ...v4Arr[i], ...v5f, ...v6f];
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

const bars1h = resample(bars15, 3600000), bars1d = resample(bars15, 86400000);
const data15 = buildDataset(bars15, 900000, true);
const data1h = buildDataset(bars1h, 3600000, true);
const data1d = buildDataset(bars1d, 86400000, false);
console.log("Признаков:", FEATS.length, "(base", FEATS_BASE.length, "+ extra", FEATS_EXTRA.length, ")");
console.log("строк 15m/1h/1d:", data15.rows.length, data1h.rows.length, data1d.rows.length);

// ---------- 3. модель ----------
function trainLR(rows, from, to, epochs, lr, l2, dims) {
  const D = dims.length, N = to - from;
  const mean = new Float64Array(D), sd = new Float64Array(D);
  for (let i = from; i < to; i++) { const x = rows[i].x; for (let d = 0; d < D; d++) mean[d] += x[dims[d]]; }
  for (let d = 0; d < D; d++) mean[d] /= N;
  for (let i = from; i < to; i++) { const x = rows[i].x; for (let d = 0; d < D; d++) { const q = x[dims[d]] - mean[d]; sd[d] += q * q; } }
  for (let d = 0; d < D; d++) sd[d] = Math.sqrt(sd[d] / N) || 1;
  const X = new Float64Array(N * D), Y = new Float64Array(N);
  for (let k = 0; k < N; k++) { const r = rows[from + k]; Y[k] = r.y; for (let d = 0; d < D; d++) X[k * D + d] = (r.x[dims[d]] - mean[d]) / sd[d]; }
  const w = new Float64Array(D); let b = 0;
  for (let e = 0; e < epochs; e++) {
    const g = new Float64Array(D); let gb = 0;
    for (let k = 0; k < N; k++) {
      let z = b; const off = k * D;
      for (let d = 0; d < D; d++) z += w[d] * X[off + d];
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      const err = p - Y[k]; gb += err;
      for (let d = 0; d < D; d++) g[d] += err * X[off + d];
    }
    for (let d = 0; d < D; d++) w[d] -= lr * (g[d] / N + l2 * w[d]);
    b -= lr * gb / N;
  }
  return { w, b, mean, sd, dims };
}
const sigmoid = z => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function predict(m, x) { let z = m.b; for (let d = 0; d < m.dims.length; d++) z += m.w[d] * (x[m.dims[d]] - m.mean[d]) / m.sd[d]; return sigmoid(z); }

// ---------- GBDT (нелинейность): деревья глубины 2 на гистограммах, log-loss, walk-forward тот же ----------
function binOfVal(v, ed) { let b = 0; while (b < ed.length && v >= ed[b]) b++; return b; }
function gbdtTrain(rows, from, to, dims, cfg = {}) {
  const B = cfg.bins ?? 16, M = cfg.trees ?? 25, maxDepth = cfg.depth ?? 2, lr = cfg.lr ?? 0.1, lambda = cfg.lambda ?? 1, minLeaf = cfg.minLeaf ?? 150, maxTrain = cfg.maxTrain ?? 5000;
  const D = dims.length;
  const stride = Math.max(1, Math.ceil((to - from) / maxTrain));
  const idxs = []; for (let i = from; i < to; i += stride) idxs.push(i);
  const L = idxs.length;
  const edges = new Array(D);
  for (let d = 0; d < D; d++) {
    const vals = idxs.map(i => rows[i].x[dims[d]]).sort((a, b) => a - b);
    const ed = []; for (let b = 1; b < B; b++) ed.push(vals[Math.floor(b * L / B)]);
    edges[d] = ed;
  }
  const Xb = new Uint8Array(L * D), Y = new Float64Array(L);
  for (let k = 0; k < L; k++) { const r = rows[idxs[k]]; Y[k] = r.y; for (let d = 0; d < D; d++) Xb[k * D + d] = binOfVal(r.x[dims[d]], edges[d]); }
  let baseP = 0; for (let k = 0; k < L; k++) baseP += Y[k]; baseP /= L; baseP = Math.min(1 - 1e-6, Math.max(1e-6, baseP));
  const base = Math.log(baseP / (1 - baseP));
  const F = new Float64Array(L).fill(base);
  const trees = [];
  const applyTree = (nd, k) => { while (!nd.leaf) nd = Xb[k * D + nd.d] <= nd.thr ? nd.left : nd.right; return nd.val; };
  for (let m = 0; m < M; m++) {
    const resid = new Float64Array(L), H = new Float64Array(L);
    for (let k = 0; k < L; k++) { const p = sigmoid(F[k]); resid[k] = Y[k] - p; H[k] = Math.max(p * (1 - p), 1e-6); }
    function build(list, depth) {
      let sumR = 0, sumH = 0; for (const k of list) { sumR += resid[k]; sumH += H[k]; }
      const leafVal = lr * sumR / (sumH + lambda);
      if (depth >= maxDepth || list.length < 2 * minLeaf) return { leaf: true, val: leafVal };
      let best = null;
      for (let d = 0; d < D; d++) {
        const bR = new Float64Array(B), bH = new Float64Array(B), bN = new Float64Array(B);
        let totR = 0, totH = 0;
        for (const k of list) { const b = Xb[k * D + d]; bR[b] += resid[k]; bH[b] += H[k]; bN[b]++; totR += resid[k]; totH += H[k]; }
        let lR = 0, lH = 0, lN = 0;
        for (let s = 0; s < B - 1; s++) {
          lR += bR[s]; lH += bH[s]; lN += bN[s];
          const rN = list.length - lN; if (lN < minLeaf || rN < minLeaf) continue;
          const rR = totR - lR, rH = totH - lH;
          const gain = lR * lR / (lH + lambda) + rR * rR / (rH + lambda);
          if (!best || gain > best.gain) best = { d, s, gain };
        }
      }
      if (!best) return { leaf: true, val: leafVal };
      const left = [], right = [];
      for (const k of list) if (Xb[k * D + best.d] <= best.s) left.push(k); else right.push(k);
      if (left.length < minLeaf || right.length < minLeaf) return { leaf: true, val: leafVal };
      return { leaf: false, d: best.d, thr: best.s, left: build(left, depth + 1), right: build(right, depth + 1) };
    }
    const root = build([...Array(L).keys()], 0);
    for (let k = 0; k < L; k++) F[k] += applyTree(root, k);
    trees.push(root);
  }
  return { base, edges, trees, dims, D };
}
function predictGBDT(m, x) {
  let z = m.base;
  for (const t of m.trees) { let nd = t; while (!nd.leaf) nd = binOfVal(x[m.dims[nd.d]], m.edges[nd.d]) <= nd.thr ? nd.left : nd.right; z += nd.val; }
  return sigmoid(z);
}
function auc(preds) {
  const a = preds.map(p => ({ s: p.p, y: p.y })).sort((u, v) => u.s - v.s);
  let rankSum = 0, i = 0; const ranks = new Array(a.length);
  while (i < a.length) { let j = i; while (j + 1 < a.length && a[j + 1].s === a[i].s) j++; const r = (i + j) / 2 + 1; for (let k = i; k <= j; k++) ranks[k] = r; i = j + 1; }
  let nPos = 0, sumPos = 0;
  for (let k = 0; k < a.length; k++) if (a[k].y === 1) { nPos++; sumPos += ranks[k]; }
  const nNeg = a.length - nPos; if (!nPos || !nNeg) return 0.5;
  return (sumPos - nPos * (nPos + 1) / 2) / (nPos * nNeg);
}
function walkForward(rows, intervalMs, opts, dims, model = "lr", gcfg = null) {
  const n = rows.length, testStart = Math.floor(n * opts.trainFrac), block = Math.round(opts.blockDays * 86400000 / intervalMs);
  const preds = [];
  for (let bs = testStart; bs < n; bs += block) {
    const be = Math.min(n, bs + block), from = Math.max(0, bs - opts.maxTrain);
    const m = model === "gbdt" ? gbdtTrain(rows, from, bs, dims, gcfg) : trainLR(rows, from, bs, opts.epochs, opts.lr, 1e-3, dims);
    for (let i = bs; i < be; i++) { const p = model === "gbdt" ? predictGBDT(m, rows[i].x) : predict(m, rows[i].x); preds.push({ t: rows[i].t, p, y: rows[i].y, ret: rows[i].ret, r1: rows[i].r1, ok: (p >= 0.5 ? 1 : 0) === rows[i].y }); }
  }
  const N = preds.length;
  const hit = preds.filter(p => p.ok).length / N;
  const alwaysUp = preds.filter(p => p.y === 1).length / N, alwaysDown = 1 - alwaysUp;
  const momentum = preds.filter(p => ((p.r1 >= 0 ? 1 : 0) === p.y)).length / N;
  const meanRev = preds.filter(p => ((p.r1 >= 0 ? 0 : 1) === p.y)).length / N;
  const A = auc(preds);
  const pnl = (costRate) => { let eq = 0, cost = 0, prev = 0, flips = 0; for (const p of preds) { const pos = p.p >= 0.5 ? 1 : -1; if (pos !== prev) { cost += costRate; flips++; } eq += pos * p.ret - (pos !== prev ? costRate : 0); prev = pos; } return { gross: eq + cost, net: eq, cost, flips }; };
  const p0 = pnl(0), p2 = pnl(0.0002), p10 = pnl(0.001);
  const conf = preds.filter(p => Math.abs(p.p - 0.5) >= 0.05);
  const byYear = {};
  for (const p of preds) { const y = new Date(p.t).getUTCFullYear(); byYear[y] ??= { n: 0, ok: 0 }; byYear[y].n++; if (p.ok) byYear[y].ok++; }
  for (const y of Object.keys(byYear)) byYear[y] = { n: byYear[y].n, hit: +(byYear[y].ok / byYear[y].n * 100).toFixed(2) };
  let hold = 0; for (const p of preds) hold += p.ret;
  const sparse = {};
  for (const thr of [0.05, 0.1, 0.15]) for (const hold of [true, false]) {
    const key = `thr${thr}_${hold ? "hold" : "flat"}`;
    const ev = (costRate) => { let eq = 0, cost = 0, prev = 0, flips = 0; for (const p of preds) { const strong = Math.abs(p.p - 0.5) >= thr; const pos = strong ? (p.p >= 0.5 ? 1 : -1) : (hold ? prev : 0); if (pos !== prev) { cost += costRate; flips++; } eq += pos * p.ret - (pos !== prev ? costRate : 0); prev = pos; } return { gross: eq + cost, net: eq, flips }; };
    const e2 = ev(0.0002), e10 = ev(0.001);
    sparse[key] = { flips: e2.flips, grossPct: +(e2.gross * 100).toFixed(2), net2bpPct: +(e2.net * 100).toFixed(2), net10bpPct: +(e10.net * 100).toFixed(2) };
  }
  return { n: N, rowsTotal: n, hit: +(hit * 100).toFixed(2), baselines: { alwaysUp: +(alwaysUp * 100).toFixed(2), alwaysDown: +(alwaysDown * 100).toFixed(2), momentum: +(momentum * 100).toFixed(2), meanRev: +(meanRev * 100).toFixed(2), coin: 50 }, auc: +A.toFixed(4), pnlGrossPct: +(p0.gross * 100).toFixed(2), pnlNet2bpPct: +(p2.net * 100).toFixed(2), pnlNet10bpPct: +(p10.net * 100).toFixed(2), flips: p2.flips, longHoldPct: +(hold * 100).toFixed(2), conf05: { n: conf.length, hit: conf.length ? +(conf.filter(p => p.ok).length / conf.length * 100).toFixed(2) : null }, sparse, byYear };
}

const idx = FEATS.map((_, i) => i);
const v4Count = FEATS_V4.length, v5Count = FEATS_V5.length, v6Count = FEATS_V6.length;
const dimsBase = idx.slice(0, FEATS_BASE.length);
const dimsClassic = [...idx.slice(0, FEATS_BASE.length), ...idx.slice(FEATS_BASE.length + FEATS_EXTRA.length + v4Count, FEATS_BASE.length + FEATS_EXTRA.length + v4Count + v5Count)];
const dimsV5full = idx.slice(0, FEATS_BASE.length + FEATS_EXTRA.length + v4Count + v5Count);
const dimsV6new = [...idx.slice(0, FEATS_BASE.length), ...idx.slice(FEATS_BASE.length + FEATS_EXTRA.length + v4Count + v5Count)];
const dimsFull = idx;
const runs = {
  "15m": { data: data15, intervalMs: 900000, opts: { trainFrac: 0.4, blockDays: 30, maxTrain: 12000, epochs: 40, lr: 0.5 } },
  "1h": { data: data1h, intervalMs: 3600000, opts: { trainFrac: 0.4, blockDays: 30, maxTrain: 6000, epochs: 40, lr: 0.5 } },
  "1d": { data: data1d, intervalMs: 86400000, opts: { trainFrac: 0.4, blockDays: 30, maxTrain: 100000, epochs: 150, lr: 0.5 } },
};
const out = { generatedAt: new Date().toISOString(), features: FEATS, baseCount: FEATS_BASE.length, extraCount: FEATS_EXTRA.length, v4Count, v5Count, v6Count, data: { bars15: bars15.length, bars1h: bars1h.length, bars1d: bars1d.length, rows: { "15m": data15.rows.length, "1h": data1h.rows.length, "1d": data1d.rows.length }, noise: { "15m": data15.summary, "1h": data1h.summary, "1d": data1d.summary } }, results: {} };
console.log("\n=== ИТОГИ WALK-FORWARD (base34, classic47, v5 128, v6new, v6full " + FEATS.length + ") ===");
for (const [name, r] of Object.entries(runs)) {
  const base = walkForward(r.data.rows, r.intervalMs, r.opts, dimsBase, "lr");
  const classic = walkForward(r.data.rows, r.intervalMs, r.opts, dimsClassic, "lr");
  const v5full = walkForward(r.data.rows, r.intervalMs, r.opts, dimsV5full, "lr");
  const v6new = walkForward(r.data.rows, r.intervalMs, r.opts, dimsV6new, "lr");
  const full = walkForward(r.data.rows, r.intervalMs, r.opts, dimsFull, "lr");
  out.results[name] = { base, classic, v5full, v6new, full };
  for (const [k, v] of [["base", base], ["classic", classic], ["v5full", v5full], ["v6new", v6new], ["full", full]]) {
    const sp = v.sparse || {};
    console.log(`${name} ${k.padEnd(8)} n=${v.n} | hit ${v.hit}% (up ${v.baselines.alwaysUp} mom ${v.baselines.momentum} mr ${v.baselines.meanRev}) | AUC ${v.auc} | net2bp ${v.pnlNet2bpPct}% net10bp ${v.pnlNet10bpPct}% flips ${v.flips} | conf05 n=${v.conf05.n} hit=${v.conf05.hit}% | sp t05h ${sp["thr0.05_hold"]?.flips}/${sp["thr0.05_hold"]?.net2bpPct} t10h ${sp["thr0.1_hold"]?.flips}/${sp["thr0.1_hold"]?.net2bpPct} | year ${JSON.stringify(v.byYear)}`);
  }
}
fs.writeFileSync("data/eth-predict-v6-results.json", JSON.stringify(out, null, 2));
console.log("\nJSON: data/eth-predict-v6-results.json");
