#!/usr/bin/env node
// Независимый тест 1d-сигнала v6 на длинной дневной истории Binance (2017–2026), только OHLCV.
// Наборы: base28 (OHLCV-часть базы), classic41 (base28+v5 13), v6new58 (base28+v6 30), full71 (base28+v5+v6).
// Два теста: (A) один сплит trainFrac=0.4 как в v6; (B) расширяющиеся окна: train=всё до 1 января Y, test=год Y (2019..2026).
import fs from "node:fs";

const WARM = 360;
const SYMS = ["ETHUSDT", "BTCUSDT", "LTCUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "DOGEUSDT", "SOLUSDT", "LINKUSDT"];
const Z = (arr, i, w) => { let s = 0, s2 = 0; for (let j = i - w + 1; j <= i; j++) { const x = arr[j]; s += x; s2 += x * x; } const m = s / w; return { m, sd: Math.sqrt(Math.max(0, s2 / w - m * m)) }; };

function loadDaily(sym) {
  const j = JSON.parse(fs.readFileSync(`data/daily-long-${sym}.json`, "utf8"));
  return j.candles.map(r => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }));
}

function buildDaily(bars) {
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
  // --- v5 классика ---
  const smaW = (a, w) => a.map((_, i) => { if (i < w - 1) return NaN; let s = 0; for (let j = i - w + 1; j <= i; j++) s += a[j]; return s / w; });
  const dS111 = smaW(c, 111), dS200 = smaW(c, 200), dS350 = smaW(c, 350);
  const dMayer = new Map(), dPi = new Map();
  for (let i = 0; i < n; i++) { if (Number.isFinite(dS200[i]) && dS200[i] > 0) dMayer.set(t[i], c[i] / dS200[i] - 1); if (Number.isFinite(dS111[i]) && Number.isFinite(dS350[i]) && dS350[i] > 0) dPi.set(t[i], dS111[i] / (2 * dS350[i]) - 1); }
  const dLag = (map, tt) => { const d = Math.floor(tt / 86400000) * 86400000 - 86400000; const x = map.get(d); return x == null ? 0 : x; };
  const obv = new Array(n).fill(0), adl = new Array(n).fill(0);
  for (let i = 1; i < n; i++) { obv[i] = obv[i - 1] + (c[i] > c[i - 1] ? 1 : c[i] < c[i - 1] ? -1 : 0) * v[i]; adl[i] = adl[i - 1] + (h[i] > l[i] ? ((2 * c[i] - h[i] - l[i]) / (h[i] - l[i])) * v[i] : 0); }
  const plusDI = new Array(n).fill(NaN), minusDI = new Array(n).fill(NaN), adxArr = new Array(n).fill(NaN), DX = new Array(n).fill(NaN);
  { let trS = 0, pS = 0, mS = 0; for (let i = 1; i < n; i++) { const up = h[i] - h[i - 1], dn = l[i - 1] - l[i]; const pdm = (up > dn && up > 0) ? up : 0, mdm = (dn > up && dn > 0) ? dn : 0; const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); if (i <= 14) { trS += tr; pS += pdm; mS += mdm; if (i === 14) { const pdi = trS > 0 ? 100 * pS / trS : 0, mdi = trS > 0 ? 100 * mS / trS : 0; plusDI[i] = pdi; minusDI[i] = mdi; DX[i] = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; } } else { trS = trS - trS / 14 + tr; pS = pS - pS / 14 + pdm; mS = mS - mS / 14 + mdm; const pdi = trS > 0 ? 100 * pS / trS : 0, mdi = trS > 0 ? 100 * mS / trS : 0; plusDI[i] = pdi; minusDI[i] = mdi; DX[i] = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; } } }
  { let s = 0; for (let i = 14; i < 28 && i < n; i++) s += DX[i]; if (n > 27) { adxArr[27] = s / 14; for (let i = 28; i < n; i++) adxArr[i] = (adxArr[i - 1] * 13 + DX[i]) / 14; } }
  // --- v6 prepass ---
  const emaA = (a, p) => { const out = new Array(n).fill(NaN); const al = 2 / (p + 1); let e = a[0]; out[0] = e; for (let i = 1; i < n; i++) { e = al * a[i] + (1 - al) * e; out[i] = e; } return out; };
  const hlc3 = new Array(n); for (let i = 0; i < n; i++) hlc3[i] = (h[i] + l[i] + c[i]) / 3;
  const esaV = emaA(hlc3, 10), devA = new Array(n); for (let i = 0; i < n; i++) devA[i] = Math.abs(hlc3[i] - esaV[i]);
  const dArrV = emaA(devA, 10), ciV = new Array(n); for (let i = 0; i < n; i++) { const dd = dArrV[i]; ciV[i] = dd > 1e-12 ? (hlc3[i] - esaV[i]) / (0.015 * dd) : 0; }
  const wt1A = emaA(ciV, 21), wt2A = new Array(n).fill(NaN); for (let i = 3; i < n; i++) wt2A[i] = (wt1A[i] + wt1A[i - 1] + wt1A[i - 2] + wt1A[i - 3]) / 4;
  const mfiA = new Array(n).fill(50); { const tp = new Array(n), mf = new Array(n); for (let i = 0; i < n; i++) { tp[i] = (h[i] + l[i] + c[i]) / 3; mf[i] = tp[i] * v[i]; } let pos = 0, neg = 0; for (let i = 1; i < n; i++) { const up = tp[i] > tp[i - 1]; if (i <= 14) { if (up) pos += mf[i]; else neg += mf[i]; if (i === 14) mfiA[i] = pos + neg > 0 ? 100 * pos / (pos + neg) : 50; } else { const j = i - 14; if (tp[j] > tp[j - 1]) pos -= mf[j]; else neg -= mf[j]; if (up) pos += mf[i]; else neg += mf[i]; mfiA[i] = pos + neg > 0 ? 100 * pos / (pos + neg) : 50; } } }
  const sqzOnA = new Array(n).fill(0), sqzDurA = new Array(n).fill(0), sqzMomA = new Array(n).fill(0), sqzMomSlopeA = new Array(n).fill(0);
  { const src = new Array(n).fill(0), momA = new Array(n).fill(NaN); let run = 0; for (let i = 0; i < n; i++) { if (i < 20) continue; let hh = -Infinity, ll = Infinity, s = 0, s2 = 0, aSum = 0; for (let j = i - 19; j <= i; j++) { hh = Math.max(hh, h[j]); ll = Math.min(ll, l[j]); s += c[j]; s2 += c[j] * c[j]; aSum += Number.isFinite(atr[j]) ? atr[j] : 0; } const m = s / 20, sd = Math.sqrt(Math.max(0, s2 / 20 - m * m)); src[i] = c[i] - ((hh + ll) / 2 + m) / 2; const atr20 = aSum / 20; const on = (m + 2 * sd < m + 1.5 * atr20) && (m - 2 * sd > m - 1.5 * atr20); sqzOnA[i] = on ? 1 : 0; run = on ? run + 1 : 0; sqzDurA[i] = Math.min(run, 100) / 100; }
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
  // дневной пивот по прошлому дню (для дневных баров: P=(H+L+C)/3 прошлого бара)
  const dHL = new Map(); for (let i = 0; i < n; i++) dHL.set(Math.floor(t[i] / 86400000) * 86400000, { h: h[i], l: l[i], c: c[i] });
  const pivLag = (tt) => { const d = Math.floor(tt / 86400000) * 86400000 - 86400000; const pr = dHL.get(d); return pr ? (pr.h + pr.l + pr.c) / 3 : NaN; };

  const rows = [];
  for (let i = WARM; i < n - 1; i++) {
    if (!Number.isFinite(e100[i]) || !Number.isFinite(rsi[i])) continue;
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
    // fg/funding/hour для дневной OHLCV-версии — константы (в dims не входят)
    const fg = 0.5, fgChg7 = 0, fr = 0, fr24 = 0, hourSin = 0, hourCos = -1;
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
    // v5 классика
    let hh9 = -Infinity, ll9 = Infinity, hh26 = -Infinity, ll26 = Infinity, hh52 = -Infinity, ll52 = Infinity;
    for (let j = i - 51; j <= i; j++) { hh52 = Math.max(hh52, h[j]); ll52 = Math.min(ll52, l[j]); if (j >= i - 25) { hh26 = Math.max(hh26, h[j]); ll26 = Math.min(ll26, l[j]); } if (j >= i - 8) { hh9 = Math.max(hh9, h[j]); ll9 = Math.min(ll9, l[j]); } }
    const tenkan = (hh9 + ll9) / 2, kijun = (hh26 + ll26) / 2, spanB = (hh52 + ll52) / 2;
    let rsiMn = Infinity, rsiMx = -Infinity; for (let j = i - 13; j <= i; j++) { const rv = rsi[j]; if (Number.isFinite(rv)) { rsiMn = Math.min(rsiMn, rv); rsiMx = Math.max(rsiMx, rv); } }
    const stochRsi = rsiMx > rsiMn ? (rsi[i] - rsiMn) / (rsiMx - rsiMn) : 0.5;
    let hh14 = -Infinity, ll14 = Infinity, sv20 = 0, mfv20 = 0;
    for (let j = i - 19; j <= i; j++) { if (j >= i - 13) { hh14 = Math.max(hh14, h[j]); ll14 = Math.min(ll14, l[j]); } sv20 += v[j]; if (h[j] > l[j]) mfv20 += ((2 * c[j] - h[j] - l[j]) / (h[j] - l[j])) * v[j]; }
    const willR = hh14 > ll14 ? (hh14 - c[i]) / (hh14 - ll14) : 0.5;
    const cmf20 = sv20 > 0 ? mfv20 / sv20 : 0;
    const rvol = sv20 > 0 ? v[i] / (sv20 / 20) : 1;
    const zv = Z(obv, i, 50); const obvZ = zv.sd > 0 ? (obv[i] - zv.m) / zv.sd : 0;
    const za = Z(adl, i, 50); const adlZ = za.sd > 0 ? (adl[i] - za.m) / za.sd : 0;
    const obvSlope = sv20 > 0 && i >= 20 ? (obv[i] - obv[i - 20]) / sv20 : 0;
    const adxv = Number.isFinite(adxArr[i]) ? adxArr[i] / 100 : 0;
    const didiff = Number.isFinite(plusDI[i]) && Number.isFinite(minusDI[i]) ? (plusDI[i] - minusDI[i]) / 100 : 0;
    const v5f = [
      stochRsi, willR, adxv, didiff, obvZ, obvSlope, adlZ, cmf20, rvol,
      atr[i] > 0 ? (c[i] - kijun) / atr[i] : 0, atr[i] > 0 ? (c[i] - ((tenkan + kijun) / 2 + spanB) / 2) / atr[i] : 0,
      dLag(dMayer, t[i]), dLag(dPi, t[i]),
    ];
    // v6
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
    const x = [...xb, ...v5f, ...v6f];
    const y = c[i + 1] > c[i] ? 1 : 0;
    const ret = Math.log(c[i + 1] / c[i]);
    rows.push({ t: t[i], x, y, ret, r1: r1[i] });
  }
  return rows;
}

// ---------- модель (как в v6) ----------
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
    for (let k = 0; k < N; k++) { let z = b; const off = k * D; for (let d = 0; d < D; d++) z += w[d] * X[off + d]; const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); const err = p - Y[k]; gb += err; for (let d = 0; d < D; d++) g[d] += err * X[off + d]; }
    for (let d = 0; d < D; d++) w[d] -= lr * (g[d] / N + l2 * w[d]);
    b -= lr * gb / N;
  }
  return { w, b, mean, sd, dims };
}
const sigmoid = z => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function predict(m, x) { let z = m.b; for (let d = 0; d < m.dims.length; d++) z += m.w[d] * (x[m.dims[d]] - m.mean[d]) / m.sd[d]; return sigmoid(z); }
function auc(preds) { const pos = preds.filter(p => p.y === 1), neg = preds.filter(p => p.y === 0); if (!pos.length || !neg.length) return 0.5; let s = 0; for (const a of pos) for (const b of neg) s += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0; return s / (pos.length * neg.length); }

const OPTS = { epochs: 150, lr: 0.5, l2: 1e-3 };
function evalPreds(preds) {
  const N = preds.length; if (!N) return null;
  const hit = preds.filter(p => (p.p >= 0.5 ? 1 : 0) === p.y).length / N;
  const up = preds.filter(p => p.y === 1).length / N;
  const mom = preds.filter(p => ((p.r1 >= 0 ? 1 : 0) === p.y)).length / N;
  const mr = preds.filter(p => (p.r1 >= 0 ? 0 : 1) === p.y).length / N;
  const A = auc(preds);
  const pnl = (costRate) => { let eq = 0, prev = 0, flips = 0; for (const p of preds) { const pos = p.p >= 0.5 ? 1 : -1; if (pos !== prev) { eq -= costRate; flips++; } eq += pos * p.ret; prev = pos; } return { net: eq, flips }; };
  const p2 = pnl(0.0002), p10 = pnl(0.001);
  const conf = preds.filter(p => Math.abs(p.p - 0.5) >= 0.05);
  let hold = 0; for (const p of preds) hold += p.ret;
  let sumPos = 0, sumPos2 = 0; for (const p of preds) { const pos = p.p >= 0.5 ? 1 : -1; const g = pos * p.ret; sumPos += g; sumPos2 += g * g; }
  const meanG = sumPos / N, sdG = Math.sqrt(Math.max(1e-12, sumPos2 / N - meanG * meanG));
  const tstat = meanG / (sdG / Math.sqrt(N));
  const absr = preds.map(p => Math.abs(p.ret)).sort((a, b) => a - b); const medAbs = absr[Math.floor(absr.length / 2)] ?? 0;
  const big = preds.filter(p => Math.abs(p.ret) >= medAbs); const bigHit = big.length ? big.filter(p => (p.p >= 0.5 ? 1 : 0) === p.y).length / big.length : 0;
  const small = preds.filter(p => Math.abs(p.ret) < medAbs); const smallHit = small.length ? small.filter(p => (p.p >= 0.5 ? 1 : 0) === p.y).length / small.length : 0;
  const grossPct = sumPos * 100, avgRetPct = meanG * 100;
  const z = (hit - 0.5) / Math.sqrt(0.25 / N);
  return { n: N, hit: +(hit * 100).toFixed(2), z: +z.toFixed(2), auc: +A.toFixed(4), alwaysUp: +(up * 100).toFixed(2), momentum: +(mom * 100).toFixed(2), meanRev: +(mr * 100).toFixed(2), net2bp: +(p2.net * 100).toFixed(2), net10bp: +(p10.net * 100).toFixed(2), flips: p2.flips, longHold: +(hold * 100).toFixed(2), conf05: conf.length ? { n: conf.length, hit: +(conf.filter(p => (p.p >= 0.5 ? 1 : 0) === p.y).length / conf.length * 100).toFixed(2) } : { n: 0, hit: null }, grossPct: +grossPct.toFixed(2), avgRetPct: +avgRetPct.toFixed(4), tstat: +tstat.toFixed(2), bigHit: +(bigHit * 100).toFixed(2), smallHit: +(smallHit * 100).toFixed(2) };
}

function walkForward(rows, intervalMs, trainFrac, blockDays, maxTrain, dims) {
  const n = rows.length, testStart = Math.floor(n * trainFrac), block = Math.round(blockDays * 86400000 / intervalMs);
  const preds = [];
  for (let bs = testStart; bs < n; bs += block) {
    const be = Math.min(n, bs + block), from = Math.max(0, bs - maxTrain);
    if (bs - from < 60) continue;
    const m = trainLR(rows, from, bs, OPTS.epochs, OPTS.lr, OPTS.l2, dims);
    for (let i = bs; i < be; i++) { const p = predict(m, rows[i].x); preds.push({ t: rows[i].t, p, y: rows[i].y, ret: rows[i].ret, r1: rows[i].r1 }); }
  }
  return preds;
}

function yearWalk(rows, dims) {
  const preds = [];
  for (let Y = 2019; Y <= 2026; Y++) {
    const a = Date.parse(`${Y}-01-01T00:00:00Z`), b = Date.parse(`${Y + 1}-01-01T00:00:00Z`);
    const start = rows.findIndex(r => r.t >= a); if (start < 0 || start < 300) continue;
    let end = start; while (end < rows.length && rows[end].t < b) end++;
    if (end <= start) continue;
    const m = trainLR(rows, 0, start, OPTS.epochs, OPTS.lr, OPTS.l2, dims);
    for (let i = start; i < end; i++) { const p = predict(m, rows[i].x); preds.push({ t: rows[i].t, p, y: rows[i].y, ret: rows[i].ret, r1: rows[i].r1, year: Y }); }
  }
  return preds;
}

// ---------- run ----------
const base28 = Array.from({ length: 28 }, (_, i) => i);
const v5d = Array.from({ length: 13 }, (_, i) => 34 + i);
const v6d = Array.from({ length: 30 }, (_, i) => 47 + i);
const sets = {
  base28,
  classic41: [...base28, ...v5d],
  v6new58: [...base28, ...v6d],
  full71: [...base28, ...v5d, ...v6d],
};
const out = { generatedAt: new Date().toISOString(), note: "OHLCV-only daily long test; base28 = FEATS_BASE без fg/funding/hour (константы)", assets: {}, pooled: {} };
const pooledYear = {}, pooledSingle = {};
for (const sym of SYMS) {
  const bars = loadDaily(sym);
  const rows = buildDaily(bars);
  out.assets[sym] = { bars: bars.length, rows: rows.length, from: new Date(rows[0].t).toISOString().slice(0, 10), to: new Date(rows[rows.length - 1].t).toISOString().slice(0, 10), single: {}, year: {}, yearHit: {} };
  for (const [name, dims] of Object.entries(sets)) {
    const sp = walkForward(rows, 86400000, 0.4, 30, 100000, dims);
    out.assets[sym].single[name] = evalPreds(sp);
    (pooledSingle[name] ??= []).push(...sp);
    const yp = yearWalk(rows, dims);
    const byY = {};
    for (const p of yp) { (byY[p.year] ??= []).push(p); }
    const yearEval = {};
    for (const y of Object.keys(byY)) { yearEval[y] = evalPreds(byY[y]); (pooledYear[name + "|" + y] ??= []).push(...byY[y]); }
    out.assets[sym].year[name] = yearEval;
    out.assets[sym].yearHit[name] = Object.fromEntries(Object.entries(yearEval).map(([y, e]) => [y, e.hit]));
  }
  console.log(sym, "rows", rows.length);
}
for (const [name, preds] of Object.entries(pooledSingle)) out.pooled[name + "_single"] = evalPreds(preds);
out.pooledYear = {};
const years = [...new Set(Object.values(out.assets).flatMap(a => Object.keys(a.yearHit.v6new58)).map(Number))].sort();
for (const name of Object.keys(sets)) {
  const row = {};
  for (const y of years) { const key = name + "|" + y; if (pooledYear[key]) row[y] = evalPreds(pooledYear[key]); }
  out.pooledYear[name] = row;
  // pooled all years
  const all = []; for (const y of years) { const key = name + "|" + y; if (pooledYear[key]) all.push(...pooledYear[key]); }
  out.pooled[name + "_allYears"] = evalPreds(all);
}
fs.writeFileSync("data/daily-long-results.json", JSON.stringify(out, null, 2));
console.log("\n=== POOLED single-split (trainFrac 0.4, 2019..2026) ===");
for (const [name] of Object.entries(sets)) { const e = out.pooled[name + "_single"]; console.log(name.padEnd(10), "n", e.n, "hit", e.hit, "z", e.z, "AUC", e.auc, "net2bp", e.net2bp, "net10bp", e.net10bp, "flips", e.flips, "conf05", JSON.stringify(e.conf05)); }
console.log("\n=== POOLED year-walk ===");
for (const name of Object.keys(sets)) {
  const e = out.pooled[name + "_allYears"];
  console.log(name.padEnd(10), "n", e.n, "hit", e.hit, "z", e.z, "AUC", e.auc, "net2bp", e.net2bp, "net10bp", e.net10bp, "flips", e.flips);
  console.log("   by year hit:", JSON.stringify(Object.fromEntries(Object.entries(out.pooledYear[name]).map(([y, v]) => [y, v ? v.hit + " (n" + v.n + ")" : null]))));
}
console.log("\nJSON: data/daily-long-results.json");
