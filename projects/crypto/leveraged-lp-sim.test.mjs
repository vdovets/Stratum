import test from "node:test";
import assert from "node:assert/strict";
import { makeLp, simulate, makePath, CAPITAL } from "./leveraged-lp-sim.mjs";

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test("full-range LP value at entry and formula", () => {
  const lp = makeLp(2000, 250, null, null);
  close(lp.value(2000), 250);
  close(lp.value(8000), 500); // sqrt(4) = 2
  close(lp.value(500), 125); // sqrt(0.25) = 0.5
});

test("concentrated wide-range LP at entry and at boundaries", () => {
  const P0 = 2000, V0 = 250;
  const lp = makeLp(P0, V0, 0.5, 2.0);
  close(lp.value(P0), V0, 1e-9);
  // symmetric geometric range => 50/50 at entry
  close(lp.xValueFrac, 0.5, 1e-9);
  // below range: 100% crypto, value linear in P
  const below1 = lp.value(0.4 * P0), below2 = lp.value(0.4 * P0 * 1.1);
  close(below2 / below1, 1.1, 1e-9);
  // above range: 100% USD, value constant
  close(lp.value(3 * P0), lp.value(2.5 * P0), 1e-9);
});

test("round trip to the same price: fees minus borrow only, no IL", () => {
  const bars = makePath(2000, [{ to: 1.5, days: 30 }, { to: 1, days: 30 }]);
  for (const strategy of ["A", "B"]) {
    const r0 = simulate(bars, { strategy, feeApy: 0, borrowCryptoApy: 0, borrowUsdApy: 0 });
    assert.equal(r0.liquidated, false);
    // entry swap fee only: 0.05% * ltv * 0.5 of capital (band is centered => 50/50 entry composition)
    const entryCost = CAPITAL * 0.5 * 0.0005 * 0.5;
    assert.ok(Math.abs(r0.finalEquity - (CAPITAL - entryCost)) < 0.02, `${r0.finalEquity} vs ${CAPITAL - entryCost}`);
    assert.ok(r0.finalEquity <= CAPITAL && r0.finalEquity > CAPITAL - 10);
    close(r0.ilPct, 0, 1e-9);

    const r1 = simulate(bars, { strategy, feeApy: 0.20, borrowCryptoApy: 0.02, borrowUsdApy: 0.05, ltv: 0.3 });
    assert.equal(r1.liquidated, false);
    assert.ok(r1.finalEquity > CAPITAL, `strategy ${strategy} should earn carry: ${r1.finalEquity}`);
    assert.ok(r1.feesUsd > 0);
  }
});

test("liquidation thresholds match analytic levels", () => {
  const P0 = 2000;
  // A: USD collateral, crypto debt, ltv 0.7, LT stable 0.85 => liquidated at +21.43%
  // use zero borrow interest so thresholds are time-independent
  const upBars = makePath(P0, [{ to: 1.5, days: 30 }]);
  const a = simulate(upBars, { strategy: "A", ltv: 0.7, borrowCryptoApy: 0 });
  assert.equal(a.liquidated, true);
  close(a.liqPrice, (P0 * 0.85) / 0.7, 1e-4);

  // B: crypto collateral, USD debt, ltv 0.5, LT crypto 0.80 => liquidated at -37.5%
  const downBars = makePath(P0, [{ to: 0.5, days: 30 }]);
  const b = simulate(downBars, { strategy: "B", ltv: 0.5, borrowUsdApy: 0 });
  assert.equal(b.liquidated, true);
  close(b.liqPrice, (P0 * 0.5) / 0.8, 1e-4);

  // A at ltv 0.5 survives +50% path (threshold +70%)
  const aSurv = simulate(upBars, { strategy: "A", ltv: 0.5 });
  assert.equal(aSurv.liquidated, false);
});

test("fees stop when price leaves the wide range", () => {
  const P0 = 2000;
  // go from P to 4x (out of [0.5P,2P] at 2x) and stay 60 days; ltv 0.2 so no liquidation (threshold 4.25x)
  const bars = makePath(P0, [{ to: 4, days: 60 }]);
  const r = simulate(bars, { strategy: "A", ltv: 0.2, feeApy: 0.5, borrowCryptoApy: 0 });
  assert.equal(r.liquidated, false);
  const rf = simulate(makePath(P0, [{ to: 4, days: 60 }]), { strategy: "A", ltv: 0.2, feeApy: 0.5, borrowCryptoApy: 0, rangeLo: null, rangeHi: null });
  assert.ok(r.feesUsd < rf.feesUsd, `range fees ${r.feesUsd} should be < full ${rf.feesUsd}`);
  // geometric path: out of range at 2x = half of the log move, fees ~50% of full
  assert.ok(r.feesUsd > 0.35 * rf.feesUsd && r.feesUsd < 0.65 * rf.feesUsd, `${r.feesUsd} vs ${rf.feesUsd}`);
});

test("absolute $ band width and in-range days", () => {
  const P0 = 1500; // ETH-like price, band $500 = +-16.67%
  const inside = makePath(P0, [{ to: 1.10, days: 30 }, { to: 1, days: 30 }]);
  const rIn = simulate(inside, { strategy: "A", rangeUsd: 500 });
  assert.equal(rIn.rangeHalfPct, 16.67);
  assert.equal(rIn.liquidated, false);
  assert.equal(rIn.firstExitDays, null);
  assert.equal(rIn.inRangeDays, 60);
  assert.ok(rIn.feesUsd > 0);

  const outside = makePath(P0, [{ to: 1.20, days: 30 }, { to: 1, days: 30 }]);
  const rOut = simulate(outside, { strategy: "A", rangeUsd: 500 });
  assert.ok(rOut.firstExitDays != null && rOut.firstExitDays > 0 && rOut.firstExitDays < 30);
  assert.ok(rOut.inRangeDays < 60);
  assert.ok(rOut.feesUsd < rIn.feesUsd);
});
