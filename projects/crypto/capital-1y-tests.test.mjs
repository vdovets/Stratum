import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { CAPITAL, finalFromApy, loopNetApyPct, buildTests } from "./capital-1y-tests.mjs";

test("daily compounding of APY", () => {
  const f = finalFromApy(CAPITAL, 10);
  assert.ok(Math.abs(f - 110516.6) < 2, `got ${f}`); // (1 + 0.10/365)^365
  assert.ok(finalFromApy(CAPITAL, 0) === CAPITAL);
});

test("loop: borrow > supply always reduces yield vs unlooped supply", () => {
  const s = 3.616, b = 4.664;
  assert.equal(loopNetApyPct(s, b, 0) .toFixed(3), s.toFixed(3));
  const l50 = loopNetApyPct(s, b, 50);
  const l70 = loopNetApyPct(s, b, 70);
  assert.ok(l50 < s && l70 < l50, `${l50}, ${l70}`);
  assert.ok(loopNetApyPct(s, b, 80) < 0);
  assert.ok(loopNetApyPct(s, b, 90) < -5);
});

test("yield-bearing collateral loop is positive when staking yield > borrow cost", () => {
  // wstETH 2.315% vs WETH borrow 1.925%
  const l70 = loopNetApyPct(2.315, 1.925, 70);
  assert.ok(Math.abs(l70 - 3.225) < 1e-9, `got ${l70}`);
  assert.ok(loopNetApyPct(2.315, 1.925, 80) > l70);
  // LBTC 1.20% vs WBTC borrow 0.315%
  const lb70 = loopNetApyPct(1.20, 0.315, 70);
  assert.ok(Math.abs(lb70 - 3.265) < 1e-9, `got ${lb70}`);
});

test("buildTests produces a final sum consistent with APY for each row", () => {
  const rates = JSON.parse(fs.readFileSync("data/capital-rates-2026-12-24.json", "utf8"));
  const t = buildTests(rates);
  for (const group of [t.stables, t.eth, t.btc, t.lpWrappers, t.lpAsCollateral]) {
    for (const r of group) {
      assert.ok(Number.isFinite(r.finalUsd));
      if (r.apyPct >= 0) assert.ok(r.finalUsd >= CAPITAL, `${r.label}: ${r.finalUsd}`);
      else assert.ok(r.finalUsd < CAPITAL, `${r.label}: ${r.finalUsd}`);
    }
  }
  // sanity: USDC supply 3.616% must end above $103.6k
  const usdc = t.stables.find((r) => r.label.startsWith("USDC: supply"));
  assert.ok(usdc.finalUsd > 103600 && usdc.finalUsd < 103800, `usdc ${usdc.finalUsd}`);
  // sanity: stable loop LTV 90 is negative
  const l90 = t.stables.find((r) => r.label.includes("LTV 90%"));
  assert.ok(l90.finalUsd < CAPITAL);
});
