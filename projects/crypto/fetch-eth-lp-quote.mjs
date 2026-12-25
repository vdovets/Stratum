#!/usr/bin/env node
// Live quote helper for an unlevered $10k LP in ETH/USDC on Base:
// current Binance ETH price + Base Uniswap V3 pools (active liquidity, 24h volume) =>
// estimated share of active liquidity, daily fees and API on $10k for a ±$500 band.
// Writes data/eth-lp-pool-snapshot.json
import fs from "node:fs";

const BASE_RPC = "https://mainnet.base.org";
const FACTORY = "0x33128a8fC17869897dcE68Ed026d694621f6FDfD";
const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const H = { "content-type": "application/json", "user-agent": "Mozilla/5.0 (eth-lp-quote)" };
const TICK_BASE = 1.0001;
const DEC0 = 18, DEC1 = 6;
const SCALE = 10 ** (DEC1 - DEC0);
const CAPITAL = 10000, HALF_USD = 500;

async function getJSON(url, opts = {}) {
  const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000), ...opts });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}
async function rpc(to, data) {
  const j = await getJSON(BASE_RPC, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  if (j.error) throw new Error("RPC: " + JSON.stringify(j.error));
  return j.result;
}
const pad = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const padNum = (n) => BigInt(n).toString(16).padStart(64, "0");
const signed = (w) => { let v = BigInt(w); if (v >= 1n << 255n) v -= 1n << 256n; return v; };
const tickToPrice = (t) => Math.pow(TICK_BASE, t) * 1e12;
const priceToTick = (P) => Math.round(Math.log(P / 1e12) / Math.log(TICK_BASE));

function positionValue(L, P, Pa, Pb) {
  const s = Math.sqrt(P * SCALE), sa = Math.sqrt(Pa * SCALE), sb = Math.sqrt(Pb * SCALE);
  let a0, a1;
  if (s <= sa) { a0 = L * (1 / sa - 1 / sb) / 10 ** DEC0; a1 = 0; }
  else if (s >= sb) { a0 = 0; a1 = L * (sb - sa) / 10 ** DEC1; }
  else { a0 = L * (1 / s - 1 / sb) / 10 ** DEC0; a1 = L * (s - sa) / 10 ** DEC1; }
  return { a0, a1, value: a0 * P + a1 };
}

async function poolState(feeTier) {
  const addr = "0x" + (await rpc(FACTORY, "0x1698ee82" + pad(WETH) + pad(USDC) + padNum(feeTier))).slice(-40);
  const token0 = "0x" + (await rpc(addr, "0x0dfe1681")).slice(-40);
  const token1 = "0x" + (await rpc(addr, "0xd21220a7")).slice(-40);
  if (token0.toLowerCase() !== WETH.toLowerCase()) throw new Error(`unexpected token0 ${token0} for pool ${addr}`);
  const slot0 = await rpc(addr, "0x3850c7bd");
  const w = slot0.slice(2).match(/.{64}/g);
  const sqrtX = Number(BigInt("0x" + w[0])) / 2 ** 96;
  const tick = Number(signed("0x" + w[1]));
  const humanP = sqrtX * sqrtX * 1e12; // USDC per WETH
  const L = BigInt(await rpc(addr, "0x1a686502"));
  const fee = Number(BigInt(await rpc(addr, "0xddca3f43")));
  const spacing = Number(BigInt(await rpc(addr, "0xd0c93a7c")));
  return { addr, token0, token1, humanP, tick, L, fee, spacing };
}

async function main() {
  const priceJ = await getJSON("https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT");
  const binanceEthUsd = Number(priceJ.price);
  const y = await getJSON("https://yields.llama.fi/pools");
  const arr = y.data || y;
  const dl = (chain, meta) => arr.find((p) => p.chain === chain && p.project === "uniswap-v3" && p.symbol === "WETH-USDC" && p.poolMeta === meta);

  const out = { fetchedAt: new Date().toISOString(), binanceEthUsd, capitalUsd: CAPITAL, bandHalfUsd: HALF_USD, basePools: [], referenceEthereum: [] };
  for (const feeTier of [500, 3000]) {
    const st = await poolState(feeTier);
    const meta = (feeTier / 10000) + "%";
    const d = dl("Base", meta);
    const vol = Number(d?.volumeUsd1d || 0);
    let tLow = Math.floor(priceToTick(st.humanP - HALF_USD) / st.spacing) * st.spacing;
    let tHigh = Math.ceil(priceToTick(st.humanP + HALF_USD) / st.spacing) * st.spacing;
    const Pa = tickToPrice(tLow), Pb = tickToPrice(tHigh);
    const Lpos = CAPITAL / positionValue(1, st.humanP, Pa, Pb).value;
    const Lpool = Number(st.L);
    const share = Lpos / (Lpool + Lpos);
    const dailyFee = vol * (st.fee / 1e6) * share;
    out.basePools.push({
      feeTier,
      pool: st.addr,
      priceUsd: +st.humanP.toFixed(2),
      tick: st.tick,
      tickSpacing: st.spacing,
      rangeLow: +Pa.toFixed(2),
      rangeHigh: +Pb.toFixed(2),
      rangeHalfPct: +(((Pb - Pa) / 2 / st.humanP) * 100).toFixed(2),
      Lpool: st.L.toString(),
      sharePct: +(share * 100).toFixed(5),
      volume24Usd: vol,
      tvlUsd: d ? Math.round(d.tvlUsd) : null,
      poolApyPct: d ? +(d.apy || 0).toFixed(2) : null,
      poolApyMean30dPct: d && d.apyMean30d != null ? +d.apyMean30d.toFixed(2) : null,
      estDailyFeeUsd: +dailyFee.toFixed(2),
      estApyPctOn10k: +(dailyFee / CAPITAL * 365 * 100).toFixed(1),
      note: "оценка по текущей активной L пула и 24ч объёму; не гарантия, L/объём меняются",
    });
  }
  // reference: Ethereum mainnet pool-level APYs (no position-level estimate)
  for (const meta of ["0.05%", "0.3%"]) {
    const d = arr.find((p) => p.chain === "Ethereum" && p.project === "uniswap-v3" && /USDC-WETH|WETH-USDC/.test(p.symbol) && p.poolMeta === meta);
    if (d) out.referenceEthereum.push({ symbol: d.symbol, feeTier: meta, tvlUsd: Math.round(d.tvlUsd), apyPct: +(d.apy || 0).toFixed(2), apyMean30dPct: d.apyMean30d != null ? +d.apyMean30d.toFixed(2) : null, volume24Usd: Math.round(d.volumeUsd1d || 0) });
  }
  fs.writeFileSync("data/eth-lp-pool-snapshot.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
