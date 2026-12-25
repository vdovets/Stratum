#!/usr/bin/env node
// Live-коллектор потока: Binance WS (depth20/100ms + aggTrade + bookTicker) -> JSONL + 1s агрегаты.
// Запуск: DURATION_SEC=3600 node collect-l2.mjs   (0 = бесконечно)
import fs from "node:fs";
const DUR = Number(process.env.DURATION_SEC ?? 25);
const SYM = (process.env.SYMBOL ?? "ethusdt").toLowerCase();
const OUT = process.env.OUT ?? `data/l2-raw-${SYM}-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`;
const SUM = OUT.replace("l2-raw-", "l2-summary-").replace(/\.jsonl$/, ".json");
const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${SYM}@depth20@100ms/${SYM}@aggTrade/${SYM}@bookTicker`);
const out = fs.createWriteStream(OUT, { flags: "a" });
let nDepth = 0, nTrade = 0, nBook = 0, tradeBuyVol = 0, tradeSellVol = 0, tradeVol = 0, buyCnt = 0, sellCnt = 0, bigTrades = 0;
let lastBid = null, lastAsk = null, obiSum = 0, obiN = 0, firstT = null, lastT = null;
const t0 = Date.now();
let bucket = null, agg = [];
function flushBucket() { if (bucket) { agg.push(bucket); bucket = null; } }
function newBucket(ts) { return { ts, trades: 0, buyVol: 0, sellVol: 0, big: 0, bid: null, ask: null, obi: null }; }
ws.onopen = () => console.error(`[l2] connected ${SYM}, duration ${DUR}s -> ${OUT}`);
ws.onmessage = (ev) => {
  let m; try { m = JSON.parse(ev.data); } catch { return; }
  const now = Date.now(); if (firstT == null) firstT = now; lastT = now;
  const stream = m.stream || "", d = m.data || m;
  out.write(JSON.stringify({ t: now, s: stream, d }) + "\n");
  const sec = Math.floor(now / 1000) * 1000; if (!bucket) bucket = newBucket(sec);
  if (bucket.ts !== sec) { flushBucket(); bucket = newBucket(sec); }
  if (stream.includes("depth20")) {
    nDepth++;
    const bids = d.bids || [], asks = d.asks || [];
    if (bids.length && asks.length) {
      lastBid = +bids[0][0]; lastAsk = +asks[0][0];
      let bv = 0, av = 0; for (let i = 0; i < Math.min(5, bids.length); i++) bv += +bids[i][1]; for (let i = 0; i < Math.min(5, asks.length); i++) av += +asks[i][1];
      const obi = (bv - av) / (bv + av); obiSum += obi; obiN++; bucket.obi = obi; bucket.bid = lastBid; bucket.ask = lastAsk;
    }
  } else if (stream.includes("aggTrade")) {
    nTrade++;
    const p = +d.p, q = +d.q, amt = p * q; const isTakerBuy = d.m === false;
    tradeVol += amt; if (isTakerBuy) { tradeBuyVol += amt; buyCnt++; } else { tradeSellVol += amt; sellCnt++; }
    if (amt >= 100000) { bigTrades++; bucket.big++; }
    bucket.trades++; if (isTakerBuy) bucket.buyVol += amt; else bucket.sellVol += amt;
  } else if (stream.includes("bookTicker")) { nBook++; lastBid = +d.b; lastAsk = +d.a; }
};
ws.onerror = (e) => console.error("[l2] ws error", e.message || e);
await new Promise(r => { if (DUR > 0) setTimeout(() => { try { ws.close(); } catch {} r(); }, DUR * 1000); else ws.addEventListener("close", () => r()); });
flushBucket();
out.end();
const spreadBp = (lastBid && lastAsk) ? (lastAsk - lastBid) / ((lastAsk + lastBid) / 2) * 10000 : null;
const summary = { symbol: SYM, startedAt: new Date(t0).toISOString(), durationSec: +((lastT - t0) / 1000).toFixed(1), rawFile: OUT, depthMsgs: nDepth, aggTrades: nTrade, bookTickerMsgs: nBook, tradeVolUsd: +tradeVol.toFixed(2), takerBuyVolUsd: +tradeBuyVol.toFixed(2), takerSellVolUsd: +tradeSellVol.toFixed(2), cvdUsd: +(tradeBuyVol - tradeSellVol).toFixed(2), takerBuySharePct: tradeVol > 0 ? +(tradeBuyVol / tradeVol * 100).toFixed(2) : null, bigTradesUsd100k: bigTrades, lastBid, lastAsk, spreadBp: spreadBp == null ? null : +spreadBp.toFixed(3), avgOBI5: obiN ? +(obiSum / obiN).toFixed(4) : null, nSeconds: agg.length };
fs.writeFileSync(SUM, JSON.stringify(summary, null, 2));
fs.writeFileSync(OUT.replace("l2-raw-", "l2-1s-"), agg.map(x => JSON.stringify(x)).join("\n") + "\n");
console.log(JSON.stringify(summary, null, 2));
