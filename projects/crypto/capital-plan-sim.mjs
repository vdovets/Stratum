#!/usr/bin/env node
// План капитала: калибровка по реальной истории + внешний доход ($1k/мес) + middle-профиль.
// База: capital-guard-sim.mjs (шумная ставка, потери, страж-гард, реинвест, IRR).
// Ставки REAL_BLOCKS — из capital-history.mjs (DefiLlama Yields 30д медианы + funding Bybit):
//   core 6.2% (Ember 10.03×0.375 + Fluid 4.99×0.25 + Morpho 3.04×0.125 + Aave 3.24×0.25),
//   permanent 12.5% (Pharos Alpha; единственный пул, TVL $1.3M < $5M — флаг), windows 7.2%
//   (Pendle PT с TVL ≥ $5M), satellites 8.0% (HLP; Gains TVL $2.4M < $5M — выкинут),
//   carry 2.9% (Bybit funding 365д), portals 12% (допущение модели, истории нет).
// STRICT_BLOCKS — то же, но permanent заменён на ядро (TVL-фильтр не пройден) → база 6.49%.
// Запуск: node capital-plan-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42]
// Модель допущений, не бэктест. Налог не учитывается.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_BLOCKS } from './capital-compound-sim.mjs';
import { simulateGuarded, runGuardMC } from './capital-guard-sim.mjs';
import { AGGRESSIVE_LIMITS } from './capital-best-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const APY_REAL = {
  core: { apr: 6.2, low: 5.0, high: 7.4 },
  permanent: { apr: 12.5, low: 10.4, high: 15.6 },
  windows: { apr: 7.2, low: 4.5, high: 11.0 },
  satellites: { apr: 8.0, low: 4.0, high: 16.0 },
  carry: { apr: 2.9, low: 1.0, high: 8.0 },
  portals: { apr: 12.0, low: 0.0, high: 50.0 },
};

function calibrate(overrides = {}) {
  return DEFAULT_BLOCKS.map((b) => {
    const r = { ...APY_REAL[b.key], ...(overrides[b.key] || {}) };
    return { ...b, apr: r.apr / 100, low: r.low / 100, high: r.high / 100 };
  });
}

export const REAL_BLOCKS = calibrate();
export const STRICT_BLOCKS = calibrate({ permanent: { apr: 6.2, low: 5.0, high: 7.4 } });

export const PROFILES = [
  { key: 'static', label: 'Статично (авто-реинвест)', cfg: { rotateEveryDays: 0 } },
  {
    key: 'advice',
    label: 'Совет: протокол 20%, резерв 8%',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true, protocolCap: 0.2, riskLambda: 1, reserveShare: 0.08, reserveApr: 0.045, stopLoss: true },
  },
  {
    key: 'middle25',
    label: 'Средний: протокол 25%, резерв 5%',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true, protocolCap: 0.25, riskLambda: 1, reserveShare: 0.05, reserveApr: 0.045, stopLoss: true },
  },
  {
    key: 'middle30',
    label: 'Средний: протокол 30%, резерв 4%',
    cfg: { rotateEveryDays: 90, stability: true, perProtocolCap: true, protocolCap: 0.3, riskLambda: 1, reserveShare: 0.04, reserveApr: 0.045, stopLoss: true },
  },
  {
    key: 'aggressive',
    label: 'Лучшая агрессивная (месяц, фильтр)',
    cfg: { rotateEveryDays: 30, stability: true, limits: AGGRESSIVE_LIMITS },
  },
];

// Варианты с внешним доходом $1k/мес и без него.
export const PLAN_VARIANTS = PROFILES.flatMap((p) => [
  { key: p.key, label: p.label, profile: p.key, cfg: { ...p.cfg, monthlyContribution: 0 } },
  { key: p.key + '+1k', label: p.label + ' + $1k/мес', profile: p.key, cfg: { ...p.cfg, monthlyContribution: 1000 } },
]);

function parseArgs(argv) {
  const args = { capital: 150000, years: 10, runs: 1000, seed: 42 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--capital') args.capital = Number(next());
    else if (a === '--years') args.years = Number(next());
    else if (a === '--runs') args.runs = Number(next());
    else if (a === '--seed') args.seed = Number(next());
    else if (a === '--out') args.out = next();
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const fmtMoney = (v) => '$' + Math.round(v).toLocaleString('en-US');
const fmtPct = (v, d = 2) => (v == null ? '—' : (v * 100).toFixed(d) + '%');

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('Использование: node capital-plan-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42] [--out data/capital-plan-2026-12-23.json]');
    return;
  }
  const { capital, years, runs, seed } = args;

  // Детерминированная база: реальные и строгие блоки.
  const deterministic = { real: {}, strict: {} };
  for (const [setKey, blocks] of [['real', REAL_BLOCKS], ['strict', STRICT_BLOCKS]]) {
    for (const v of PLAN_VARIANTS) {
      deterministic[setKey][v.key] = simulateGuarded({ capital, blocks, horizonYears: years, ...v.cfg });
    }
  }

  // Сценарии ставок ×0,8 / ×1,0 / ×1,25 (реальные блоки, только совет и middle).
  const keyVariants = PLAN_VARIANTS.filter((v) => ['advice', 'advice+1k', 'middle25', 'middle25+1k', 'middle30', 'middle30+1k'].includes(v.key));
  const scenarios = {};
  for (const [key, scale] of Object.entries({ pessimistic: 0.8, base: 1.0, optimistic: 1.25 })) {
    scenarios[key] = {};
    for (const v of keyVariants) {
      scenarios[key][v.key] = simulateGuarded({ capital, blocks: REAL_BLOCKS, horizonYears: years, scenarioScale: scale, ...v.cfg });
    }
  }

  // Монте-Карло 10 лет (общие траектории для всех вариантов): реальные и строгие блоки.
  const monteCarlo = {};
  monteCarlo.real = runGuardMC({ capital, blocks: REAL_BLOCKS, horizonYears: years, runs, seed, variantCfgs: PLAN_VARIANTS });
  monteCarlo.strict = runGuardMC({ capital, blocks: STRICT_BLOCKS, horizonYears: years, runs: Math.max(100, Math.round(runs / 2)), seed, variantCfgs: PLAN_VARIANTS.filter((v) => v.key.startsWith('advice') || v.key.startsWith('middle')) });

  const out = {
    generatedAt: new Date().toISOString(),
    capital,
    years,
    runs,
    seed,
    apyRealPct: APY_REAL,
    baseAprPct: {
      real: REAL_BLOCKS.reduce((s, b) => s + b.share * b.apr * 100, 0),
      strict: STRICT_BLOCKS.reduce((s, b) => s + b.share * b.apr * 100, 0),
    },
    profiles: PROFILES,
    variants: PLAN_VARIANTS,
    assumptions: {
      note: 'модель допущений, не бэктест; ставки — реальные 30д медианы DefiLlama (23.12.2026) + фондирование Bybit 365д; постоянные/порталы — допущение, TVL-флаги в capital-history-2026-12-23.json',
      income: '$1k/мес добавляется в портфель пропорционально текущим долям, без комиссии за депозит; IRR — денежно-взвешенная доходность',
    },
    deterministic,
    scenarios,
    monteCarlo,
  };

  const outPath = args.out ? path.resolve(process.cwd(), args.out) : path.join(__dirname, 'data', 'capital-plan-2026-12-23.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('JSON:', outPath);
  console.log(`База: real ${(out.baseAprPct.real).toFixed(2)}% | strict ${(out.baseAprPct.strict).toFixed(2)}%`);

  console.log('\n=== Детерминировано, реальные блоки, 10 лет ===');
  for (const v of PLAN_VARIANTS) {
    const r = deterministic.real[v.key];
    console.log(
      `${v.key.padEnd(14)} итог ${fmtMoney(r.finalWealth).padStart(12)}  взносы ${fmtMoney(r.totalContributed).padStart(9)}  IRR ${fmtPct(r.irr)}  комиссии ${fmtMoney(r.totalFees)}  оборот ${fmtMoney(r.turnover)}`
    );
  }
  console.log('\n=== Детерминировано, строгие блоки (TVL-фильтр), 10 лет ===');
  for (const v of PLAN_VARIANTS) {
    const r = deterministic.strict[v.key];
    console.log(`${v.key.padEnd(14)} итог ${fmtMoney(r.finalWealth).padStart(12)}  IRR ${fmtPct(r.irr)}`);
  }
  console.log('\n=== Монте-Карло, реальные блоки, 10 лет ===');
  for (const v of PLAN_VARIANTS) {
    const m = monteCarlo.real[v.key];
    console.log(
      `${v.key.padEnd(14)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}  IRR ${fmtPct(m.meanIrr)}  оборот ${fmtMoney(m.meanTurnover)}`
    );
  }
  console.log('\n=== Монте-Карло, строгие блоки, 10 лет ===');
  for (const v of PLAN_VARIANTS.filter((x) => monteCarlo.strict[x.key])) {
    const m = monteCarlo.strict[v.key];
    console.log(`${v.key.padEnd(14)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}  IRR ${fmtPct(m.meanIrr)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
