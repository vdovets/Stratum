#!/usr/bin/env node
// Live-тест теории «сильный вход в малый пул TON -> бот на CEX в ту же сторону».
// Поллит пул STON.fi (NOT/GRAM, ~133k TVL, оба токена на Binance) и CEX-цены NOTUSDT/GRAMUSDT.
// Детектит скачок цены пула между поллами и логирует реакцию CEX: 1с/3с/10с/30с.
// Запуск: DURATION_SEC=3600 node ton-flow-monitor.mjs
import fs from "node:fs";
const DUR = Number(process.env.DURATION_SEC ?? 45);
const POOL = process.env.POOL ?? "EQCaY8Ifl2S6lRBMBJeY35LIuMXPc8JfItWG4tl7lBGrSoR2"; // NOT/GRAM
const SYMS = (process.env.SYMS ?? "NOTUSDT,GRAMUSDT").split(",");
const THR = Number(process.env.THRESHOLD_PCT ?? 1.0);
const FILE = `data/ton-flow-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`;
const out = fs.createWriteStream(FILE, { flags: "a" });
const getJSON = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
const dec = new Map([["NOT", 9], ["GRAM", 9]]); // decimals из /v1/assets
// token0 = NOT, token1 = GRAM в этом пуле (проверено снимком): price = GRAM per NOT = (reserve1/1e9)/(reserve0/1e9)
async function poolPrice() {
  const j = await getJSON(`https://api.ston.fi/v1/pools/${POOL}`); const p = j.pool || j;
  const r0 = +p.reserve0, r1 = +p.reserve1; const d0 = dec.get("NOT") ?? 9, d1 = dec.get("GRAM") ?? 9;
  return { price: (r1 / 10 ** d1) / (r0 / 10 ** d0), r0, r1, t: Date.now() };
}
async function cex() {
  const r = {};
  for (const s of SYMS) { const j = await getJSON(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${s}`); r[s] = { bid: +j.bidPrice, ask: +j.askPrice, mid: (+j.bidPrice + +j.askPrice) / 2 }; }
  return { vals: r, cross: r.NOTUSDT && r.GRAMUSDT ? r.NOTUSDT.mid / r.GRAMUSDT.mid : null, t: Date.now() };
}
let prev = null, prevCex = null, events = 0, polls = 0;
let pending = []; // {eventT, due, idx, samples}
const t0 = Date.now();
const log = (o) => out.write(JSON.stringify({ t: Date.now(), ...o }) + "\n");
async function tick() {
  try {
    const [p, c] = await Promise.all([poolPrice(), cex()]);
    polls++;
    log({ type: "tick", dex: p.price, cexCross: c.cross, cex: c.vals });
    if (prev) {
      const chg = (p.price / prev.price - 1) * 100;
      if (Math.abs(chg) >= THR) {
        events++;
        const ev = { type: "event", dexPctMove: +chg.toFixed(2), dexPrice: p.price, prevDex: prev.price, cexCrossAtEvent: c.cross, cexAtEvent: c.vals, dir: chg > 0 ? "up" : "dn" };
        log(ev);
        pending.push({ ev, eventT: Date.now(), t0: Date.now(), marks: [1000, 3000, 10000, 30000] });
        console.log("[event]", JSON.stringify(ev));
      }
    }
    prev = p; prevCex = c;
    // доснять реакцию CEX
    for (const q of pending) {
      while (q.marks.length && Date.now() - q.eventT >= q.marks[0]) {
        const due = q.marks.shift();
        log({ type: "reaction", dueMs: due, eventT: q.eventT, cexCross: c.cross, cex: c.vals });
      }
    }
    pending = pending.filter(q => q.marks.length);
  } catch (e) { log({ type: "error", err: String(e) }); }
}
while (Date.now() - t0 < DUR * 1000) { await tick(); await new Promise(r => setTimeout(r, 1000)); }
out.end();
const summary = { file: FILE, durationSec: DUR, polls, events, thresholdPct: THR, pool: POOL, syms: SYMS };
fs.writeFileSync(`data/ton-flow-summary-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, JSON.stringify(summary, null, 2));
console.log("summary", JSON.stringify(summary));
