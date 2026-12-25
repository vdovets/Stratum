#!/usr/bin/env node
// One-year tests for $100k each:
//  1) stables: supply USDC/USDT in Aave v3 + reinvest; looping at LTV 50/70/80/90%
//  2) ETH: WETH supply/loop; wstETH staking/loop (staking yield 2.315% vs ETH borrow 1.925%)
//  3) BTC: WBTC supply/loop; LBTC staking/loop (1.20% vs WBTC borrow 0.315%); cbBTC Base
//  4) two-wrapper LP without borrowing: stable, ETH wrappers, BTC wrappers;
//     plus LP receipt staked (Curve gauge/Convex = reward APY) and conditional LP-as-collateral loop.
// Rates snapshot: data/capital-rates-2026-12-24.json (Aave GraphQL, Lido API, DefiLlama).
import fs from "node:fs";

export const CAPITAL = 100000;

// Daily compounding of an annual APY.
export function finalFromApy(capital, apyPct, years = 1) {
  return capital * Math.pow(1 + apyPct / 100 / 365, 365 * years);
}

// Same-asset loop (or yield-bearing collateral loop) with maintained LTV (debt/supply):
// total supply S = E/(1-L), debt B = L*S, net APY on equity E = (supply - borrow*L)/(1-L).
export function loopNetApyPct(supplyPct, borrowPct, ltvPct) {
  const L = ltvPct / 100;
  if (!(L >= 0 && L < 1)) throw new Error(`bad LTV ${ltvPct}`);
  return (supplyPct - borrowPct * L) / (1 - L);
}

function row(label, apyPct, meta = {}) {
  const final = finalFromApy(CAPITAL, apyPct);
  return {
    label,
    startUsd: CAPITAL,
    apyPct: +apyPct.toFixed(2),
    finalUsd: Math.round(final),
    netUsd: Math.round(final - CAPITAL),
    netPct: +((final / CAPITAL - 1) * 100).toFixed(2),
    ...meta,
  };
}

export function buildTests(rates) {
  const eth = rates.aave.ethereum.reserves;
  const base = rates.aave.base.reserves;
  const lido = rates.lido.stethAprPct;
  const lbtc = rates.lbtc.apyPct;
  const P = rates.pools;
  const lp = (k) => P[k];

  const tests = {};

  // 1) Stables: supply and loop
  tests.stables = [
    row("USDC: supply, reinvest (no loop)", eth.USDC.supplyApyPct, { kind: "supply", asset: "USDC" }),
    row("USDC: loop LTV 50%", loopNetApyPct(eth.USDC.supplyApyPct, eth.USDC.borrowApyPct, 50), { kind: "loop", asset: "USDC", ltvPct: 50 }),
    row("USDC: loop LTV 70%", loopNetApyPct(eth.USDC.supplyApyPct, eth.USDC.borrowApyPct, 70), { kind: "loop", asset: "USDC", ltvPct: 70 }),
    row("USDC: loop LTV 80%", loopNetApyPct(eth.USDC.supplyApyPct, eth.USDC.borrowApyPct, 80), { kind: "loop", asset: "USDC", ltvPct: 80 }),
    row("USDC: loop LTV 90% (eMode)", loopNetApyPct(eth.USDC.supplyApyPct, eth.USDC.borrowApyPct, 90), { kind: "loop", asset: "USDC", ltvPct: 90 }),
    row("USDT: supply, reinvest (no loop)", eth.USDT.supplyApyPct, { kind: "supply", asset: "USDT" }),
    row("USDT: loop LTV 50%", loopNetApyPct(eth.USDT.supplyApyPct, eth.USDT.borrowApyPct, 50), { kind: "loop", asset: "USDT", ltvPct: 50 }),
    row("USDT: loop LTV 70%", loopNetApyPct(eth.USDT.supplyApyPct, eth.USDT.borrowApyPct, 70), { kind: "loop", asset: "USDT", ltvPct: 70 }),
    row("USDT: loop LTV 80%", loopNetApyPct(eth.USDT.supplyApyPct, eth.USDT.borrowApyPct, 80), { kind: "loop", asset: "USDT", ltvPct: 80 }),
    row("USDC/USDT 50/50 supply (no loop)", (eth.USDC.supplyApyPct + eth.USDT.supplyApyPct) / 2, { kind: "supply", asset: "USDC+USDT" }),
  ];

  // 2) ETH: WETH supply/loop + wstETH staking loop
  tests.eth = [
    row("WETH: supply, reinvest (no loop)", eth.WETH.supplyApyPct, { kind: "supply", asset: "WETH" }),
    row("WETH: loop LTV 50%", loopNetApyPct(eth.WETH.supplyApyPct, eth.WETH.borrowApyPct, 50), { kind: "loop", asset: "WETH", ltvPct: 50 }),
    row("WETH: loop LTV 70%", loopNetApyPct(eth.WETH.supplyApyPct, eth.WETH.borrowApyPct, 70), { kind: "loop", asset: "WETH", ltvPct: 70 }),
    row("WETH: loop LTV 80%", loopNetApyPct(eth.WETH.supplyApyPct, eth.WETH.borrowApyPct, 80), { kind: "loop", asset: "WETH", ltvPct: 80 }),
    row("wstETH: hold/stake (no loop)", lido, { kind: "stake", asset: "wstETH", yieldPct: lido }),
    row("wstETH: staking loop LTV 50%", loopNetApyPct(lido, eth.WETH.borrowApyPct, 50), { kind: "stake-loop", asset: "wstETH", ltvPct: 50 }),
    row("wstETH: staking loop LTV 70%", loopNetApyPct(lido, eth.WETH.borrowApyPct, 70), { kind: "stake-loop", asset: "wstETH", ltvPct: 70 }),
    row("wstETH: staking loop LTV 80%", loopNetApyPct(lido, eth.WETH.borrowApyPct, 80), { kind: "stake-loop", asset: "wstETH", ltvPct: 80 }),
  ];

  // 3) BTC: WBTC supply/loop + LBTC staking loop + cbBTC Base
  tests.btc = [
    row("WBTC: supply, reinvest (no loop)", eth.WBTC.supplyApyPct, { kind: "supply", asset: "WBTC" }),
    row("WBTC: loop LTV 50%", loopNetApyPct(eth.WBTC.supplyApyPct, eth.WBTC.borrowApyPct, 50), { kind: "loop", asset: "WBTC", ltvPct: 50 }),
    row("WBTC: loop LTV 70%", loopNetApyPct(eth.WBTC.supplyApyPct, eth.WBTC.borrowApyPct, 70), { kind: "loop", asset: "WBTC", ltvPct: 70 }),
    row("LBTC: hold/stake (no loop)", lbtc, { kind: "stake", asset: "LBTC", yieldPct: lbtc }),
    row("LBTC: staking loop LTV 50% (borrow WBTC)", loopNetApyPct(lbtc, eth.WBTC.borrowApyPct, 50), { kind: "stake-loop", asset: "LBTC", ltvPct: 50 }),
    row("LBTC: staking loop LTV 70% (borrow WBTC)", loopNetApyPct(lbtc, eth.WBTC.borrowApyPct, 70), { kind: "stake-loop", asset: "LBTC", ltvPct: 70 }),
    row("LBTC: staking loop LTV 80% (borrow WBTC)", loopNetApyPct(lbtc, eth.WBTC.borrowApyPct, 80), { kind: "stake-loop", asset: "LBTC", ltvPct: 80 }),
    row("cbBTC Base: supply (no loop)", base.cbBTC.supplyApyPct, { kind: "supply", asset: "cbBTC", chain: "Base" }),
    row("cbBTC Base: loop LTV 70%", loopNetApyPct(base.cbBTC.supplyApyPct, base.cbBTC.borrowApyPct, 70), { kind: "loop", asset: "cbBTC", chain: "Base", ltvPct: 70 }),
  ];

  // 4) Two wrappers in a pool, no borrowing (total = pool APY + staking pass-through for ETH wrappers)
  const stEthPass = lido * 0.5; // 50% stETH weight in ETH/STETH or wstETH/WETH pool
  tests.lpWrappers = [
    // stables: USDT/USDC
    row("USDC/USDT Curve: LP staked in gauge", lp("stable_curve").apyPct, { kind: "lp", pair: "USDC/USDT", pool: "Curve", note: `base ${lp("stable_curve").apyBasePct}% + reward ${lp("stable_curve").apyRewardPct}%` }),
    row("USDC/USDT Curve: LP receipt not staked (base only)", lp("stable_curve").apyBasePct, { kind: "lp", pair: "USDC/USDT", pool: "Curve unstaked" }),
    row("USDC/USDT Uniswap v3: LP", lp("stable_uni").apyPct, { kind: "lp", pair: "USDC/USDT", pool: "Uniswap v3" }),
    // ETH wrappers
    row("ETH/stETH Curve: LP + stETH staking pass-through", lp("eth_curve").apyPct + stEthPass, { kind: "lp", pair: "ETH/stETH", pool: "Curve", note: `pool ${lp("eth_curve").apyPct}% + 0.5*Lido ${stEthPass.toFixed(2)}%` }),
    row("ETH/stETH Curve: pool APY only (no staking pass-through)", lp("eth_curve").apyPct, { kind: "lp", pair: "ETH/stETH", pool: "Curve" }),
    row("wstETH/ETH Fluid: LP + wstETH staking pass-through", lp("eth_fluid").apyPct + stEthPass, { kind: "lp", pair: "wstETH/ETH", pool: "Fluid", note: `pool ${lp("eth_fluid").apyPct}% + 0.5*Lido ${stEthPass.toFixed(2)}%` }),
    row("wstETH/WETH Uniswap v3: LP + wstETH staking pass-through", lp("eth_uni").apyPct + stEthPass, { kind: "lp", pair: "wstETH/WETH", pool: "Uniswap v3" }),
    // BTC wrappers
    row("WBTC/cbBTC Uniswap v3: LP", lp("btc_uni").apyPct, { kind: "lp", pair: "WBTC/cbBTC", pool: "Uniswap v3" }),
    row("WBTC/cbBTC/hemiBTC Curve: LP staked in gauge", lp("btc_curve").apyPct, { kind: "lp", pair: "WBTC/cbBTC/hemiBTC", pool: "Curve", note: `base ${lp("btc_curve").apyBasePct}% + reward ${lp("btc_curve").apyRewardPct}% (3 wrappers)` }),
    row("WBTC/cbBTC Fluid: LP", lp("btc_fluid").apyPct, { kind: "lp", pair: "WBTC/cbBTC", pool: "Fluid" }),
  ];

  // 5) Conditional: LP token as collateral in an isolated market (if a market with LTV exists).
  //    same formula: net = (lpApy - borrowApy * LTV)/(1 - LTV)
  tests.lpAsCollateral = [
    { label: "USDC/USDT Curve LP as collateral @LTV 50%, borrow USDC", ...row("USDC/USDT LP collateral loop LTV 50%", loopNetApyPct(lp("stable_curve").apyPct, eth.USDC.borrowApyPct, 50), { kind: "lp-collateral", pair: "USDC/USDT", ltvPct: 50 }) },
    { label: "USDC/USDT Curve LP as collateral @LTV 70%, borrow USDC", ...row("USDC/USDT LP collateral loop LTV 70%", loopNetApyPct(lp("stable_curve").apyPct, eth.USDC.borrowApyPct, 70), { kind: "lp-collateral", pair: "USDC/USDT", ltvPct: 70 }) },
    { label: "ETH/stETH Curve LP as collateral @LTV 50%, borrow WETH", ...row("ETH/stETH LP collateral loop LTV 50%", loopNetApyPct(lp("eth_curve").apyPct + stEthPass, eth.WETH.borrowApyPct, 50), { kind: "lp-collateral", pair: "ETH/stETH", ltvPct: 50 }) },
    { label: "ETH/stETH Curve LP as collateral @LTV 70%, borrow WETH", ...row("ETH/stETH LP collateral loop LTV 70%", loopNetApyPct(lp("eth_curve").apyPct + stEthPass, eth.WETH.borrowApyPct, 70), { kind: "lp-collateral", pair: "ETH/stETH", ltvPct: 70 }) },
    { label: "WBTC/cbBTC Uniswap v3 LP as collateral @LTV 50%, borrow WBTC", ...row("WBTC/cbBTC LP collateral loop LTV 50%", loopNetApyPct(lp("btc_uni").apyPct, eth.WBTC.borrowApyPct, 50), { kind: "lp-collateral", pair: "WBTC/cbBTC", ltvPct: 50 }) },
    { label: "WBTC/cbBTC Uniswap v3 LP as collateral @LTV 70%, borrow WBTC", ...row("WBTC/cbBTC LP collateral loop LTV 70%", loopNetApyPct(lp("btc_uni").apyPct, eth.WBTC.borrowApyPct, 70), { kind: "lp-collateral", pair: "WBTC/cbBTC", ltvPct: 70 }) },
  ];

  return tests;
}

function printSection(title, rows) {
  console.log(`\n=== ${title} ===`);
  for (const r of rows) console.log(`${r.label.padEnd(62)} ${String(r.finalUsd).padStart(7)} $ | ${r.apyPct.toFixed(2).padStart(7)}% | net ${String(r.netUsd).padStart(7)} $`);
}

function main() {
  const ratesPath = "data/capital-rates-2026-12-24.json";
  const rates = JSON.parse(fs.readFileSync(ratesPath, "utf8"));
  const tests = buildTests(rates);
  const out = { generatedAt: new Date().toISOString(), ratesFetchedAt: rates.fetchedAt, capitalUsd: CAPITAL, rates, tests };
  fs.writeFileSync("data/capital-1y-tests.json", JSON.stringify(out, null, 2));

  console.log(`=== ГОДОВОЙ ТЕСТ НА $${CAPITAL.toLocaleString()} В КАЖДОМ ВАРИАНТЕ (ставки на ${rates.fetchedAt}) ===`);
  printSection("1. USDT/USDC: займ, реинвест, лупинг (Aave v3 Ethereum)", tests.stables);
  console.log(`   ставки: USDC supply ${rates.aave.ethereum.reserves.USDC.supplyApyPct}% / borrow ${rates.aave.ethereum.reserves.USDC.borrowApyPct}%; USDT supply ${rates.aave.ethereum.reserves.USDT.supplyApyPct}% / borrow ${rates.aave.ethereum.reserves.USDT.borrowApyPct}%`);
  printSection("2. ETH: WETH-лупинг и wstETH-стейкинг-лупинг", tests.eth);
  console.log(`   ставки: WETH supply ${rates.aave.ethereum.reserves.WETH.supplyApyPct}% / borrow ${rates.aave.ethereum.reserves.WETH.borrowApyPct}%; Lido stETH APR ${rates.lido.stethAprPct}%`);
  printSection("3. BTC: WBTC/cbBTC-лупинг и LBTC-стейкинг-лупинг", tests.btc);
  console.log(`   ставки: WBTC borrow ${rates.aave.ethereum.reserves.WBTC.borrowApyPct}%; cbBTC Base supply ${rates.aave.base.reserves.cbBTC.supplyApyPct}% / borrow ${rates.aave.base.reserves.cbBTC.borrowApyPct}%; LBTC APY ${rates.lbtc.apyPct}%`);
  printSection("4. Две обёртки в пуле без займа ($100k, 1 год)", tests.lpWrappers);
  console.log("   ETH-пары: к пулу добавлена доля стейкинга stETH/wstETH 0.5*Lido — 50% веса в пуле; пул-часть из DefiLlama.");
  printSection("5. УСЛОВНО: LP-вексель как залог в изолированном рынке (если для пары есть рынок и оракул)", tests.lpAsCollateral);
  console.log(`\nJSON: data/capital-1y-tests.json`);
  if (rates.lido) console.log(`Lido stETH APR: ${rates.lido.stethAprPct}% (${new Date(rates.lido.timeUnix * 1000).toISOString()})`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
