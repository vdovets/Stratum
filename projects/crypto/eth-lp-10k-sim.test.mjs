import test from "node:test";
import assert from "node:assert/strict";
import { simulateLp } from "./eth-lp-10k-sim.mjs";
import { makePath } from "./leveraged-lp-sim.mjs";

const CAP = 10000;
const flat = (P, days) => {
  const bars = [{ t: 0, h: P, l: P, c: P }];
  for (let d = 1; d <= days; d++) bars.push({ t: d * 86400000, h: P, l: P, c: P });
  return bars;
};

test("entry composition at $1522.72 / $1000 band: about 42% ETH, 58% USDC", () => {
  const r = simulateLp(flat(1522.72, 1), { feeApy: 0 });
  assert.ok(Math.abs(r.xValueFrac - 0.423) < 0.01, `xValueFrac ${r.xValueFrac}`);
  assert.ok(r.ethAmount > 2.7 && r.ethAmount < 2.85);
  assert.ok(r.usdAmount > 5700 && r.usdAmount < 5850);
  assert.ok(r.entryCostUsd > 1 && r.entryCostUsd < 4);
});

test("flat 90 days: fees compound, no IL, no exit", () => {
  const r = simulateLp(flat(1522.72, 90), { feeApy: 0.45 });
  assert.equal(r.ilPct, 0);
  assert.equal(r.firstExitDays, null);
  assert.equal(r.inRangeDays, 90);
  // expected: V0 * exp(0.45 * 90/365)
  const xVal = r.xValueFrac;
  const V0 = CAP / (1 + 0.0005 * xVal);
  const exp = V0 * Math.exp(0.45 * 90 / 365);
  assert.ok(Math.abs(r.finalEquity - exp) < 2, `${r.finalEquity} vs ${exp}`);
  assert.ok(r.netUsd > 1000 && r.netUsd < 1300);
});

test("fee = 0 and flat price: only entry swap cost, equity slightly below capital", () => {
  const r = simulateLp(flat(1522.72, 30), { feeApy: 0 });
  assert.ok(r.finalEquity < CAP && r.finalEquity > CAP - 5, `eq ${r.finalEquity}`);
  assert.equal(r.ilPct, 0);
});

test("price falls below band: exits, fees stop, IL vs hold tokens appears", () => {
  const bars = makePath(1522.72, [{ to: 0.5, days: 60 }]); // to $761, below $1022.72
  const r = simulateLp(bars, { feeApy: 0.45 });
  assert.ok(r.firstExitDays != null && r.firstExitDays > 0 && r.firstExitDays < 60);
  assert.ok(r.inRangeDays < 60);
  assert.ok(r.ilPct < 0, `IL should be negative, got ${r.ilPct}`);
  assert.ok(r.finalEquity < CAP);
  // LP is 100% ETH below the band, so it falls with ETH but < 50% loss at -50% price
  assert.ok(r.netPct > -50, `netPct ${r.netPct}`);
});

test("round trip to P0: IL back to zero, equity = V0 + fees", () => {
  const bars = makePath(1522.72, [{ to: 1.3, days: 30 }, { to: 1, days: 30 }]);
  const r = simulateLp(bars, { feeApy: 0.45 });
  assert.equal(r.ilPct, 0);
  assert.equal(r.priceChangePct, 0);
  assert.ok(r.netUsd > 600 && r.netUsd < 900, `netUsd ${r.netUsd}`);
});
