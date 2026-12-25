#!/usr/bin/env node
// candle-patterns.mjs — анализ свечей «по правилам»: хвосты, тело, полые (bull) / не полые (bear) свечи.
// Данные: ETHUSDT/BTCUSDT 15m (3 года, Binance spot; кэш в data/) и ETHUSDT/BTCUSDT 1d (3 года).
// Паттерны: дожи, молот, повешенный, падающая звезда, перевёрнутый молот, бычье/медвежье поглощение,
// харами, три белых солдата, три чёрных вороны, марубозу, спиннинг, inside bar, длинные хвосты, пин-бары.
// Метрики: частота, средний fwd return на H баров (15m: 1/4/16 = 15m/1h/4h; 1d: 1/3/7 = дни),
// hit rate по направлению паттерна, net после 0.1% на круг, t-стат; сравнение с неусловным baseline.
// Запуск: node candle-patterns.mjs
import fs from "node:fs";

function load(path, dropLastIncompleteMs) {
  const j = JSON.parse(fs.readFileSync(path, "utf8"));
  let cs = j.candles;
  if (dropLastIncompleteMs && cs.length && cs[cs.length - 1][0] + dropLastIncompleteMs > Date.now()) cs = cs.slice(0, -1);
  return cs;
}
const datasets = {
  "ETHUSDT-15m": { cs: load("data/eth-15m-3y.json", 900000), H: [1, 4, 16], hName: { 1: "15m", 4: "1h", 16: "4h" } },
  "BTCUSDT-15m": { cs: load("data/btc-15m-3y.json", 900000), H: [1, 4, 16], hName: { 1: "15m", 4: "1h", 16: "4h" } },
  "ETHUSDT-1d": { cs: load("data/ETHUSDT-1d-3y.json", 86400000), H: [1, 3, 7], hName: { 1: "1д", 3: "3д", 7: "7д" } },
  "BTCUSDT-1d": { cs: load("data/BTCUSDT-1d-3y.json", 86400000), H: [1, 3, 7], hName: { 1: "1д", 3: "3д", 7: "7д" } },
};
const COST = 0.001; // 0.1% на круг (фьючерс тейкер 2×0.05%)
const out = { generatedAt: new Date().toISOString(), costRoundTripPct: 0.1, datasets: {} };

function analyze(name, cs, HList, hName) {
  const n = cs.length;
  const t = cs.map(c => c[0]), o = cs.map(c => +c[1]), h = cs.map(c => +c[2]), l = cs.map(c => +c[3]), c = cs.map(c => +c[4]);
  const F = [];
  for (let i = 0; i < n; i++) {
    const rng = h[i] - l[i], body = Math.abs(c[i] - o[i]), up = h[i] - Math.max(o[i], c[i]), dn = Math.min(o[i], c[i]) - l[i];
    const bull = c[i] > o[i], bear = c[i] < o[i];
    F.push({ rng, body, up, dn, bull, bear, bp: rng > 0 ? body / rng : 0, upP: rng > 0 ? up / rng : 0, dnP: rng > 0 ? dn / rng : 0 });
  }
  const trend = (i) => { if (i < 6) return 0; return Math.log(c[i - 1] / c[i - 6]); };
  const P = {};
  const add = (nm, dir, fn) => { const occ = []; for (let i = 2; i < n - 1; i++) { if (fn(i)) occ.push(i); } P[nm] = { dir, occ }; };
  add("doji", 0, i => F[i].rng > 0 && F[i].bp <= 0.1);
  const hammerShape = i => F[i].bp <= 0.35 && F[i].dn >= 2 * F[i].body && F[i].up <= Math.max(F[i].body, 0.1 * F[i].rng);
  add("hammer_downtrend", 1, i => hammerShape(i) && trend(i) < 0);
  add("hammer_any", 1, i => hammerShape(i));
  add("hanging_man_uptrend", -1, i => hammerShape(i) && trend(i) > 0);
  const starShape = i => F[i].bp <= 0.35 && F[i].up >= 2 * F[i].body && F[i].dn <= Math.max(F[i].body, 0.1 * F[i].rng);
  add("shooting_star_uptrend", -1, i => starShape(i) && trend(i) > 0);
  add("inv_hammer_downtrend", 1, i => starShape(i) && trend(i) < 0);
  add("bull_engulf", 1, i => F[i - 1] && F[i - 1].bear && F[i].bull && c[i] >= o[i - 1] && o[i] <= c[i - 1] && F[i].body > F[i - 1].body);
  add("bear_engulf", -1, i => F[i - 1] && F[i - 1].bull && F[i].bear && c[i] <= o[i - 1] && o[i] >= c[i - 1] && F[i].body > F[i - 1].body);
  add("bull_harami", 1, i => F[i - 1] && F[i - 1].bear && F[i].bull && o[i] >= c[i - 1] && c[i] <= o[i - 1]);
  add("bear_harami", -1, i => F[i - 1] && F[i - 1].bull && F[i].bear && o[i] <= c[i - 1] && c[i] >= o[i - 1]);
  add("three_white_soldiers", 1, i => i >= 2 && F[i].bull && F[i - 1].bull && F[i - 2].bull && c[i] > c[i - 1] && c[i - 1] > c[i - 2] && F[i].bp >= 0.4 && F[i - 1].bp >= 0.4 && F[i - 2].bp >= 0.4);
  add("three_black_crows", -1, i => i >= 2 && F[i].bear && F[i - 1].bear && F[i - 2].bear && c[i] < c[i - 1] && c[i - 1] < c[i - 2] && F[i].bp >= 0.4 && F[i - 1].bp >= 0.4 && F[i - 2].bp >= 0.4);
  add("marubozu_bull", 1, i => F[i].bull && F[i].bp >= 0.9);
  add("marubozu_bear", -1, i => F[i].bear && F[i].bp >= 0.9);
  add("spinning_top", 0, i => F[i].bp <= 0.3 && F[i].upP >= 0.25 && F[i].dnP >= 0.25);
  add("inside_bar", 0, i => h[i] < h[i - 1] && l[i] > l[i - 1]);
  add("long_lower_wick", 1, i => F[i].dnP >= 0.6);
  add("long_upper_wick", -1, i => F[i].upP >= 0.6);
  add("pin_bull", 1, i => F[i].dn >= 2 * F[i].body && F[i].dnP >= 0.6);
  add("pin_bear", -1, i => F[i].up >= 2 * F[i].body && F[i].upP >= 0.6);

  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const std = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const base = {};
  for (const H of HList) { const r = []; for (let i = 0; i + H < n; i++) r.push(c[i + H] / c[i] - 1); base[H] = { meanPct: +(mean(r) * 100).toFixed(3), upPct: +(r.filter(x => x > 0).length / r.length * 100).toFixed(1) }; }
  const res = { n, from: new Date(t[0]).toISOString(), to: new Date(t[n - 1]).toISOString(), baseline: base, patterns: {}, anatomy: {} };
  for (const [nm, { dir, occ }] of Object.entries(P)) {
    const pr = { dir, n: occ.length, byH: {} };
    for (const H of HList) {
      const r = occ.filter(i => i + H < n).map(i => c[i + H] / c[i] - 1);
      if (!r.length) { pr.byH[`H${H}`] = null; continue; }
      const m = mean(r), sd = std(r), nH = r.length;
      const hit = dir > 0 ? r.filter(x => x > 0).length / nH : dir < 0 ? r.filter(x => x < 0).length / nH : r.filter(x => x > 0).length / nH;
      const meanNet = dir !== 0 ? dir * m - COST : m - COST;
      pr.byH[`H${H}`] = { n: nH, meanPct: +(m * 100).toFixed(3), hitPct: +(hit * 100).toFixed(1), netPct: +(meanNet * 100).toFixed(3), t: +(m / (sd / Math.sqrt(nH) || 1e-12)).toFixed(2), vsBasePct: +((m - base[H].meanPct / 100) * 100).toFixed(3) };
    }
    res.patterns[nm] = pr;
  }
  // анатомия свечи: корреляции и крайние децили
  const feats = { bullDummy: F.map(x => x.bull ? 1 : 0), bodyPct: F.map(x => x.bp), upperWickPct: F.map(x => x.upP), lowerWickPct: F.map(x => x.dnP), rangePct: F.map(x => x.rng / c[0]) };
  for (const [fn, arr] of Object.entries(feats)) {
    res.anatomy[fn] = {};
    for (const H of HList) {
      const xs = [], ys = [];
      for (let i = 0; i + H < n; i++) { xs.push(arr[i]); ys.push(c[i + H] / c[i] - 1); }
      const mx = mean(xs), my = mean(ys); let sxx = 0, syy = 0, sxy = 0; for (let i = 0; i < xs.length; i++) { sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
      const corr = sxy / Math.sqrt(sxx * syy || 1e-30);
      const sorted = xs.map((v, i) => [v, ys[i]]).sort((a, b) => a[0] - b[0]); const q = Math.floor(sorted.length * 0.1);
      const lo = mean(sorted.slice(0, q).map(x => x[1])), hi = mean(sorted.slice(-q).map(x => x[1]));
      res.anatomy[fn][`H${H}`] = { corr: +corr.toFixed(4), lowDecileMeanPct: +(lo * 100).toFixed(3), highDecileMeanPct: +(hi * 100).toFixed(3) };
    }
  }
  return res;
}

for (const [name, d] of Object.entries(datasets)) {
  const res = analyze(name, d.cs, d.H, d.hName);
  out.datasets[name] = res;
  console.log(`\n=== ${name}: ${res.n} баров, ${res.from.slice(0, 10)} → ${res.to.slice(0, 10)}`);
  console.log("  baseline:", Object.entries(res.baseline).map(([H, b]) => `H${H}(${d.hName[H]}): mean ${b.meanPct}%, up ${b.upPct}%`).join(" | "));
  const rows = Object.entries(res.patterns).filter(([, p]) => p.n >= 5).sort((a, b) => b[1].n - a[1].n);
  for (const [nm, p] of rows) {
    const s = d.H.map(H => { const x = p.byH[`H${H}`]; return x ? `${d.hName[H]}: n=${x.n} mean ${x.meanPct}% hit${p.dir > 0 ? "↑" : p.dir < 0 ? "↓" : "↑"} ${x.hitPct}% t=${x.t} net ${x.netPct}%` : `${d.hName[H]}: -`; }).join(" | ");
    console.log(`  ${nm.padEnd(24)} dir ${String(p.dir).padStart(2)} n=${String(p.n).padStart(4)} | ${s}`);
  }
  console.log("  anatomy (corr / lowDecile→highDecile mean fwd):");
  for (const [fn, a] of Object.entries(res.anatomy)) console.log(`   ${fn.padEnd(14)} ` + Object.entries(a).map(([H, x]) => `${d.hName[H.replace("H", "")]}: corr ${x.corr} lo ${x.lowDecileMeanPct}% hi ${x.highDecileMeanPct}%`).join(" | "));
}

fs.writeFileSync("data/candle-patterns-results.json", JSON.stringify(out, null, 2));
console.log("\nJSON: data/candle-patterns-results.json");

// ===== SVG: свечи ETH последние 96 баров 15m и 180 дней 1d, полые/закрашенные + метки паттернов =====
function candleSvg(cs, title, file, count, labelEvery) {
  const W = 1300, Hh = 640, L = 60, R = 20, T = 70, B = 40, ph = Hh - T - B;
  const arr = cs.slice(-count);
  const n = arr.length;
  const hi = Math.max(...arr.map(c => +c[2])) * 1.02, lo = Math.min(...arr.map(c => +c[3])) * 0.98;
  const step = (W - L - R) / n, bw = Math.max(1, Math.min(9, step * 0.62));
  const x = i => L + step * (i + 0.5);
  const y = v => T + (hi - v) / (hi - lo) * ph;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" font-family="Arial, sans-serif"><rect width="${W}" height="${Hh}" fill="#fff"/><text x="${L}" y="22" font-size="15" font-weight="bold">${title}</text><text x="${L}" y="42" font-size="11" fill="#555">Полые свечи — рост (close > open), закрашенные — падение (close < open). Метки: H — молот вниз-тренде, SS — падающая звезда, BE — бычье поглощение, SE — медвежье поглощение, 3W/3B — три солдата/вороны, PB/PS — пин-бар</text>`;
  const yT = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = lo + f * (hi - lo); return `<line x1="${L}" y1="${y(v).toFixed(1)}" x2="${W - R}" y2="${y(v).toFixed(1)}" stroke="#eee"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" font-size="10" text-anchor="end">${v.toFixed(0)}</text>`; }).join("");
  // паттерны (те же правила, что в analyze)
  const t = arr.map(c => c[0]), o = arr.map(c => +c[1]), h = arr.map(c => +c[2]), l = arr.map(c => +c[3]), cl = arr.map(c => +c[4]);
  const F = []; for (let i = 0; i < n; i++) { const rng = h[i] - l[i], body = Math.abs(cl[i] - o[i]), up = h[i] - Math.max(o[i], cl[i]), dn = Math.min(o[i], cl[i]) - l[i]; F.push({ rng, body, up, dn, bull: cl[i] > o[i], bear: cl[i] < o[i], bp: rng > 0 ? body / rng : 0, upP: rng > 0 ? up / rng : 0, dnP: rng > 0 ? dn / rng : 0 }); }
  const trend = i => { if (i < 6) return 0; return Math.log(cl[i - 1] / cl[i - 6]); };
  const marks = [];
  for (let i = 2; i < n; i++) {
    const f = F[i], p = F[i - 1], p2 = F[i - 2];
    if (f.bp <= 0.35 && f.dn >= 2 * f.body && f.up <= Math.max(f.body, 0.1 * f.rng) && trend(i) < 0) marks.push([i, 1, "H"]);
    else if (f.bp <= 0.35 && f.up >= 2 * f.body && f.dn <= Math.max(f.body, 0.1 * f.rng) && trend(i) > 0) marks.push([i, -1, "SS"]);
    else if (p && p.bear && f.bull && cl[i] >= o[i - 1] && o[i] <= cl[i - 1] && f.body > p.body) marks.push([i, 1, "BE"]);
    else if (p && p.bull && f.bear && cl[i] <= o[i - 1] && o[i] >= cl[i - 1] && f.body > p.body) marks.push([i, -1, "SE"]);
    else if (i >= 2 && f.bull && p.bull && p2.bull && cl[i] > cl[i - 1] && cl[i - 1] > cl[i - 2] && f.bp >= 0.4 && p.bp >= 0.4 && p2.bp >= 0.4) marks.push([i, 1, "3W"]);
    else if (i >= 2 && f.bear && p.bear && p2.bear && cl[i] < cl[i - 1] && cl[i - 1] < cl[i - 2] && f.bp >= 0.4 && p.bp >= 0.4 && p2.bp >= 0.4) marks.push([i, -1, "3B"]);
  }
  for (const [i, dir, label] of marks) {
    const yy = dir > 0 ? y(l[i]) + 16 : y(h[i]) - 10;
    s += `<text x="${x(i).toFixed(1)}" y="${yy.toFixed(1)}" font-size="10" font-weight="bold" fill="${dir > 0 ? "#0a7" : "#c33"}" text-anchor="middle">${label}</text>`;
  }
  for (let i = 0; i < n; i++) {
    const bull = cl[i] > o[i];
    s += `<line x1="${x(i).toFixed(1)}" y1="${y(h[i]).toFixed(1)}" x2="${x(i).toFixed(1)}" y2="${y(l[i]).toFixed(1)}" stroke="${bull ? "#0a7" : "#c33"}" stroke-width="1"/>`;
    const y1 = y(Math.max(o[i], cl[i])), y2 = y(Math.min(o[i], cl[i]));
    const bh = Math.max(1, y2 - y1);
    s += `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${bull ? "#fff" : "#c33"}" stroke="${bull ? "#0a7" : "#c33"}" stroke-width="1"/>`;
  }
  for (let i = 0; i < n; i += labelEvery) s += `<text x="${x(i).toFixed(1)}" y="${Hh - 14}" font-size="10" text-anchor="middle">${new Date(t[i]).toISOString().slice(0, 16).replace("T", " ")}</text>`;
  s += `${yT}</svg>`;
  fs.writeFileSync(file, s); console.log("SVG:", file);
}
candleSvg(datasets["ETHUSDT-15m"].cs, "ETHUSDT 15m (Binance spot): полые/не полые свечи и паттерны, последние 96 баров", "data/ethusdt-candles-15m.svg", 96, 12);
candleSvg(datasets["ETHUSDT-1d"].cs, "ETHUSDT 1d (Binance spot): полые/не полые свечи и паттерны, последние 180 дней", "data/ethusdt-candles-1d.svg", 180, 30);
