#!/usr/bin/env node
/**
 * @file scripts/beacons.mjs
 * @role CLI «Маячков»: записать строку, прочитать журнал, показать счёт.
 * @usage node scripts/beacons.mjs add --key K --entity E --sign S --cost N [флаги]
 *        node scripts/beacons.mjs list [--key K] [--sign S] [--entity E] [--since ISO] [--json]
 *        node scripts/beacons.mjs report [--since ISO] [--json]
 * @invariants Журнал — `var/spiral/beacons.jsonl` (общий том, вне git); порог
 *             только помечается «черновик L3», авто-действий нет.
 */
import {
  addBeacon, buildReport, listBeacons, beaconsPath, BeaconError, DICTIONARY, cohensKappa,
  differenceInDifferences,
} from './lib/beacons.mjs'
import { repoRoot } from './lib/spiral-events.mjs'

const USAGE = [
  'использование: node scripts/beacons.mjs <add|list|report|kappa|did> [флаги]',
  '  add --key K --entity E --sign S --cost N [--exposure 1|0] [--repeat same-session|next-session|none]',
  '      [--status observed|confirmed|dismissed|applied] [--reason ...] [--applied-at ISO]',
  '      [--severity P1] [--answer-version V] [--expires ISO] [--evidence ...] [--session ID] [--root DIR]',
  '  list [--key K] [--sign S] [--entity E] [--since ISO] [--json] [--root DIR]',
  '  report [--since ISO] [--cost-fp N] [--cost-fn N] [--costs-json JSON] [--json] [--root DIR]',
  '  did --treated K --control K [--cutoff ISO] [--sign same-session|next-session] [--json] [--root DIR]',
  '  kappa --a cat1,cat2 --b cat1,cat2 [--json]',
  '',
  `ключи словаря: ${Object.keys(DICTIONARY).join(', ')}`,
].join('\n')

const argv = process.argv.slice(2)
const mode = argv[0] || 'help'

function fail(message) {
  console.error('ошибка: ' + message)
  console.error(USAGE)
  process.exit(2)
}

function parse(rest, allowed) {
  const opts = {}
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (arg === '--json') { if (!allowed.includes('json')) fail('неизвестный флаг ' + arg); opts.json = true; continue }
    if (!arg.startsWith('--')) fail('лишний аргумент: ' + arg)
    const name = arg.slice(2)
    if (!allowed.includes(name)) fail('неизвестный флаг ' + arg)
    const value = rest[i + 1]
    if (value === undefined || value.startsWith('--')) fail(`${arg}: нужно значение`)
    opts[name] = value
    i += 1
  }
  return opts
}

function addMode() {
  const opts = parse(argv.slice(1), [
    'key', 'entity', 'sign', 'cost', 'exposure', 'repeat', 'status', 'reason',
    'applied-at', 'severity', 'answer-version', 'expires', 'evidence', 'session',
    'root', 'ts',
  ])
  if (!opts.key) fail('add: нужен --key')
  if (!opts.entity) fail('add: нужен --entity')
  if (!opts.sign) fail('add: нужен --sign')
  if (opts.cost === undefined) fail('add: нужен --cost')
  const row = addBeacon({
    key: opts.key, entity: opts.entity, sign: opts.sign, cost: Number(opts.cost),
    exposure: opts.exposure === undefined ? undefined : Number(opts.exposure),
    repeat: opts.repeat, status: opts.status, reason: opts.reason,
    applied_at: opts['applied-at'], severity: opts.severity,
    answer_version: opts['answer-version'], expires: opts.expires,
    evidence: opts.evidence, session: opts.session, ts: opts.ts,
  }, { root: opts.root || repoRoot() })
  console.log(`записано: ${row.key} · ${row.sign} · ${row.repeat} · ${row.status}`)
}

function listMode() {
  const opts = parse(argv.slice(1), ['key', 'sign', 'entity', 'since', 'json', 'root'])
  const rows = listBeacons({
    root: opts.root || repoRoot(),
    filters: { key: opts.key, sign: opts.sign, entity: opts.entity, since: opts.since },
  })
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2))
    return
  }
  if (!rows.length) {
    console.log('маячков нет')
    return
  }
  for (const row of rows) {
    console.log(`${row.ts} · ${row.key} · ${row.entity} · ${row.sign} · ${row.repeat || 'none'} · ${row.status || 'observed'} · cost=${row.cost ?? 0}`)
  }
}

function percent(value) {
  return (value * 100).toFixed(1) + '%'
}
function costOption(value, flag) {
  if (value === undefined) return 1
  const text = String(value).trim()
  if (!text) fail(`${flag}: нужно конечное число >= 0`)
  const n = Number(text)
  if (!Number.isFinite(n) || n < 0) fail(`${flag}: нужно конечное число >= 0`)
  return n
}

function reportMode() {
  const opts = parse(argv.slice(1), ['since', 'json', 'root', 'cost-fp', 'cost-fn', 'costs-json'])
  const rows = listBeacons({ root: opts.root || repoRoot(), filters: { since: opts.since } })
  const costs = {
    falsePositive: costOption(opts['cost-fp'], '--cost-fp'),
    falseNegative: costOption(opts['cost-fn'], '--cost-fn'),
  }
  if (opts['costs-json']) {
    let byKey
    try { byKey = JSON.parse(opts['costs-json']) } catch { fail('--costs-json: нужен JSON-объект по ключам') }
    if (!byKey || typeof byKey !== 'object' || Array.isArray(byKey)) fail('--costs-json: нужен JSON-объект по ключам')
    costs.byKey = byKey
  }
  let result
  try { result = buildReport(rows, { costs }) } catch (error) { fail(error.message) }
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))
    return
  }
  if (!result.length) {
    console.log('маячков нет')
    return
  }
  for (const item of result) {
    const same = item.returns.same
    const next = item.returns.next
    const betaSame = item.beta.same
    const betaNext = item.beta.next
    const effect = item.effect
      ? `; применено ${item.effect.since}: exposure до ${item.effect.opportunities.before}/после ${item.effect.opportunities.after}, same до ${item.effect.same.before}/после ${item.effect.same.after}, next до ${item.effect.next.before}/после ${item.effect.next.after} (${item.effect.note})`
      : ''
    const deff = `; кластеров ${item.clusters}, DEFF same ${item.designEffect.same.toFixed(2)}/next ${item.designEffect.next.toFixed(2)}, cluster-CI same ${item.clusterBootstrap.same ? `[${item.clusterBootstrap.same.lower.toFixed(3)}..${item.clusterBootstrap.same.upper.toFixed(3)}]` : '—'}/next ${item.clusterBootstrap.next ? `[${item.clusterBootstrap.next.lower.toFixed(3)}..${item.clusterBootstrap.next.upper.toFixed(3)}]` : '—'}`
    const hier = `; иерарх. Beta same ${item.hierarchical.same.mean.toFixed(3)} [${item.hierarchical.same.lower.toFixed(3)}..${item.hierarchical.same.upper.toFixed(3)}]/next ${item.hierarchical.next.mean.toFixed(3)}`
    const loss = `; ожид. потеря same act=${item.expectedLoss.same.act.toFixed(3)}/no=${item.expectedLoss.same.noAct.toFixed(3)}, next act=${item.expectedLoss.next.act.toFixed(3)}/no=${item.expectedLoss.next.noAct.toFixed(3)}; решение same=${item.decision.same}, next=${item.decision.next}; очередь данных same=${item.dataQueue.same ? 'да' : 'нет'}, next=${item.dataQueue.next ? 'да' : 'нет'}`
    console.log(`${item.key}: возможностей ${item.opportunities}; same-session ${same} (${percent(item.shares.same)}, Уилсон ${item.wilson.same.toFixed(3)}, Beta ${betaSame.mean.toFixed(3)} [${betaSame.lower.toFixed(3)}..${betaSame.upper.toFixed(3)}], P>T ${percent(betaSame.pAboveThreshold)}); next-session ${next} (${percent(item.shares.next)}, Уилсон ${item.wilson.next.toFixed(3)}, Beta ${betaNext.mean.toFixed(3)} [${betaNext.lower.toFixed(3)}..${betaNext.upper.toFixed(3)}], P>T ${percent(betaNext.pAboveThreshold)}); сессий ${item.sessions}, дней ${item.days}; observed ${item.observed}, confirmed ${item.confirmed}, dismissed ${item.dismissed} (${percent(item.dismissalShare)}), applied ${item.applied}${item.appliedAt?.length ? ' [' + item.appliedAt.join(', ') + ']' : ''}${effect}; цена ${item.costRaw}, взвеш. ${item.costWeighted.toFixed(2)}, n_eff ${item.nEff.toFixed(1)}; порог по цене ${item.costThreshold.toFixed(3)} (C_FP=${item.costs.falsePositive}, C_FN=${item.costs.falseNegative}); кандидат same=${item.candidate.same ? 'да' : 'нет'}, next=${item.candidate.next ? 'да' : 'нет'}${deff}${hier}${loss} — черновик L3, авто-действий нет`)
  }
}

function didMode() {
  const opts = parse(argv.slice(1), ['json', 'root', 'treated', 'control', 'cutoff', 'sign'])
  if (!opts.treated || !opts.control) fail('did: нужны --treated и --control')
  const rows = listBeacons({ root: opts.root || repoRoot() })
  let result
  try {
    result = differenceInDifferences(rows, {
      treated: opts.treated, control: opts.control, cutoff: opts.cutoff, sign: opts.sign || 'same-session',
    })
  } catch (error) { fail(error.message) }
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))
    return
  }
  console.log(`DiD ${result.sign}: treated ${result.treated} до ${result.treatedRates.rateBefore.toFixed(3)} после ${result.treatedRates.rateAfter.toFixed(3)}; control ${result.control} до ${result.controlRates.rateBefore.toFixed(3)} после ${result.controlRates.rateAfter.toFixed(3)}; DiD ${result.did.toFixed(3)} (cutoff ${result.cutoff}; ${result.note})`)
}

function kappaMode() {
  const opts = parse(argv.slice(1), ['a', 'b', 'json'])
  if (!opts.a || !opts.b) fail('kappa: нужны --a и --b (категории через запятую)')
  const a = opts.a.split(',').map((s) => s.trim()).filter(Boolean)
  const b = opts.b.split(',').map((s) => s.trim()).filter(Boolean)
  let result
  try { result = cohensKappa(a, b) } catch (error) { fail(error.message) }
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))
    return
  }
  console.log(`каппа ${result.kappa.toFixed(3)} (согласие ${percent(result.po)}, случайное ${percent(result.pe)}, n=${result.n})`)
}

try {
  if (mode === 'help' || mode === '--help' || mode === '-h') {
    console.log(USAGE)
    console.log('\nжурнал: ' + beaconsPath())
  } else if (mode === 'add') addMode()
  else if (mode === 'list') listMode()
  else if (mode === 'report') reportMode()
  else if (mode === 'kappa') kappaMode()
  else if (mode === 'did') didMode()
  else fail('неизвестная команда: ' + mode)
} catch (error) {
  console.error('ошибка: ' + error.message)
  if (error instanceof BeaconError) console.error(USAGE)
  process.exitCode = error instanceof BeaconError ? 2 : 1
}
