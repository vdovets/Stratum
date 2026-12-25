#!/usr/bin/env node
// Снимок цен TON-нативного актива на STON.fi, DeDust vs Binance (TONUSDT/GRAMUSDT).
// Внимание: в 2026 на TON идёт ребренд TON->GRAM; на STON.fi нативный ассет уже подписан GRAM,
// на DeDust встречается TON. Перед сделкой сверять адреса/десятичные.
import fs from "node:fs";
const getJSON = async (url, opts) => { const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error("HTTP " + r.status + " " + url); return r.json(); };
const out = { generatedAt: new Date().toISOString(), note: "цена = USDT за 1 нативный токен; STON.fi: token0 USDT(6), token1 native(9); DeDust: assets[0]=TON(9), assets[1]=USDT/jUSDT(6)", binance: {}, ston: null, dedust: [] };
for (const s of ["TONUSDT", "GRAMUSDT"]) { try { const j = await getJSON(`https://api.binance.com/api/v3/ticker/price?symbol=${s}`); out.binance[s] = +j.price; } catch (e) { out.binance[s] = null; } }
// STON.fi pool by market: native / USDT
try {
  const native = "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c";
  const usdt = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
  const j = await getJSON(`https://api.ston.fi/v1/pools/by_market/${native}/${usdt}`);
  const pools = (j.pool_list || []).filter(p => !p.deprecated).sort((a, b) => +b.lp_total_supply_usd - +a.lp_total_supply_usd);
  const p = pools[0];
  if (p) {
    const r0 = +p.reserve0, r1 = +p.reserve1; // token0 USDT, token1 native
    const price = (r0 / 1e6) / (r1 / 1e9);
    const feePct = (+p.lp_fee + +p.protocol_fee) / 100; // 7+3 -> 0.1%
    out.ston = { pool: p.address, priceUsd: +price.toFixed(6), feePct, apy7d: p.apy_7d, volume24hUsd: +(+p.volume_24h_usd).toFixed(0), tvlUsd: +(+p.lp_total_supply_usd).toFixed(0), spreadVsBinanceGramPct: out.binance.GRAMUSDT ? +((price / out.binance.GRAMUSDT - 1) * 100).toFixed(4) : null, spreadVsBinanceTonPct: out.binance.TONUSDT ? +((price / out.binance.TONUSDT - 1) * 100).toFixed(4) : null };
  }
} catch (e) { out.ston = { error: String(e) }; }
// DeDust pools TON/USDT
try {
  const arr = await getJSON("https://api.dedust.io/v2/pools");
  for (const p of arr) {
    const syms = (p.assets || []).map(x => (x.metadata?.symbol || "").toUpperCase());
    if (!(syms.includes("TON") && (syms.includes("USDT") || syms.includes("JUSDT")))) continue;
    const dec = (p.assets || []).map(x => x.metadata?.decimals ?? 9);
    const [r0, r1] = (p.reserves || []).map(Number);
    if (!r0 || !r1) continue;
    const a0 = r0 / 10 ** dec[0], a1 = r1 / 10 ** dec[1];
    const tonIsFirst = syms[0] === "TON";
    const price = tonIsFirst ? (a1 / a0) : (a0 / a1); // USDT per TON
    const feePct = Number(p.tradeFee);
    out.dedust.push({ pool: p.address, assets: syms, priceUsd: +price.toFixed(6), feePct, tvlUsd: +(tonIsFirst ? a0 * price + a1 : a1 * price + a0).toFixed(0), spreadVsBinanceTonPct: out.binance.TONUSDT ? +((price / out.binance.TONUSDT - 1) * 100).toFixed(4) : null, spreadVsBinanceGramPct: out.binance.GRAMUSDT ? +((price / out.binance.GRAMUSDT - 1) * 100).toFixed(4) : null });
  }
} catch (e) { out.dedust = [{ error: String(e) }]; }
out.summary = { stonVsBinanceGramPct: out.ston?.spreadVsBinanceGramPct ?? null, dedustVsBinanceTonPct: (out.dedust[0] || {}).spreadVsBinanceTonPct ?? null, note: "спреды без учёта газа/слиппеджа; у STON.fi fee этого пула 0.1%, у DeDust 0.1–0.25%" };
fs.writeFileSync("data/ton-monitor-snapshot.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
