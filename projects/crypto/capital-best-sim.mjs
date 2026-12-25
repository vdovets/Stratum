#!/usr/bin/env node
// Финальное сравнение: агрессивная «лучшая» модель vs «мой совет».
// Надстройка к capital-guard-sim.mjs: те же блоки, шумная ставка, потери, комиссии.
//  * best — агрессивная ротация: расширенные потолки, ядро-пол 15%, без резерва,
//    без лимита протокола, без риск-штрафа и стоп-гарда (более рискованно);
//  * advice — совет: фильтр 30д медианы, лимит протокола 20%, риск-поправка λ=1,
//    резерв 8%, стоп-гард. Налог не учитывается.
// Запуск: node capital-best-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42]
// Модель допущений, не бэктест.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_BLOCKS } from './capital-compound-sim.mjs';
import { simulateGuarded, runGuardMC, trapPaths } from './capital-guard-sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Агрессивные лимиты: ядро-пол 15%, потолки расширены (окна 35%, сателлиты 20%, порталы 15%).
export const AGGRESSIVE_LIMITS = {
  core: { floor: 0.15, cap: 0.40 },
  permanent: { floor: 0, cap: 0.30 },
  windows: { floor: 0, cap: 0.35 },
  satellites: { floor: 0, cap: 0.20 },
  carry: { floor: 0, cap: 0.20 },
  portals: { floor: 0, cap: 0.15 },
};

const ADVICE_CFG = {
  rotateEveryDays: 90,
  stability: true,
  perProtocolCap: true,
  riskLambda: 1,
  reserveShare: 0.08,
  reserveApr: 0.045,
  stopLoss: true,
};

export const BEST_VARIANTS = [
  { key: 'static', label: '0. Статично (база, авто-реинвест)', cfg: { rotateEveryDays: 0 } },
  { key: 'advice', label: '1. Совет: фильтр + протокол + риск + резерв + стоп', cfg: ADVICE_CFG },
  {
    key: 'best-naive',
    label: '2. Лучшая: агрессивная ротация (текущая APY)',
    cfg: { rotateEveryDays: 90, limits: AGGRESSIVE_LIMITS },
  },
  {
    key: 'best-filtered',
    label: '3. Лучшая + фильтр 30д медианы',
    cfg: { rotateEveryDays: 90, stability: true, limits: AGGRESSIVE_LIMITS },
  },
  {
    key: 'best-monthly',
    label: '4. Лучшая + фильтр, месяц',
    cfg: { rotateEveryDays: 30, stability: true, limits: AGGRESSIVE_LIMITS },
  },
];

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
const fmtPct = (v, d = 2) => (v * 100).toFixed(d) + '%';

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('Использование: node capital-best-sim.mjs [--capital 150000] [--years 10] [--runs 1000] [--seed 42] [--out data/capital-best-2026-12-23.json]');
    return;
  }
  const { capital, years, runs, seed } = args;
  const blocks = DEFAULT_BLOCKS;

  // Детерминированные сценарии (постоянные ставки).
  const scenarios = {};
  for (const [key, scale] of Object.entries({ pessimistic: 0.8, base: 1.0, optimistic: 1.25 })) {
    scenarios[key] = {};
    for (const v of BEST_VARIANTS) {
      scenarios[key][v.key] = simulateGuarded({
        capital,
        blocks,
        horizonYears: years,
        scenarioScale: scale,
        ...v.cfg,
      });
    }
  }

  // Монте-Карло 5/10 лет, общие траектории для всех вариантов.
  const monteCarlo = {};
  for (const h of [5, 10]) {
    monteCarlo[h] = runGuardMC({ capital, blocks, horizonYears: h, runs, seed, variantCfgs: BEST_VARIANTS });
  }

  // Сценарий-ловушка: промо-пик ядра и обвал.
  const trap = {};
  const tp = trapPaths({ blocks, years: 2 });
  for (const v of BEST_VARIANTS) {
    trap[v.key] = simulateGuarded({ capital, blocks, horizonYears: 2, paths: tp, ...v.cfg });
  }

  const out = {
    generatedAt: new Date().toISOString(),
    capital,
    years,
    runs,
    seed,
    aggressiveLimits: AGGRESSIVE_LIMITS,
    variants: BEST_VARIANTS,
    assumptions: {
      note: 'модель допущений, не бэктест; агрессивная модель — расширенные потолки и отказ от страховок',
      advice: 'фильтр 30д медианы, лимит протокола 20%, риск-поправка λ=1, резерв 8%, стоп-гард',
    },
    scenarios,
    monteCarlo,
    promoTrap: trap,
  };

  const outPath = args.out
    ? path.resolve(process.cwd(), args.out)
    : path.join(__dirname, 'data', 'capital-best-2026-12-23.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log('JSON:', outPath);

  console.log('\n=== База (постоянные ставки), 10 лет ===');
  for (const v of BEST_VARIANTS) {
    const r = scenarios.base[v.key];
    console.log(
      `${v.key.padEnd(13)} итог ${fmtMoney(r.finalWealth).padStart(12)}  CAGR ${fmtPct(r.cagr)}  комиссии ${fmtMoney(r.totalFees)}  оборот ${fmtMoney(r.turnover)}  ребалансов ${r.rebalances}`
    );
  }
  console.log('\n=== Сценарии, 10 лет ===');
  for (const s of ['pessimistic', 'base', 'optimistic']) {
    console.log(s.padEnd(12), BEST_VARIANTS.map((v) => `${v.key} ${fmtMoney(scenarios[s][v.key].finalWealth)}`).join(' | '));
  }
  console.log('\n=== Монте-Карло, 10 лет ===');
  for (const v of BEST_VARIANTS) {
    const m = monteCarlo[10][v.key];
    console.log(
      `${v.key.padEnd(13)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}  оборот ${fmtMoney(m.meanTurnover)}  комиссии ${fmtMoney(m.meanFees)}`
    );
  }
  console.log('\n=== Монте-Карло, 5 лет ===');
  for (const v of BEST_VARIANTS) {
    const m = monteCarlo[5][v.key];
    console.log(
      `${v.key.padEnd(13)} P10 ${fmtMoney(m.p10)}  P50 ${fmtMoney(m.p50)}  P90 ${fmtMoney(m.p90)}  среднее ${fmtMoney(m.mean)}`
    );
  }
  console.log('\n=== Сценарий-ловушка (промо ядра 30% дни 77–95 → обвал до 2%), 2 года ===');
  for (const v of BEST_VARIANTS) {
    const r = trap[v.key];
    console.log(`${v.key.padEnd(13)} итог ${fmtMoney(r.finalWealth)}  оборот ${fmtMoney(r.turnover)}  ребалансов ${r.rebalances}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
