#!/usr/bin/env node
// data-mine.mjs — что можно извлечь из накопленных данных для заработка.
// 1) Дельта-нейтральный carry: long spot ETH + short perp ETH, сбор фандинга; бэктест за 3 года.
// 2) F&G-экстремумы: buy при страхе / short при жадности, горизонты 1/3/7/14/30 дней.
// Данные: data/eth-15m-3y.json (spot 15m 3 года), fapi klines 1d (perp), fapi fundingRate, alternative.me F&G.
// Запуск: node data-mine.mjs
import fs from "node:fs";

async function getJSON(url) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { if (k === 3) throw e; await new Promise(z => setTimeout(z, 800 * (k + 1))); }
  }
}

const raw = JSON.parse(fs.readFileSync("data/eth-15m-3y.json", "utf8"));
const c15 = raw.candles;
// дневные close из 15m; последний неполный день отбрасываем
const dayClose = new Map();
for (const c of c15) { const d = Math.floor(c[0] / 86400000) * 86400000; dayClose.set(d, c[4]); }
const lastC = c15[c15.length - 1][0];
const partialDay = Math.floor(lastC / 86400000) * 86400000;
const lastDayStart = Math.floor(lastC / 86400000) * 86400000;
dayClose.delete(lastDayStart); // последний день неполный — убираем
const spotDays = [...dayClose.keys()].sort((a, b) => a - b);
console.log("Spot дней:", spotDays.length, new Date(spotDays[0]).toISOString().slice(0, 10), "→", new Date(spotDays[spotDays.length - 1]).toISOString().slice(0, 10));

// perp daily klines
const perpRaw = await getJSON("https://fapi.binance.com/fapi/v1/klines?symbol=ETHUSDT&interval=1d&limit=1500");
const perpClose = new Map();
for (const c of perpRaw) { const d = Math.floor(c[0] / 86400000) * 86400000; perpClose.set(d, +c[4]); }

// funding
let funding = [];
let fstart = spotDays[0];
for (;;) {
  const f = await getJSON(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=ETHUSDT&limit=1000&startTime=${fstart}`);
  for (const x of f) funding.push([+x.fundingTime, +x.fundingRate]);
  if (f.length < 1000) break;
  fstart = f[f.length - 1].fundingTime + 1;
}
funding.sort((a, b) => a[0] - b[0]);
const fundByDay = new Map();
for (const [t, r] of funding) { const d = Math.floor(t / 86400000) * 86400000; fundByDay.set(d, (fundByDay.get(d) || 0) + r); }
console.log("Funding записей:", funding.length, "| perp дней:", perpClose.size);

// ===== 1) Carry: long spot + short perp =====
const days = spotDays.filter(d => perpClose.has(d) && d < lastDayStart);
const first = days[0], last = days[days.length - 1];
let eq = 1, peak = 1, maxDD = 0, sumFee = 0, nRet = 0, sumRet = 0, sumSq = 0, negDays = 0, totalFund = 0;
const eqSeries = [];
let prevMonth = -1;
for (let i = 1; i < days.length; i++) {
  const d = days[i], p = days[i - 1];
  const rs = dayClose.get(d) / dayClose.get(p) - 1;
  const rp = perpClose.get(d) / perpClose.get(p) - 1;
  const f = fundByDay.get(d) || 0;
  let fee = 0;
  const m = new Date(d).getUTCMonth();
  if (m !== prevMonth) { fee += 0.0015; prevMonth = m; sumFee += 0.0015; } // 0.10% spot + 0.05% perp раз в месяц
  const r = (rs - rp) + f - fee;
  eq *= (1 + r); nRet++; sumRet += r; sumSq += r * r; if (r < 0) negDays++; totalFund += f;
  peak = Math.max(peak, eq); maxDD = Math.min(maxDD, eq / peak - 1);
  eqSeries.push(eq);
}
const years = (last - first) / (365.25 * 86400000);
const ann = Math.pow(eq, 1 / years) - 1;
const vol = Math.sqrt(Math.max(0, (sumSq / nRet - (sumRet / nRet) ** 2))) * Math.sqrt(252);
const sharpe = ann / vol;
// spot buy&hold
const spotRet = dayClose.get(last) / dayClose.get(first) - 1;
const spotAnn = Math.pow(1 + spotRet, 1 / years) - 1;
console.log("\n=== Дельта-нейтральный carry ETH (long spot + short perp)");
console.log(`период ${new Date(first).toISOString().slice(0, 10)} → ${new Date(last).toISOString().slice(0, 10)}, лет ${years.toFixed(2)}`);
console.log(`итог eq ${eq.toFixed(4)} (${((eq - 1) * 100).toFixed(2)}%), ann ${(ann * 100).toFixed(2)}%, vol ${(vol * 100).toFixed(2)}%, Sharpe ${sharpe.toFixed(2)}, maxDD ${(maxDD * 100).toFixed(2)}%`);
console.log(`фандинг всего ${(totalFund * 100).toFixed(2)}%, комиссии ${(sumFee * 100).toFixed(2)}%, дней ${nRet}, отрицательных ${negDays}`);
console.log(`spot buy&hold: total ${(spotRet * 100).toFixed(2)}%, ann ${(spotAnn * 100).toFixed(2)}%`);
// funding stats
const posDays = [...fundByDay.values()].filter(x => x > 0).length, totF = [...fundByDay.values()].length;
const sumPos = [...fundByDay.values()].filter(x => x > 0).reduce((a, b) => a + b, 0);
console.log(`фандинг: % дней с положительным ${(posDays / totF * 100).toFixed(1)}%, сумма положительных ${(sumPos * 100).toFixed(2)}%, в год ${(sumPos / years * 100).toFixed(2)}%`);

// ===== 2) F&G extremes =====
const fngRaw = (await getJSON("https://api.alternative.me/fng/?limit=0&format=json")).data || [];
const fng = new Map(fngRaw.map(x => [Math.floor(+x.timestamp / 86400) * 86400000, +x.value]));
// F&G за прошлый полный день (лаг 1 день)
function fgPrev(dayStart) { return fng.get(dayStart - 86400000); }
const closes = days.map(d => dayClose.get(d));
const res = { carry: { start: new Date(first).toISOString(), end: new Date(last).toISOString(), years: +years.toFixed(2), eq: +eq.toFixed(4), annPct: +(ann * 100).toFixed(2), volPct: +(vol * 100).toFixed(2), sharpe: +sharpe.toFixed(2), maxDDPct: +(maxDD * 100).toFixed(2), totalFundingPct: +(totalFund * 100).toFixed(2), feesPct: +(sumFee * 100).toFixed(2), negDays, spotAnnPct: +(spotAnn * 100).toFixed(2), posDays, totF, sumPosPct: +(sumPos * 100).toFixed(2) }, fng: {} };
for (const H of [1, 3, 7, 14, 30]) {
  const fwd = [];
  for (let i = 0; i + H < closes.length; i++) fwd.push([days[i], closes[i + H] / closes[i] - 1]);
  const all = fwd.map(x => x[1]);
  const meanAll = all.reduce((a, b) => a + b, 0) / all.length;
  for (const thr of [10, 20, 30]) {
    const sel = fwd.filter(([d]) => { const v = fgPrev(d); return v !== undefined && v <= thr; }).map(x => x[1]);
    const key = `fear<=${thr}_H${H}`;
    res.fng[key] = sel.length ? { n: sel.length, meanPct: +(sel.reduce((a, b) => a + b, 0) / sel.length * 100).toFixed(2), hitPct: +(sel.filter(x => x > 0).length / sel.length * 100).toFixed(1), uncondMeanPct: +(meanAll * 100).toFixed(2), uncondHitPct: +(all.filter(x => x > 0).length / all.length * 100).toFixed(1) } : { n: 0 };
  }
  for (const thr of [70, 80, 90]) {
    const sel = fwd.filter(([d]) => { const v = fgPrev(d); return v !== undefined && v >= thr; }).map(x => x[1]);
    const key = `greed>=${thr}_H${H}`;
    res.fng[key] = sel.length ? { n: sel.length, meanPct: +(sel.reduce((a, b) => a + b, 0) / sel.length * 100).toFixed(2), hitPct: +(sel.filter(x => x > 0).length / sel.length * 100).toFixed(1), uncondMeanPct: +(meanAll * 100).toFixed(2), shortMeanPct: +(-sel.reduce((a, b) => a + b, 0) / sel.length * 100).toFixed(2), shortHitPct: +(sel.filter(x => x < 0).length / sel.length * 100).toFixed(1) } : { n: 0 };
  }
}
console.log("\n=== F&G экстремумы (лаг 1 день, fwd close-to-close)");
for (const H of [1, 3, 7, 14, 30]) {
  const u = res.fng[`fear<=10_H${H}`].uncondMeanPct;
  console.log(`H=${H}д неусловно mean ${u}% |`, [10, 20, 30].map(t => { const x = res.fng[`fear<=${t}_H${H}`]; return x.n ? `fear≤${t}: n=${x.n} mean ${x.meanPct}% hit ${x.hitPct}%` : `fear≤${t}: n=0`; }).join(" | "));
  console.log(`        `, [70, 80, 90].map(t => { const x = res.fng[`greed>=${t}_H${H}`]; return x.n ? `greed≥${t}: n=${x.n} mean ${x.meanPct}% short ${x.shortMeanPct}% hit ${x.hitPct}%` : `greed≥${t}: n=0`; }).join(" | "));
}
fs.writeFileSync("data/data-mine-results.json", JSON.stringify({ generatedAt: new Date().toISOString(), ...res }, null, 2));
console.log("\nJSON: data/data-mine-results.json");
