#!/usr/bin/env node
// btc-mentions.mjs — упоминания биткоина в интернете и новостях на графике цены BTC.
// Источники упоминаний (дневные, 2023-12-22 → 2026-12-21):
//  1) Wikipedia (en) "Bitcoin" pageviews — внимание/интерес в интернете (Wikimedia REST API, бесплатно);
//  2) Hacker News — число story-постов с упоминанием bitcoin за день (Algolia HN API, бесплатно).
//     (GDELT DOC API для газетных упоминаний в этом окружении отдаёт 429 — зафиксировано в отчёте.)
// Цена: Binance BTCUSDT 1d (data/BTCUSDT-1d-3y.json).
// Считаем корреляции (одновременно/следующий день/следующие 7 дней), реакцию цены на всплески упоминаний,
// строим SVG: цена + упоминания (7-дневное среднее, кратность к среднему).
// Запуск: node btc-mentions.mjs
import fs from "node:fs";

const START = "2023-12-22", END = "2026-12-21";
function datesBetween(a, b) { const out = []; for (let t = Date.parse(a + "T00:00:00Z"); t <= Date.parse(b + "T00:00:00Z"); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; }
const dates = datesBetween(START, END);

async function getJSON(url, tries = 4) {
  let last;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { "User-Agent": "crypto-research/1.0" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
    catch (e) { last = e; await new Promise(z => setTimeout(z, 600 * (k + 1))); }
  }
  throw last;
}

// ---------- Wikipedia pageviews ----------
async function fetchWiki() {
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/Bitcoin/daily/${START.replace(/-/g, "")}/${END.replace(/-/g, "")}`;
  const j = await getJSON(url);
  const m = new Map();
  for (const it of j.items || []) { const ts = it.timestamp; const d = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`; m.set(d, it.views); }
  return m;
}
// ---------- Hacker News stories про bitcoin ----------
async function fetchHN() {
  const res = new Array(dates.length).fill(null);
  let idx = 0;
  async function worker() {
    for (;;) {
      const i = idx++; if (i >= dates.length) return;
      const d = dates[i]; const t0 = Date.parse(d + "T00:00:00Z") / 1000, t1 = t0 + 86400;
      try {
        const j = await getJSON(`https://hn.algolia.com/api/v1/search_by_date?query=bitcoin&tags=story&numericFilters=created_at_i%3E${t0},created_at_i%3C${t1}&hitsPerPage=0`);
        res[i] = j.nbHits ?? 0;
      } catch (e) { res[i] = null; }
    }
  }
  await Promise.all(Array.from({ length: 6 }, () => worker()));
  const m = new Map();
  for (let i = 0; i < dates.length; i++) if (res[i] !== null) m.set(dates[i], res[i]);
  return m;
}

console.log("Качаю Wikipedia pageviews и HN counts за", dates.length, "дней ...");
const [wiki, hn] = await Promise.all([fetchWiki(), fetchHN()]);
console.log("Wikipedia дней:", wiki.size, "| HN дней:", hn.size);

// цена BTC
const k = JSON.parse(fs.readFileSync("data/BTCUSDT-1d-3y.json", "utf8")).candles;
const pm = new Map(); for (const c of k) pm.set(new Date(c[0]).toISOString().slice(0, 10), +c[4]);

// выравнивание
const rows = [];
for (const d of dates) {
  const w = wiki.get(d), h = hn.get(d), p = pm.get(d);
  if (w === undefined || h === undefined || p === undefined) continue;
  rows.push({ d, w, h, p });
}
console.log("совмещено дней:", rows.length, rows[0].d, "→", rows[rows.length - 1].d);

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const std = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
function corr(a, b) { const n = a.length, ma = mean(a), mb = mean(b); let saa = 0, sbb = 0, sab = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; saa += x * x; sbb += y * y; sab += x * y; } return sab / Math.sqrt(saa * sbb || 1e-30); }
const logArr = a => a.map(x => Math.log(Math.max(1e-9, x)));
const n = rows.length;
const ret1 = rows.map((r, i) => i > 0 ? Math.log(r.p / rows[i - 1].p) : 0);
const ret7 = rows.map((r, i) => i + 7 < n ? Math.log(rows[i + 7].p / r.p) : NaN);
const retNext = rows.map((r, i) => i + 1 < n ? Math.log(rows[i + 1].p / r.p) : NaN);
// 7-дневное среднее упоминаний (сглаживание)
const ma7 = (arr) => arr.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 6); j <= i; j++) { s += arr[j]; c++; } return s / c; });
const wMA = ma7(rows.map(r => r.w)), hMA = ma7(rows.map(r => r.h));
const wNorm = wMA.map(x => x / mean(wMA)), hNorm = hMA.map(x => x / mean(hMA));

// корреляции
const stats = {};
const lp = logArr(rows.map(r => r.p));
for (const [name, series] of [["Wikipedia (pageviews)", rows.map(r => r.w)], ["Hacker News (stories)", rows.map(r => r.h)]]) {
  const l = logArr(series);
  const z = l.map((x, i) => (x - mean(l)) / (std(l) || 1e-9));
  const zPrev = z.map((x, i) => i > 0 ? z[i - 1] : NaN);
  const valid = (a) => a.map((v, i) => [v, i]).filter(([v]) => Number.isFinite(v));
  const c7 = (() => { const xs = [], ys = []; for (let i = 0; i < n - 7; i++) { xs.push(z[i]); ys.push(ret7[i]); } return corr(xs, ys); })();
  const cSame = corr(z, ret1);
  const cNext = (() => { const xs = [], ys = []; for (let i = 0; i < n - 1; i++) { xs.push(z[i]); ys.push(retNext[i]); } return corr(xs, ys); })();
  const cLevel = corr(l, lp);
  const cPast = (() => { const xs = [], ys = []; for (let i = 1; i < n; i++) { xs.push(z[i]); ys.push(ret1[i - 1]); } return corr(xs, ys); })();
  // условно: после топ-10% упоминаний
  const thr = [...z].sort((a, b) => a - b)[Math.floor(0.9 * (n - 1))];
  const nextAfterHigh = [], next7AfterHigh = [];
  for (let i = 1; i < n - 1; i++) if (z[i] >= thr) { nextAfterHigh.push(retNext[i]); if (Number.isFinite(ret7[i])) next7AfterHigh.push(ret7[i]); }
  const uncondNext = retNext.filter(Number.isFinite), uncond7 = ret7.filter(Number.isFinite);
  stats[name] = {
    corrWithPriceLevel: +cLevel.toFixed(3), corrSameDayReturn: +cSame.toFixed(3), corrPrevDayReturn: +cPast.toFixed(3), corrNextDayReturn: +cNext.toFixed(3), corrNext7dReturn: +c7.toFixed(3),
    highThresholdZ: +thr.toFixed(2),
    afterHighNextDay: { n: nextAfterHigh.length, meanPct: +(mean(nextAfterHigh) * 100).toFixed(3), hitUpPct: +(nextAfterHigh.filter(x => x > 0).length / nextAfterHigh.length * 100).toFixed(1) },
    uncondNextDay: { meanPct: +(mean(uncondNext) * 100).toFixed(3), hitUpPct: +(uncondNext.filter(x => x > 0).length / uncondNext.length * 100).toFixed(1) },
    afterHighNext7d: { n: next7AfterHigh.length, meanPct: +(mean(next7AfterHigh) * 100).toFixed(3) },
    uncondNext7d: { meanPct: +(mean(uncond7) * 100).toFixed(3) },
  };
  console.log(`\n${name}: corr(level) ${stats[name].corrWithPriceLevel}, corr(same-day) ${stats[name].corrSameDayReturn}, corr(prev-day) ${stats[name].corrPrevDayReturn}, corr(next-day) ${stats[name].corrNextDayReturn}, corr(next7d) ${stats[name].corrNext7dReturn}`);
  console.log(`  после топ-10% упоминаний (z>=${thr.toFixed(2)}): next-day mean ${stats[name].afterHighNextDay.meanPct}% hitUp ${stats[name].afterHighNextDay.hitUpPct}% (n=${stats[name].afterHighNextDay.n}) vs uncond ${stats[name].uncondNextDay.meanPct}% / ${stats[name].uncondNextDay.hitUpPct}%`);
  console.log(`  next-7d mean ${stats[name].afterHighNext7d.meanPct}% (n=${stats[name].afterHighNext7d.n}) vs uncond ${stats[name].uncondNext7d.meanPct}%`);
}
// топ-10 дней по Wikipedia и HN
const topW = [...rows].sort((a, b) => b.w - a.w).slice(0, 10).map(r => { const i = rows.findIndex(x => x.d === r.d); return { d: r.d, w: r.w, h: r.h, p: r.p, ret1Pct: i < n - 1 ? +((Math.log(rows[i + 1].p / r.p)) * 100).toFixed(2) : null }; });
const topH = [...rows].sort((a, b) => b.h - a.h).slice(0, 10).map(r => { const i = rows.findIndex(x => x.d === r.d); return { d: r.d, h: r.h, w: r.w, p: r.p, ret1Pct: i < n - 1 ? +((Math.log(rows[i + 1].p / r.p)) * 100).toFixed(2) : null }; });
console.log("\nТоп-5 дней по Wikipedia:", topW.slice(0, 5).map(x => `${x.d} (w=${x.w}, next-day ${x.ret1Pct}%)`).join(" | "));
console.log("Топ-5 дней по HN:", topH.slice(0, 5).map(x => `${x.d} (h=${x.h}, next-day ${x.ret1Pct}%)`).join(" | "));

fs.writeFileSync("data/bitcoin-mentions-results.json", JSON.stringify({ generatedAt: new Date().toISOString(), sources: { wiki: "Wikimedia pageviews en.wikipedia 'Bitcoin' (daily)", hn: "Hacker News Algolia: tags=story, query=bitcoin (daily count)", price: "Binance BTCUSDT 1d" }, period: { from: rows[0].d, to: rows[rows.length - 1].d, n }, stats, topWikiDays: topW, topHnDays: topH, note: "GDELT DOC API (новости) в этом окружении отдаёт HTTP 429; для газетных упоминаний нужен другой источник/повтор позже" }, null, 2));

// ---------- SVG ----------
const W = 1300, Hh = 780, L = 70, R = 30, T = 60, P1H = 380, GAP = 90, P2H = 210;
const x = i => L + i / (n - 1) * (W - L - R);
const prices = rows.map(r => r.p), pmin = Math.min(...prices) * 0.95, pmax = Math.max(...prices) * 1.05;
const yP = v => T + (pmax - v) / (pmax - pmin) * P1H;
const mmin = Math.min(...wNorm, ...hNorm) * 0.95, mmax = Math.max(...wNorm, ...hNorm) * 1.05;
const yM = v => T + P1H + GAP + (mmax - v) / (mmax - mmin) * P2H;
const line = (vals, yfn, color, w = 1.5) => `<polyline fill="none" stroke="${color}" stroke-width="${w}" points="${vals.map((v, i) => x(i).toFixed(1) + "," + yfn(v).toFixed(1)).join(" ")}"/>`;
const yT1 = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = pmin + f * (pmax - pmin); return `<line x1="${L}" y1="${yP(v).toFixed(1)}" x2="${W - R}" y2="${yP(v).toFixed(1)}" stroke="#eee"/><text x="${L - 6}" y="${(yP(v) + 4).toFixed(1)}" font-size="10" text-anchor="end">${v.toFixed(0)}</text>`; }).join("");
const yT2 = [0, 0.25, 0.5, 0.75, 1].map(f => { const v = mmin + f * (mmax - mmin); return `<line x1="${L}" y1="${yM(v).toFixed(1)}" x2="${W - R}" y2="${yM(v).toFixed(1)}" stroke="#eee"/><text x="${L - 6}" y="${(yM(v) + 4).toFixed(1)}" font-size="10" text-anchor="end">${v.toFixed(1)}×</text>`; }).join("");
const xT = [0, 0.25, 0.5, 0.75, 1].map(f => { const i = Math.round(f * (n - 1)); return `<text x="${x(i).toFixed(1)}" y="${T + P1H + GAP + P2H + 20}" font-size="10" text-anchor="middle">${rows[i].d.slice(2)}</text>`; }).join("");
// отметки топ-5% дней по Wikipedia на цене
const wThr = [...rows.map(r => r.w)].sort((a, b) => a - b)[Math.floor(0.95 * (n - 1))];
const marks = rows.map((r, i) => r.w >= wThr ? `<circle cx="${x(i).toFixed(1)}" cy="${yP(r.p).toFixed(1)}" r="3" fill="#ff7f0e"/>` : "").join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" font-family="Arial, sans-serif">
<rect width="${W}" height="${Hh}" fill="#fff"/>
<text x="${L}" y="24" font-size="16" font-weight="bold">BTC (Binance, 1d) и упоминания биткоина в интернете/новостях, ${rows[0].d} → ${rows[rows.length - 1].d}</text>
<text x="${L}" y="42" font-size="11" fill="#555">Оранжевые точки на цене — топ-5% дней по просмотрам Wikipedia. Корреляции: Wikipedia с ценой (уровень) ${stats["Wikipedia (pageviews)"].corrWithPriceLevel}, с next-day доходностью ${stats["Wikipedia (pageviews)"].corrNextDayReturn}, next7d ${stats["Wikipedia (pageviews)"].corrNext7dReturn}; HN с ценой ${stats["Hacker News (stories)"].corrWithPriceLevel}, next-day ${stats["Hacker News (stories)"].corrNextDayReturn}, next7d ${stats["Hacker News (stories)"].corrNext7dReturn}. GDELT (газеты) — 429, не включён.</text>
${yT1}${line(prices, yP, "#111", 1.4)}${marks}
<text x="${L}" y="${T + P1H + 22}" font-size="12" font-weight="bold">Цена BTC, USDT</text>
<text x="${L}" y="${T + P1H + GAP + 14}" font-size="12" font-weight="bold">Упоминания, 7-дневное среднее, кратность к среднему: <tspan fill="#1f77b4">— Wikipedia pageviews</tspan>, <tspan fill="#2ca02c">— Hacker News stories про bitcoin</tspan></text>
${yT2}${line(wNorm, yM, "#1f77b4", 1.6)}${line(hNorm, yM, "#2ca02c", 1.6)}${xT}
</svg>`;
fs.writeFileSync("data/btc-mentions-chart.svg", svg);
console.log("\nSVG: data/btc-mentions-chart.svg | JSON: data/bitcoin-mentions-results.json");
