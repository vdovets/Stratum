#!/usr/bin/env node
// reverse-70.mjs — обратная задача: какие входные условия дают 70% угадывания направления.
// 1) Математика: что нужно для p=70% (корреляция, AUC, средний профит/сделка, издержки, размер выборки).
// 2) Реверс-поиск по данным ETH 15m за 3 года: 24 признака (цена/вола/объём/свечи),
//    одиночные пороговые условия и пары условий; пороги — по train (первые 60%), проверка OOS (последние 40%).
// 3) Считаем, сколько условий вообще достигают 70% при разном размере выборки.
// Запуск: node reverse-70.mjs
import fs from "node:fs";

const j = JSON.parse(fs.readFileSync("data/eth-15m-3y.json", "utf8"));
let cs = j.candles;
if (cs.length && cs[cs.length - 1][0] + 900000 > Date.parse(j.fetchedAt)) cs = cs.slice(0, -1);
const n = cs.length;
const o = cs.map(r => +r[1]), h = cs.map(r => +r[2]), l = cs.map(r => +r[3]), c = cs.map(r => +r[4]), v = cs.map(r => +r[5]), t = cs.map(r => r[0]);
console.log("ETH 15m баров:", n, new Date(t[0]).toISOString().slice(0, 10), "→", new Date(t[n - 1]).toISOString().slice(0, 10));

// ---------- математика 70% ----------
function meanAbsRet(step) {
  let s = 0, m = 0;
  for (let i = 0; i + step < n; i++) { const r = Math.log(c[i + step] / c[i]); s += Math.abs(r); m++; }
  return s / m;
}
const mu = { "15m": meanAbsRet(1), "1h": meanAbsRet(4), "4h": meanAbsRet(16), "1d": meanAbsRet(96) };
const p = 0.70, edge = 2 * p - 1; // 0.4
const rhoSign = Math.sin(Math.PI * (p - 0.5)); // модель знаков: точность = 0.5 + arcsin(rho)/pi
const dprime = 2 * 0.5244005; const rhoPB = dprime / Math.sqrt(dprime * dprime + 4); // binormal: accuracy = Phi(d'/2)
function erf(x) { const s = x < 0 ? -1 : 1; x = Math.abs(x); const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, pp = 0.3275911; const tt = 1 / (1 + pp * x); const y = 1 - (((((a5 * tt + a4) * tt) + a3) * tt + a2) * tt + a1) * tt * Math.exp(-x * x); return s * y; }
const auc70 = 0.5 * (1 + erf(dprime / 2)); // AUC = Phi(d'/sqrt(2)), d' = 2*Phi^-1(0.70)
const costs = { futTaker: 0.001, futMaker: 0.0004, spotTaker: 0.002 };
const math = { p: 0.7, requiredCorrSign: +rhoSign.toFixed(3), requiredCorrPointBiserial: +rhoPB.toFixed(3), requiredAUC: +auc70.toFixed(3), horizons: {} };
console.log("\n=== Математика 70% (гауссова модель) ===");
console.log(`Для точности 70% нужно: AUC≈${auc70.toFixed(3)}; корреляция сигнала с доходностью ρ≈${rhoPB.toFixed(2)} (точечно-биссериальная) / ${rhoSign.toFixed(2)} (модель знаков). У нашей машины лучший AUC≈0.545.`);
for (const [k, v] of Object.entries(mu)) {
  const perTrade = edge * v; // ожидаемый signed return на сделку при p=0.7
  math.horizons[k] = { meanAbsRetPct: +(v * 100).toFixed(3), edgePerTradePct: +(perTrade * 100).toFixed(3), netFutTakerPct: +((perTrade - costs.futTaker) * 100).toFixed(3), netFutMakerPct: +((perTrade - costs.futMaker) * 100).toFixed(3), netSpotTakerPct: +((perTrade - costs.spotTaker) * 100).toFixed(3) };
  console.log(`${k}: E|r|=${(v * 100).toFixed(3)}%, при 70% ожидаемый ход ${perTrade >= 0 ? "+" : ""}${(perTrade * 100).toFixed(3)}% на сделку | net futures taker ${((perTrade - costs.futTaker) * 100).toFixed(3)}%, maker ${((perTrade - costs.futMaker) * 100).toFixed(3)}%, spot taker ${((perTrade - costs.spotTaker) * 100).toFixed(3)}%`);
}
// сколько независимых наблюдений нужно, чтобы отличить 70% от 50% (α=5%, мощность 80%)
const zA = 1.96, zB = 0.8416; const nNeeded = Math.ceil(((zA * Math.sqrt(0.25) + zB * Math.sqrt(0.21)) / 0.2) ** 2);
console.log(`Для проверки 70% против 50% (α=5%, мощность 80%): ~${nNeeded} независимых наблюдений.`);

// ---------- признаки ----------
const r1 = new Array(n).fill(0); for (let i = 1; i < n; i++) r1[i] = Math.log(c[i] / c[i - 1]);
const sma = (arr, w) => { const out = new Array(n).fill(NaN); let s = 0; for (let i = 0; i < n; i++) { s += arr[i]; if (i >= w) s -= arr[i - w]; if (i >= w - 1) out[i] = s / w; } return out; };
const stdArr = (arr, w, mean) => { const out = new Array(n).fill(NaN); for (let i = w - 1; i < n; i++) { let s = 0; for (let j = i - w + 1; j <= i; j++) s += (arr[j] - mean[i]) ** 2; out[i] = Math.sqrt(s / w); } return out; };
const e = (p) => { const out = new Array(n).fill(NaN); const a = 2 / (p + 1); let x = c[0]; out[0] = x; for (let i = 1; i < n; i++) { x = a * c[i] + (1 - a) * x; out[i] = x; } return out; };
const e12 = e(12), e26 = e(26), macd = e12.map((x, i) => x - e26[i]), sig = new Array(n).fill(NaN); { const a = 2 / 10; let s = macd[0]; sig[0] = s; for (let i = 1; i < n; i++) { s = a * macd[i] + (1 - a) * s; sig[i] = s; } }
const hist = macd.map((x, i) => x - sig[i]);
const rsi = new Array(n).fill(NaN); { let ag = 0, al = 0; for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= 14) { ag += up; al += dn; if (i === 14) { ag /= 14; al /= 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } else { ag = (ag * 13 + up) / 14; al = (al * 13 + dn) / 14; rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al); } } }
const atr = new Array(n).fill(NaN); { let a = 0; for (let i = 1; i < n; i++) { const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); if (i <= 14) { a += tr; if (i === 14) { a /= 14; atr[i] = a; } } else { a = (a * 13 + tr) / 14; atr[i] = a; } } }
const s20 = sma(c, 20), sd20 = stdArr(c, 20, s20);
const lv = v.map(x => Math.log1p(x)), lvM = sma(lv, 50), lvS = stdArr(lv, 50, lvM);
const vol20 = (() => { const m = new Array(n).fill(0); let s = 0, s2 = 0; for (let i = 1; i < n; i++) { s += r1[i]; s2 += r1[i] * r1[i]; if (i > 20) { s -= r1[i - 20]; s2 -= r1[i - 20] ** 2; } if (i >= 20) m[i] = Math.sqrt(Math.max(0, s2 / 20 - (s / 20) ** 2)) * 100; } return m; })();
const vol100 = (() => { const m = new Array(n).fill(0); let s = 0, s2 = 0; for (let i = 1; i < n; i++) { s += r1[i]; s2 += r1[i] * r1[i]; if (i > 100) { s -= r1[i - 100]; s2 -= r1[i - 100] ** 2; } if (i >= 100) m[i] = Math.sqrt(Math.max(0, s2 / 100 - (s / 100) ** 2)) * 100; } return m; })();
const trend5 = (i) => i < 6 ? 0 : Math.log(c[i - 1] / c[i - 6]);
const F = {
  r1: r1, r3: c.map((x, i) => i >= 3 ? Math.log(x / c[i - 3]) * 100 : NaN), r10: c.map((x, i) => i >= 10 ? Math.log(x / c[i - 10]) * 100 : NaN), r20: c.map((x, i) => i >= 20 ? Math.log(x / c[i - 20]) * 100 : NaN),
  rsi14: rsi.map(x => isNaN(x) ? NaN : x), macdHist: hist.map((x, i) => atr[i] > 0 ? x / atr[i] : NaN),
  bbPos: c.map((x, i) => i >= 20 && sd20[i] > 0 ? (x - s20[i]) / sd20[i] : NaN),
  vol20: vol20.map(x => x || NaN), vol100: vol100.map(x => x || NaN), volRatio: vol20.map((x, i) => vol100[i] > 0 ? x / vol100[i] : NaN),
  volZ: lv.map((x, i) => i >= 50 && lvS[i] > 0 ? (x - lvM[i]) / lvS[i] : NaN),
  bodyPct: c.map((x, i) => h[i] > l[i] ? Math.abs(x - o[i]) / (h[i] - l[i]) * 100 : NaN),
  uWickPct: c.map((x, i) => h[i] > l[i] ? (h[i] - Math.max(o[i], x)) / (h[i] - l[i]) * 100 : NaN),
  lWickPct: c.map((x, i) => h[i] > l[i] ? (Math.min(o[i], x) - l[i]) / (h[i] - l[i]) * 100 : NaN),
  rangePct: c.map((x, i) => (h[i] - l[i]) / x * 100),
};
const B = {
  bull: c.map((x, i) => x > o[i] ? 1 : 0), doji: F.bodyPct.map(x => x <= 10 ? 1 : 0),
  hammerDn: c.map((x, i) => (F.bodyPct[i] <= 35 && (Math.min(o[i], x) - l[i]) >= 2 * Math.abs(x - o[i]) && (h[i] - Math.max(o[i], x)) <= Math.max(Math.abs(x - o[i]), 0.1 * (h[i] - l[i])) && trend5(i) < 0) ? 1 : 0),
  shootStarUp: c.map((x, i) => (F.bodyPct[i] <= 35 && (h[i] - Math.max(o[i], x)) >= 2 * Math.abs(x - o[i]) && (Math.min(o[i], x) - l[i]) <= Math.max(Math.abs(x - o[i]), 0.1 * (h[i] - l[i])) && trend5(i) > 0) ? 1 : 0),
  bullEngulf: c.map((x, i) => i >= 1 && c[i - 1] < o[i - 1] && x > o[i] && x >= o[i - 1] && o[i] <= c[i - 1] && Math.abs(x - o[i]) > Math.abs(c[i - 1] - o[i - 1]) ? 1 : 0),
  bearEngulf: c.map((x, i) => i >= 1 && c[i - 1] > o[i - 1] && x < o[i] && x <= o[i - 1] && o[i] >= c[i - 1] && Math.abs(x - o[i]) > Math.abs(c[i - 1] - o[i - 1]) ? 1 : 0),
  insideBar: c.map((x, i) => i >= 1 && h[i] < h[i - 1] && l[i] > l[i - 1] ? 1 : 0),
  longLowerWick: F.lWickPct.map(x => x >= 60 ? 1 : 0), longUpperWick: F.uWickPct.map(x => x >= 60 ? 1 : 0),
};
const rows = []; const i0 = 120, i1 = n - 5;
for (let i = i0; i < i1; i++) rows.push(i);
const fwd1 = new Array(n).fill(NaN), fwd4 = new Array(n).fill(NaN);
for (let i = i0; i < i1; i++) { fwd1[i] = c[i + 1] / c[i] - 1; fwd4[i] = c[i + 4] / c[i] - 1; }
const split = Math.floor(n * 0.6);
const trainIdx = rows.filter(i => i < split);

// train-пороги и условия
const q = (arr, p) => { const s = arr.filter(x => Number.isFinite(x)).sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))]; };
const conds = [];
for (const [name, arr] of Object.entries(F)) {
  const tr = trainIdx.map(i => arr[i]).filter(Number.isFinite);
  if (tr.length < 1000) continue;
  for (const qq of [0.1, 0.2, 0.8, 0.9]) {
    const thr = q(tr, qq);
    const op = qq <= 0.5 ? "<=" : ">=";
    const idx = rows.filter(i => Number.isFinite(arr[i]) && (op === "<=" ? arr[i] <= thr : arr[i] >= thr));
    conds.push({ name: `${name}${op}${thr.toFixed(3)}`, f: name, op, thr, q: qq, idx });
  }
}
for (const [name, arr] of Object.entries(B)) {
  const idx = rows.filter(i => arr[i] === 1);
  conds.push({ name: `${name}==1`, f: name, op: "==", thr: 1, idx });
}
function evalIdx(idx) { let u1 = 0, u4 = 0, s1 = 0, s4 = 0; for (const i of idx) { if (fwd1[i] > 0) u1++; if (fwd4[i] > 0) u4++; s1 += fwd1[i]; s4 += fwd4[i]; } const m = idx.length; return { n: m, up1Pct: +(u1 / m * 100).toFixed(1), up4Pct: +(u4 / m * 100).toFixed(1), hit1: +(Math.max(u1, m - u1) / m * 100).toFixed(1), dir1: u1 >= m - u1 ? "up" : "down", hit4: +(Math.max(u4, m - u4) / m * 100).toFixed(1), dir4: u4 >= m - u4 ? "up" : "down", mean1Pct: +(s1 / m * 100).toFixed(3), mean4Pct: +(s4 / m * 100).toFixed(3) }; }
console.log(`\nУсловий (одиночных): ${conds.length} (пороги по train ${new Date(t[split]).toISOString().slice(0, 10)})`);

// одиночные + пары
const singles = conds.map(cd => ({ kind: "single", name: cd.name, idx: cd.idx }));
let best = [];
const allConds = conds.slice();
// пары только по хвостам q10/q90 и бинарным (чтобы не раздувать)
const pairConds = conds.filter(cd => cd.op === "==" || cd.q === 0.1 || cd.q === 0.9);
console.log(`Кандидатов для пар: ${pairConds.length}`);
const pairResults = [];
for (let a = 0; a < pairConds.length; a++) {
  const A = pairConds[a];
  for (let b = a + 1; b < pairConds.length; b++) {
    const Bc = pairConds[b];
    // пересечение отсортированных idx
    const ia = A.idx, ib = Bc.idx, inter = [];
    let x = 0, y = 0;
    while (x < ia.length && y < ib.length) { if (ia[x] === ib[y]) { inter.push(ia[x]); x++; y++; } else if (ia[x] < ib[y]) x++; else y++; }
    if (inter.length < 20) continue;
    const ev = evalIdx(inter);
    pairResults.push({ kind: "pair", name: A.name + " & " + Bc.name, idx: inter, ev });
  }
}
const allRes = [];
for (const cd of conds) { if (cd.idx.length >= 20) allRes.push({ kind: "single", name: cd.name, idx: cd.idx, ev: evalIdx(cd.idx) }); }
console.log(`Пар с n>=300: ${pairResults.length}`);
const results = [...allRes, ...pairResults];
const big = results.filter(r => r.ev.n >= 300);
const byHit1 = [...big].sort((a, b) => b.ev.hit1 - a.ev.hit1);
const byHit4 = [...big].sort((a, b) => b.ev.hit4 - a.ev.hit4);
console.log("\n=== Лучшие одиночные и пары (in-sample, n>=300) по 15m-горизонту ===");
for (const r of byHit1.slice(0, 8)) console.log(`${r.ev.hit1}% (${r.ev.dir1}) n=${r.ev.n} | 1h: ${r.ev.hit4}% | mean15m ${r.ev.mean1Pct}% mean1h ${r.ev.mean4Pct}% | ${r.kind}: ${r.name}`);
console.log("=== по 1h-горизонту ===");
for (const r of byHit4.slice(0, 8)) console.log(`${r.ev.hit4}% (${r.ev.dir4}) n=${r.ev.n} | 15m: ${r.ev.hit1}% | mean15m ${r.ev.mean1Pct}% mean1h ${r.ev.mean4Pct}% | ${r.kind}: ${r.name}`);
// сколько условий достигают 70% при разных n
const cnt70 = (minN, maxN) => results.filter(r => r.ev.hit1 >= 70 && r.ev.n >= minN && r.ev.n <= maxN).length;
const cnt65 = (minN, maxN) => results.filter(r => r.ev.hit1 >= 65 && r.ev.n >= minN && r.ev.n <= maxN).length;
console.log(`\nУсловий с hit(15m)>=70%: n>=300: ${cnt70(300, 1e9)}; 100<=n<300: ${cnt70(100, 299)}; 50<=n<100: ${cnt70(50, 99)}; 20<=n<50: ${cnt70(20, 49)}; всего условий оценено ${results.length}; лучшее с n>=300: ${byHit1[0].ev.hit1}%`);
const best1 = byHit1.slice(0, 10).map(r => ({ kind: r.kind, name: r.name, n: r.ev.n, hit15m: r.ev.hit1, hit1h: r.ev.hit4, dir15m: r.ev.dir1, mean15mPct: r.ev.mean1Pct }));
// OOS для топ-10: тест на последних 40% (пороги уже из train)
function evalOOS(idx) { const sub = idx.filter(i => i >= split); if (sub.length < 30) return { n: sub.length, hit1: null, hit4: null }; const ev = evalIdx(sub); return { n: ev.n, hit15m: ev.hit1, hit1h: ev.hit4, dir15m: ev.dir1, mean15mPct: ev.mean1Pct }; }
const oos = byHit1.slice(0, 10).map(r => ({ name: r.name, inSample: { n: r.ev.n, hit15m: r.ev.hit1, hit1h: r.ev.hit4 }, oos: evalOOS(r.idx) }));
console.log("\n=== OOS-проверка топ-10 условий (тест = последние 40%) ===");
for (const x of oos) console.log(`${x.name} | in: n=${x.inSample.n} hit15m=${x.inSample.hit15m}% hit1h=${x.inSample.hit1h}% | OOS: n=${x.oos.n} hit15m=${x.oos.hit15m}% hit1h=${x.oos.hit1h}%`);

fs.writeFileSync("data/reverse-70-results.json", JSON.stringify({ generatedAt: new Date().toISOString(), data: { bars: n, from: new Date(t[0]).toISOString(), to: new Date(t[n - 1]).toISOString(), trainSplit: new Date(t[split]).toISOString() }, math, counts: { conditionsEvaluated: results.length, hit70_n300plus: cnt70(300, 1e9), hit70_n100_299: cnt70(100, 299), hit70_n50_99: cnt70(50, 99), hit70_n20_49: cnt70(20, 49), hit65_n300plus: cnt65(300, 1e9) }, top15m: best1, top1h: byHit4.slice(0, 10).map(r => ({ kind: r.kind, name: r.name, n: r.ev.n, hit15m: r.ev.hit1, hit1h: r.ev.hit4, dir1h: r.ev.dir4, mean1hPct: r.ev.mean4Pct })), oos }, null, 2));
console.log("\nJSON: data/reverse-70-results.json");
