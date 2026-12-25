#!/usr/bin/env node
// Fetch current rates for the 1-year $100k tests:
// Aave v3 (Ethereum + Base) supply/borrow APY + eMode LTV, Lido stETH APR,
// DefiLlama LP pools for wrapper pairs (stables, ETH wrappers, BTC wrappers) and LBTC yield.
// Writes data/capital-rates-2026-12-24.json
import fs from "node:fs";

const H = { "content-type": "application/json", "user-agent": "Mozilla/5.0 (capital-rates)" };
async function getJSON(url, opts = {}) {
  const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000), ...opts });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

async function fetchAave() {
  const query = `{
    markets(request: { chainIds: [1, 8453] }) {
      name chain { name chainId }
      eModeCategories { id label maxLTV { value } liquidationThreshold { value } liquidationPenalty { value } reserves { underlyingToken { symbol } } }
      reserves {
        underlyingToken { symbol }
        supplyInfo { apy { value } maxLTV { value } liquidationThreshold { value } }
        borrowInfo { apy { value } utilizationRate { value } }
      }
    }
  }`;
  const j = await getJSON("https://api.v3.aave.com/graphql", { method: "POST", body: JSON.stringify({ query }) });
  if (j.errors) throw new Error("Aave: " + JSON.stringify(j.errors).slice(0, 300));
  const want = new Set(["USDC", "USDT", "WETH", "WBTC", "cbBTC", "wstETH", "LBTC", "tBTC", "sUSDe", "USDe"]);
  const out = {};
  for (const m of j.data.markets) {
    if (m.name !== "AaveV3Ethereum" && m.name !== "AaveV3Base") continue;
    const key = m.name === "AaveV3Ethereum" ? "ethereum" : "base";
    out[key] = { market: m.name, chain: m.chain.name, reserves: {}, eModes: [] };
    for (const r of m.reserves) {
      const s = r.underlyingToken.symbol;
      if (!want.has(s)) continue;
      out[key].reserves[s] = {
        supplyApyPct: +(Number(r.supplyInfo?.apy?.value) * 100).toFixed(3),
        borrowApyPct: +(Number(r.borrowInfo?.apy?.value) * 100).toFixed(3),
        maxLtvPct: r.supplyInfo?.maxLTV?.value == null ? null : +(Number(r.supplyInfo.maxLTV.value) * 100).toFixed(1),
        ltPct: r.supplyInfo?.liquidationThreshold?.value == null ? null : +(Number(r.supplyInfo.liquidationThreshold.value) * 100).toFixed(1),
      };
    }
    for (const c of m.eModeCategories || []) {
      const syms = (c.reserves || []).map((r) => r.underlyingToken.symbol);
      if (/stable|ETH correlated|LBTC/i.test(c.label || "")) {
        out[key].eModes.push({
          id: c.id, label: c.label,
          ltvPct: +(Number(c.maxLTV?.value) * 100).toFixed(1),
          ltPct: +(Number(c.liquidationThreshold?.value) * 100).toFixed(1),
          penaltyPct: +(Number(c.liquidationPenalty?.value) * 100).toFixed(1),
          reserves: syms,
        });
      }
    }
  }
  return out;
}

async function fetchLido() {
  const j = await getJSON("https://eth-api.lido.fi/v1/protocol/steth/apr/last");
  return { stethAprPct: j.data.apr, timeUnix: j.data.timeUnix };
}

async function fetchYields() {
  const y = await getJSON("https://yields.llama.fi/pools");
  const arr = y.data || y;
  const pick = (chain, project, re) => arr
    .filter((p) => p.chain === chain && p.project === project && re.test(p.symbol))
    .sort((a, b) => b.tvlUsd - a.tvlUsd)[0];
  const desc = (p) => p ? ({
    chain: p.chain, project: p.project, symbol: p.symbol, pool: p.pool,
    tvlUsd: Math.round(p.tvlUsd),
    apyPct: +(p.apy || 0).toFixed(2),
    apyBasePct: +(p.apyBase || 0).toFixed(2),
    apyRewardPct: +(p.apyReward || 0).toFixed(2),
    apyMean30dPct: p.apyMean30d == null ? null : +p.apyMean30d.toFixed(2),
  }) : null;
  const defs = {
    stable_curve: ["Ethereum", "curve-dex", /^USDC-USDT$/],
    stable_uni: ["Ethereum", "uniswap-v3", /^USDC-USDT$/],
    eth_curve: ["Ethereum", "curve-dex", /^ETH-STETH$/],
    eth_fluid: ["Ethereum", "fluid-dex", /^WSTETH-ETH$/],
    eth_uni: ["Ethereum", "uniswap-v3", /^WSTETH-WETH$/],
    btc_uni: ["Ethereum", "uniswap-v3", /^WBTC-CBBTC$/],
    btc_curve: ["Ethereum", "curve-dex", /^WBTC-CBBTC-HEMIBTC$/],
    btc_fluid: ["Ethereum", "fluid-dex", /^WBTC-CBBTC$/],
  };
  const pools = {};
  for (const [k, [chain, project, re]] of Object.entries(defs)) pools[k] = desc(pick(chain, project, re));
  const lbtc = desc(arr.filter((p) => p.project === "lombard-lbtc" && p.symbol === "LBTC").sort((a, b) => b.tvlUsd - a.tvlUsd)[0]);
  return { pools, lbtc };
}

async function main() {
  const [aave, lido, y] = await Promise.all([fetchAave(), fetchLido(), fetchYields()]);
  const out = { fetchedAt: new Date().toISOString(), aave, lido, pools: y.pools, lbtc: y.lbtc };
  fs.writeFileSync("data/capital-rates-2026-12-24.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
