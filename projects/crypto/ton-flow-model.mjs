#!/usr/bin/env node
// Модель теории: малый пул TON (100–150k$) + крупный вход -> бот на CEX в ту же сторону.
// 1) скан пулов STON.fi 100–150k: какие токены, есть ли они в стакане Binance;
// 2) price impact / издержки / EV следования за DEX-входом vs арбитраж премии.
import fs from "node:fs";
const pools = JSON.parse(fs.readFileSync("/tmp/ston-pools.json", "utf8")); const pl = pools.pool_list || pools.pools || pools;
const assets = JSON.parse(fs.readFileSync("/tmp/ston-assets.json", "utf8")); const al = assets.asset_list || assets;
const aMap = new Map(al.map(a => [a.contract_address, a]));
const bin = JSON.parse(fs.readFileSync("/tmp/binance-info.json", "utf8")).symbols;
const binSet = new Set(bin.filter(s => s.status === "TRADING" && /USDT$/.test(s.quoteAsset)).map(s => s.baseAsset));
const tvl = p => Number(p.lp_total_supply_usd || 0);
const active = pl.filter(p => !p.deprecated);
const small = active.filter(p => tvl(p) >= 100000 && tvl(p) <= 150000);
const sym = p => [aMap.get(p.token0_address)?.symbol || "?", aMap.get(p.token1_address)?.symbol || "?"];
const listed = p => { const [a, b] = sym(p); return { a, b, aBin: binSet.has(a), bBin: binSet.has(b), both: binSet.has(a) && binSet.has(b) }; };
const both = small.filter(p => listed(p).both).length;
const one = small.filter(p => { const l = listed(p); return l.aBin || l.bBin; }).length;
const withVol = small.filter(p => Number(p.volume_24h_usd || 0) > 0).length;
const out = { generatedAt: new Date().toISOString(), snapshot: { stonActivePools: active.length, small100_150k: small.length, withVol24h: withVol, atLeastOneOnBinance: one, bothOnBinance: both, binanceBaseAssets: binSet.size, source: "/tmp/ston-pools.json, /tmp/ston-assets.json, /tmp/binance-info.json (2026-12-23)" }, top: [], impact: [], evNote: null };
small.sort((x, y) => Number(y.volume_24h_usd || 0) - Number(x.volume_24h_usd || 0));
for (const p of small.slice(0, 15)) {
  const l = listed(p);
  out.top.push({ pool: p.address, tvlUsd: Math.round(tvl(p)), vol24hUsd: Math.round(Number(p.volume_24h_usd || 0)), feePct: (+p.lp_fee + +p.protocol_fee) / 100, apy7dPct: p.apy_7d == null ? null : +(Number(p.apy_7d) * 100).toFixed(2), tokens: [l.a, l.b], onBinance: [l.aBin, l.bBin] });
}
// price impact: пул T$, сбалансированный X=T/2; покупка на S$: цена DEX растёт на (1+s)^2-1, s=S/X
for (const T of [100000, 125000, 150000]) for (const S of [1000, 2000, 5000, 10000, 20000]) {
  const X = T / 2, s = S / X;
  const impactPct = ((1 + s) ** 2 - 1) * 100;
  const arbGross = S * (s / (1 + s)); // максимум, что можно снять с премии (до комиссий), если продать купленный у CEX токен в пул
  const feeDex1 = S * 0.001, feeDex3 = S * 0.003, feeCex = (S * s / (1 + s)) * 0.0005;
  out.impact.push({ poolTvlUsd: T, swapUsd: S, dexPriceImpactPct: +impactPct.toFixed(2), arbGrossUsd: +arbGross.toFixed(2), arbNetAtFee01PctUsd: +(arbGross - feeDex1 - feeCex).toFixed(2), arbNetAtFee03PctUsd: +(arbGross - feeDex3 - feeCex).toFixed(2) });
}
out.evNote = "Следование на CEX в ту же сторону: CEX-цена от входа в малый пул не меняется (пул — прайс-тейкер, арбитраж гасит премию за секунды); EV = E[движение CEX] − 2 комиссии CEX (0.1–0.2%) − спред; без информационного потока E≈0 -> минус издержки. Действие с положительным матожиданием — арбитраж премии (продать в пул, купить на CEX), но он ограничен листингом токена на CEX и тем, что пул 100–150k — это микрокап, которого на Binance почти никогда нет (см. bothOnBinance).";
fs.writeFileSync("data/ton-flow-model-results.json", JSON.stringify(out, null, 2));
console.log("STON active pools", active.length, "| 100-150k:", small.length, "| with vol:", withVol, "| at least one token on Binance:", one, "| both on Binance:", both);
console.log("--- top small pools by vol ---");
for (const x of out.top) console.log(JSON.stringify(x));
console.log("--- impact table ---");
for (const x of out.impact) console.log(JSON.stringify(x));
console.log("JSON: data/ton-flow-model-results.json");
