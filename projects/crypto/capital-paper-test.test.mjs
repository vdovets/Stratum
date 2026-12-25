import test from 'node:test';
import assert from 'node:assert/strict';
import { blockAprsFromPools, modelTargets } from './capital-paper-test.mjs';

const pool = (o) => ({ outlier: false, apy: 0, apyMean30d: 0, tvlUsd: 100e6, poolMeta: '', ...o });

test('blockAprsFromPools: TVL-фильтр выкидывает мелкие пулы', () => {
  const pools = [
    pool({ project: 'ember', chain: 'Ethereum', symbol: 'USDC', poolMeta: 'Bitwise Premium+ RWA', tvlUsd: 50e6, apyMean30d: 10 }),
    pool({ project: 'fluid-lending', chain: 'Ethereum', symbol: 'USDC', tvlUsd: 100e6, apyMean30d: 5 }),
    pool({ project: 'morpho-blue', chain: 'Ethereum', symbol: 'STEAKUSDC', tvlUsd: 100e6, apyMean30d: 3 }),
    pool({ project: 'aave-v3', chain: 'Ethereum', symbol: 'USDC', tvlUsd: 300e6, apyMean30d: 3.2 }),
    pool({ project: 'gains-network', chain: 'Arbitrum', symbol: 'USDC', tvlUsd: 2.4e6, apyMean30d: 12 }),
    pool({ project: 'hyperliquid-hlp', tvlUsd: 130e6, apyMean30d: 8 }),
  ];
  const aprs = blockAprsFromPools(pools);
  // core: 0.375*10 + 0.25*5 + 0.125*3 + 0.25*3.2 = 6.175%
  assert.ok(Math.abs(aprs.core * 100 - 6.175) < 0.01, `core=${aprs.core * 100}`);
  // спутники: только HLP (Gains отсечён TVL-фильтром) → 8%
  assert.ok(Math.abs(aprs.satellites * 100 - 8) < 0.01, `sat=${aprs.satellites * 100}`);
});

test('modelTargets: сумма долей = 1, резерв 5%, окна в пределах лимита 25%×0.95', () => {
  const aprs = { core: 6.2, permanent: 12.5, windows: 7.2, satellites: 8, carry: 2.9, portals: 12 };
  const t = modelTargets(aprs);
  const sum = Object.values(t).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.ok(Math.abs(t.reserve - 0.05) < 1e-9);
  assert.ok(t.windows <= 0.25 * 0.95 + 1e-9, `windows=${t.windows}`);
  for (const v of Object.values(t)) assert.ok(v >= -1e-9);
});
