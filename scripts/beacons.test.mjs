/**
 * @file scripts/beacons.test.mjs
 * @role Журнал «Маячков»: запись, чтение, фильтры, отчёт и границы валидации.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  addBeacon, buildReport, listBeacons, readBeacons,
  beaconsPath, wilsonLower, BeaconError, DICTIONARY, betaPosterior, betaProbabilityAbove, cohensKappa,
  empiricalBetaPrior, differenceInDifferences,
} from './lib/beacons.mjs'

const root = () => mkdtempSync(join(tmpdir(), 'beacons-'))
const row = (over = {}) => ({
  schema_version: 1, key: 'page.right-drawer', entity: 'page:main', sign: 'fact', cost: 1,
  repeat: 'none', exposure: 1, status: 'confirmed', session: 's1',
  ts: '2026-12-14T10:00:00Z', answer_version: '1', ...over,
})

test('add/read: строка, права 600, размер до 2 КБ', () => {
  const r = root()
  const saved = addBeacon(row({ repeat: 'same-session', evidence: 'шаг 17' }), { root: r })
  assert.equal(saved.schema_version, 1)
  assert.equal(saved.key, 'page.right-drawer')
  const rows = readBeacons({ root: r })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].evidence, 'шаг 17')
  assert.equal(statSync(beaconsPath(r)).mode & 0o777, 0o600)
})

test('неизвестный ключ — код 2 с подсказкой; чужая ось — отказ', () => {
  const r = root()
  assert.throws(() => addBeacon(row({ key: 'page.right-drawe' }), { root: r }),
    (e) => e instanceof BeaconError && /ближайший: page\.right-drawer/.test(e.message))
  assert.throws(() => addBeacon(row({ sign: 'friction' }), { root: r }),
    (e) => e instanceof BeaconError && /не совпадает с осью/.test(e.message))
  const cli = spawnSync(process.execPath, ['scripts/beacons.mjs', 'add', '--root', r,
    '--key', 'page.right-drawe', '--entity', 'e', '--sign', 'fact', '--cost', '1'], { encoding: 'utf8' })
  assert.equal(cli.status, 2)
  assert.match(cli.stderr, /ближайший/)
})

test('границы exposure/repeat/status/reason/applied_at/severity', () => {
  const r = root()
  assert.throws(() => addBeacon(row({ repeat: 'same-session', exposure: 0 }), { root: r }), /exposure: 1/)
  assert.throws(() => addBeacon(row({ exposure: 0, repeat: 'next-session' }), { root: r }), /exposure: 1/)
  assert.throws(() => addBeacon(row({ status: 'dismissed' }), { root: r }), /reason/)
  assert.throws(() => addBeacon(row({ status: 'dismissed', reason: 'bad' }), { root: r }), /reason/)
  assert.throws(() => addBeacon(row({ status: 'applied' }), { root: r }), /applied-at/)
  assert.throws(() => addBeacon(row({ severity: 'P2' }), { root: r }), /только P1/)
  assert.doesNotThrow(() => addBeacon(row({ status: 'dismissed', reason: 'not-repeat' }), { root: r }))
  assert.doesNotThrow(() => addBeacon(row({ status: 'applied', applied_at: '2026-12-14' }), { root: r }))
  assert.doesNotThrow(() => addBeacon(row({ exposure: 0, cost: 0 }), { root: r }))
})

test('битые строки, пустой и отсутствующий файл', () => {
  const r = root()
  assert.deepEqual(readBeacons({ root: r }), [])
  mkdirSync(join(r, 'var', 'spiral'), { recursive: true })
  writeFileSync(beaconsPath(r), 'not-json\n{"foo":1}\n' + JSON.stringify(row()) + '\n')
  assert.equal(readBeacons({ root: r }).length, 1)
})

test('list: фильтры key/sign/entity/since', () => {
  const r = root()
  addBeacon(row({ ts: '2026-12-13T10:00:00Z' }), { root: r })
  addBeacon(row({ key: 'subject.weather', entity: 'page:weather', sign: 'fact', ts: '2026-12-14T10:00:00Z' }), { root: r })
  addBeacon(row({ key: 'input.terse', entity: 'page:main', sign: 'preference', ts: '2026-12-15T10:00:00Z' }), { root: r })
  assert.equal(listBeacons({ root: r, filters: { key: 'subject.weather' } }).length, 1)
  assert.equal(listBeacons({ root: r, filters: { sign: 'preference' } }).length, 1)
  assert.equal(listBeacons({ root: r, filters: { entity: 'page:main' } }).length, 2)
  assert.equal(listBeacons({ root: r, filters: { since: '2026-12-14T00:00:00Z' } }).length, 2)
  assert.throws(() => listBeacons({ root: r, filters: { since: 'bad' } }), BeaconError)
})

test('Уилсон: 14 из 20 — нижняя граница около 0.48', () => {
  const value = wilsonLower(14, 20)
  assert.ok(value > 0.45 && value < 0.52, String(value))
  assert.equal(wilsonLower(0, 0), 0)
})

test('report: раздельные доли, выжившие, excluded, answer_version, expires, P1', () => {
  const r = root()
  const common = { entity: 'page:main', cost: 2, answer_version: 'v1', status: 'confirmed' }
  addBeacon(row({ ...common, ts: '2026-12-14T10:00:00Z', session: 's1', repeat: 'none' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-14T11:00:00Z', session: 's1', repeat: 'same-session', cost: 1 }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T10:00:00Z', session: 's2', repeat: 'next-session', cost: 1 }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T11:00:00Z', session: 's2', status: 'observed' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T12:00:00Z', session: 's2', status: 'dismissed', reason: 'other' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T13:00:00Z', session: 's2', status: 'applied', applied_at: '2026-12-15' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-16T10:00:00Z', session: 's3', repeat: 'same-session', severity: 'P1' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-16T11:00:00Z', session: 's3', repeat: 'next-session', expires: '2026-12-01' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-16T12:00:00Z', session: 's3', repeat: 'next-session', answer_version: 'v2' }), { root: r })
  addBeacon(row({ ...common, exposure: 0, ts: '2026-12-16T13:00:00Z', session: 's3', cost: 0 }), { root: r })
  const [item] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-16T12:00:00Z') })
  assert.equal(item.opportunities, 3, 'первый, same, next; смена версии, P1/expires/exposure0 вне знаменателя')
  assert.equal(item.returns.same, 1)
  assert.equal(item.returns.next, 1)
  assert.equal(item.observed, 1)
  assert.equal(item.dismissed, 1)
  assert.equal(item.applied, 1)
  assert.ok(item.shares.same > 0 && item.shares.next > 0)
  assert.ok(item.costWeighted <= item.costRaw)
  assert.ok(item.wilson.same < 0.7)
  assert.equal(item.draft, true)
  assert.equal(item.confirmed, 7)
  assert.deepEqual(item.appliedAt, ['2026-12-15'])
  assert.equal(item.effect.same.before, 1)
  assert.equal(item.effect.next.before, 0)
  assert.equal(item.effect.next.after, 1)
  assert.equal(item.candidate.same, false)
})

test('report: кандидат — только при 20 возможностях, 3 сессиях, 2 днях и Уилсоне ≥ 0.7', () => {
  const r = root()
  const sessions = ['s1', 's2', 's3']
  const days = ['2026-12-14', '2026-12-15']
  for (let i = 0; i < 20; i += 1) {
    addBeacon(row({
      entity: 'page:main', status: 'confirmed', cost: 1, answer_version: 'v1',
      repeat: i === 0 ? 'none' : 'same-session',
      session: sessions[i % 3], ts: `${days[i % 2]}T10:${String(i).padStart(2, '0')}:00Z`,
    }), { root: r })
  }
  const [item] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-15T10:00:00Z') })
  assert.equal(item.opportunities, 20)
  assert.equal(item.returns.same, 19)
  assert.ok(item.wilson.same >= 0.7, String(item.wilson.same))
  assert.equal(item.candidate.same, true, 'черновик L3, но авто-действий нет')
})

test('CLI add/list/report: живой прогон на временном журнале', () => {
  const r = root()
  const add = spawnSync(process.execPath, ['scripts/beacons.mjs', 'add', '--root', r,
    '--key', 'page.right-drawer', '--entity', 'page:main', '--sign', 'fact', '--cost', '1',
    '--session', 's1', '--status', 'confirmed', '--answer-version', '1',
    '--ts', '2026-12-14T10:00:00Z'], { encoding: 'utf8' })
  assert.equal(add.status, 0, add.stderr)
  assert.match(add.stdout, /записано/)
  const list = spawnSync(process.execPath, ['scripts/beacons.mjs', 'list', '--root', r, '--json'], { encoding: 'utf8' })
  assert.equal(list.status, 0, list.stderr)
  assert.equal(JSON.parse(list.stdout).length, 1)
  const report = spawnSync(process.execPath, ['scripts/beacons.mjs', 'report', '--root', r], { encoding: 'utf8' })
  assert.equal(report.status, 0, report.stderr)
  assert.match(report.stdout, /черновик L3/)
  assert.match(report.stdout, /авто-действий нет/)
})

test('expires: истёк между ts и now — вне возможностей', () => {
  const r = root()
  addBeacon(row({ ts: '2026-12-14T10:00:00Z', expires: '2026-12-15' }), { root: r })
  const [alive] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-14T12:00:00Z') })
  assert.equal(alive.opportunities, 1)
  const [expired] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-20T00:00:00Z') })
  assert.equal(expired.opportunities, 0)
})

test('без answer_version две пустые версии совпадают — повтор засчитывается', () => {
  const r = root()
  addBeacon(row({ ts: '2026-12-14T10:00:00Z', answer_version: undefined }), { root: r })
  addBeacon(row({ ts: '2026-12-14T11:00:00Z', answer_version: undefined, repeat: 'same-session' }), { root: r })
  const [item] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-14T12:00:00Z') })
  assert.equal(item.returns.same, 1)
})

test('словарь beacons.md совпадает с DICTIONARY по ключам и осям', () => {
  const md = readFileSync(new URL('../docs/spiral/beacons.md', import.meta.url), 'utf8')
  const rows = [...md.matchAll(/^\| `([^`]+)` \| `(fact|preference|friction)` \| (.+) \|$/gm)]
  assert.equal(rows.length, Object.keys(DICTIONARY).length)
  const fromDoc = Object.fromEntries(rows.map(([, key, sign]) => [key, sign]))
  const fromCode = Object.fromEntries(Object.entries(DICTIONARY).map(([key, value]) => [key, value.sign]))
  assert.deepEqual(fromDoc, fromCode)
})

test('Beta(0.5,0.5): среднее 0.625 для 2 из 3 и 0.5 для 0 из 0, CI покрывает среднее', () => {
  assert.equal(betaPosterior(2, 3).mean, 0.625)
  assert.equal(betaPosterior(0, 0).mean, 0.5)
  const b = betaPosterior(2, 3)
  assert.ok(b.lower < b.mean && b.mean < b.upper)
  assert.ok(b.lower > 0 && b.upper < 1)
})

test('Beta P(p > T): для Beta(1,1) вероятность выше 0.7 равна 0.3', () => {
  assert.ok(Math.abs(betaProbabilityAbove(0.7, 1, 1) - 0.3) < 1e-6)
  assert.equal(betaProbabilityAbove(0, 1, 1), 1)
  assert.equal(betaProbabilityAbove(1, 1, 1), 0)
})

test('report: Beta, n_eff, цена ошибки и exposure до/после (не причинный вывод)', () => {
  const r = root()
  const common = { entity: 'page:main', cost: 2, answer_version: 'v1', status: 'confirmed' }
  addBeacon(row({ ...common, ts: '2026-12-14T10:00:00Z', session: 's1', repeat: 'none' }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-14T11:00:00Z', session: 's1', repeat: 'same-session', cost: 1 }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T10:00:00Z', session: 's2', repeat: 'next-session', cost: 1 }), { root: r })
  addBeacon(row({ ...common, ts: '2026-12-15T12:00:00Z', session: 's2', status: 'applied', applied_at: '2026-12-15T12:00:00Z' }), { root: r })
  const [item] = buildReport(readBeacons({ root: r }), {
    now: Date.parse('2026-12-15T13:00:00Z'), costs: { falsePositive: 1, falseNegative: 10 },
  })
  assert.equal(item.opportunities, 3)
  assert.ok(Math.abs(item.costThreshold - 1 / 11) < 1e-12)
  assert.ok(Math.abs(item.beta.same.mean - 0.375) < 1e-12)
  assert.ok(item.beta.same.lower < item.beta.same.mean && item.beta.same.mean < item.beta.same.upper)
  assert.ok(item.beta.same.pAboveThreshold >= 0 && item.beta.same.pAboveThreshold <= 1)
  assert.ok(item.nEff > 2.99 && item.nEff <= item.opportunities)
  assert.equal(item.costs.falseNegative, 10)
  assert.equal(item.effect.opportunities.before, 3)
  assert.equal(item.effect.opportunities.after, 0)
  assert.match(item.effect.note, /не причинный/)
})

test('Cohen kappa: матрица 20/5/10/15 даёт 0.4; CLI печатает каппу', () => {
  const a = [...Array(25).fill('yes'), ...Array(25).fill('no')]
  const b = [...Array(20).fill('yes'), ...Array(5).fill('no'), ...Array(10).fill('yes'), ...Array(15).fill('no')]
  const res = cohensKappa(a, b)
  assert.ok(Math.abs(res.kappa - 0.4) < 1e-12)
  assert.ok(Math.abs(res.po - 0.7) < 1e-12)
  const cli = spawnSync(process.execPath, ['scripts/beacons.mjs', 'kappa', '--a', a.join(','), '--b', b.join(',')], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /каппа 0\.400/)
})

test('Beta quantile эталон: Beta(1.5,1.5) 2.5% ≈ 0.06083, 97.5% ≈ 0.93917', () => {
  const b = betaPosterior(1, 2)
  assert.ok(Math.abs(b.lower - 0.06083) < 1e-4, String(b.lower))
  assert.ok(Math.abs(b.upper - 0.93917) < 1e-4, String(b.upper))
})

test('kappa: числовые и строковые метки не ломают маргиналы; pe=1 даёт 1', () => {
  const mixed = cohensKappa([1, 1, 2, 2], ['1', '2', '2', '1'])
  assert.ok(Math.abs(mixed.po - 0.5) < 1e-12)
  assert.ok(Math.abs(mixed.pe - 0.5) < 1e-12)
  assert.ok(Math.abs(mixed.kappa) < 1e-12)
  assert.equal(cohensKappa(['a', 'a'], ['a', 'a']).kappa, 1)
})

test('CLI report: плохие цены ошибки дают код 2, а не T=NaN', () => {
  const r = root()
  for (const bad of ['abc', '-1', 'Infinity', '']) {
    const res = spawnSync(process.execPath, ['scripts/beacons.mjs', 'report', '--root', r, '--cost-fp', bad], { encoding: 'utf8' })
    assert.equal(res.status, 2, bad)
    assert.match(res.stderr, /конечное число/)
  }
})

test('кандидат зависит от цены ошибки: 19/20 при T=100/101 — не кандидат', () => {
  const r = root()
  for (let i = 0; i < 20; i += 1) {
    addBeacon(row({
      entity: 'page:main', status: 'confirmed', cost: 1, answer_version: 'v1',
      repeat: i === 0 ? 'none' : 'same-session', session: ['s1', 's2', 's3'][i % 3],
      ts: `${['2026-12-14', '2026-12-15'][i % 2]}T10:${String(i).padStart(2, '0')}:00Z`,
    }), { root: r })
  }
  const rows = readBeacons({ root: r })
  const [defaultItem] = buildReport(rows, { now: Date.parse('2026-12-15T10:00:00Z') })
  assert.equal(defaultItem.candidate.same, true)
  const [expensive] = buildReport(rows, { now: Date.parse('2026-12-15T10:00:00Z'), costs: { falsePositive: 100, falseNegative: 1 } })
  assert.equal(expensive.candidate.same, false)
  assert.ok(expensive.beta.same.mean < expensive.costThreshold)
})

test('кластеры: design effect и детерминированный cluster bootstrap', () => {
  const r = root()
  for (let i = 0; i < 20; i += 1) {
    const session = i < 10 ? 's1' : 's2'
    const isReturn = i < 10 ? (i >= 1 && i <= 2) : (i >= 10 && i <= 17)
    addBeacon(row({
      key: 'input.terse', sign: 'preference', session, repeat: isReturn ? 'same-session' : 'none',
      ts: `${i < 10 ? '2026-12-14' : '2026-12-15'}T10:${String(i % 10).padStart(2, '0')}:00Z`,
    }), { root: r })
  }
  const rows = readBeacons({ root: r })
  const [a] = buildReport(rows, { now: Date.parse('2026-12-15T20:00:00Z') })
  const [b] = buildReport(rows, { now: Date.parse('2026-12-15T20:00:00Z') })
  assert.equal(a.clusters, 2)
  assert.ok(Math.abs(a.designEffect.same - 7.2) < 1e-9, `deff ${a.designEffect.same}`)
  assert.ok(a.clusterBootstrap.same.lower <= a.clusterBootstrap.same.upper)
  assert.deepEqual(a.clusterBootstrap.same, b.clusterBootstrap.same, 'bootstrap должен быть детерминированным')
  assert.equal(a.clusterBootstrap.next.lower, 0)
})

test('иерархическая Beta-Binomial: prior по ключам сжимает редкие и частые ключи', () => {
  const r = root()
  const keys = [['input.terse', 1], ['format.links', 5], ['format.short', 9]]
  for (const [key, returns] of keys) {
    for (let i = 0; i < 10; i += 1) {
      addBeacon(row({
        key, sign: 'preference', session: `s-${key}`, answer_version: 'v1',
        repeat: i > 0 && i <= returns ? 'same-session' : 'none',
        ts: `2026-12-14T10:${String(i).padStart(2, '0')}:00Z`,
      }), { root: r })
    }
  }
  const prior = empiricalBetaPrior([{ n: 10, k: 1 }, { n: 10, k: 5 }, { n: 10, k: 9 }])
  assert.ok(prior.alpha > 0 && prior.beta > 0)
  const report = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-15T00:00:00Z') })
  const rare = report.find((it) => it.key === 'input.terse')
  const mid = report.find((it) => it.key === 'format.links')
  const common = report.find((it) => it.key === 'format.short')
  assert.ok(rare.hierarchical.same.mean > rare.beta.same.mean, 'редкий ключ тянется вверх к общему среднему')
  assert.ok(common.hierarchical.same.mean < common.beta.same.mean, 'частый ключ тянется вниз')
  assert.ok(Math.abs(mid.hierarchical.same.mean - 0.5) < 1e-12)
  assert.deepEqual(empiricalBetaPrior([{ n: 10, k: 1 }]), { alpha: 0.5, beta: 0.5, mu: 0.5, nu: 1 })
})

test('per-key costs: T, expectedLoss, decision и dataQueue считаются по ключу', () => {
  const r = root()
  for (const [key, returns] of [['input.terse', 2], ['format.links', 16]]) {
    for (let i = 0; i < 20; i += 1) {
      addBeacon(row({
        key, sign: 'preference', session: `s-${key}-${i % 3}`, answer_version: 'v1',
        repeat: i > 0 && i <= returns ? 'same-session' : 'none',
        ts: `${i < 10 ? '2026-12-14' : '2026-12-15'}T10:${String(i % 10).padStart(2, '0')}:00Z`,
      }), { root: r })
    }
  }
  const report = buildReport(readBeacons({ root: r }), {
    now: Date.parse('2026-12-16T00:00:00Z'),
    costs: { falsePositive: 1, falseNegative: 1, byKey: { 'input.terse': { falsePositive: 9, falseNegative: 1 }, 'format.links': { falsePositive: 1, falseNegative: 1 } } },
  })
  const a = report.find((it) => it.key === 'input.terse')
  const b = report.find((it) => it.key === 'format.links')
  assert.equal(a.costThreshold, 0.9)
  assert.equal(b.costThreshold, 0.5)
  assert.equal(a.costs.falsePositive, 9)
  assert.equal(a.decision.same, 'no')
  assert.equal(b.decision.same, 'act')
  assert.ok(Math.abs(a.expectedLoss.same.act - 9 * (1 - 2.5 / 21)) < 1e-12)
  assert.equal(typeof a.dataQueue.same, 'boolean')
})

test('DiD: treated/control до/после, разность разностей и CLI', () => {
  const r = root()
  const make = (key, spec) => {
    spec.forEach(([ts, repeat], i) => addBeacon(row({
      key, sign: 'preference', session: `s-${key}-${i}`, repeat, answer_version: 'v1', ts,
    }), { root: r }))
  }
  make('input.terse', [
    ['2026-12-14T10:00:00Z', 'none'], ['2026-12-14T10:05:00Z', 'same-session'],
    ['2026-12-14T10:10:00Z', 'none'], ['2026-12-14T10:15:00Z', 'none'],
    ['2026-12-16T10:00:00Z', 'same-session'], ['2026-12-16T10:05:00Z', 'same-session'],
    ['2026-12-16T10:10:00Z', 'same-session'], ['2026-12-16T10:15:00Z', 'none'],
  ])
  make('format.links', [
    ['2026-12-14T11:00:00Z', 'none'], ['2026-12-14T11:05:00Z', 'same-session'],
    ['2026-12-14T11:10:00Z', 'same-session'], ['2026-12-14T11:15:00Z', 'none'],
    ['2026-12-16T11:00:00Z', 'same-session'], ['2026-12-16T11:05:00Z', 'same-session'],
    ['2026-12-16T11:10:00Z', 'none'], ['2026-12-16T11:15:00Z', 'none'],
  ])
  const rows = readBeacons({ root: r })
  const res = differenceInDifferences(rows, { treated: 'input.terse', control: 'format.links', cutoff: '2026-12-15T00:00:00Z', now: Date.parse('2026-12-17T00:00:00Z') })
  assert.equal(res.treatedRates.before.returns, 1)
  assert.equal(res.treatedRates.after.returns, 3)
  assert.equal(res.controlRates.before.returns, 2)
  assert.equal(res.controlRates.after.returns, 2)
  assert.ok(Math.abs(res.did - 0.5) < 1e-12)
  assert.match(res.note, /не причинный/)
  const cli = spawnSync(process.execPath, ['scripts/beacons.mjs', 'did', '--root', r, '--treated', 'input.terse', '--control', 'format.links', '--cutoff', '2026-12-15T00:00:00Z'], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /DiD 0\.500/)
})

test('CLI report: --costs-json задаёт цену по ключу и отклоняет мусор', () => {
  const r = root()
  for (let i = 0; i < 10; i += 1) {
    addBeacon(row({ key: 'input.terse', sign: 'preference', repeat: i > 0 && i <= 2 ? 'same-session' : 'none', ts: `2026-12-14T10:${String(i).padStart(2, '0')}:00Z` }), { root: r })
  }
  const ok = spawnSync(process.execPath, ['scripts/beacons.mjs', 'report', '--root', r, '--json', '--costs-json', '{"input.terse":{"falsePositive":9,"falseNegative":1}}'], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(JSON.parse(ok.stdout)[0].costThreshold, 0.9)
  for (const bad of ['[]', 'nope', '{"input.terse":5}', '{"input.terse":{"falsePositive":"x"}}']) {
    const res = spawnSync(process.execPath, ['scripts/beacons.mjs', 'report', '--root', r, '--costs-json', bad], { encoding: 'utf8' })
    assert.equal(res.status, 2, bad)
  }
})


test('пустой ключ и валидация DiD: decision no, --sign/--treated проверяются', () => {
  const r = root()
  addBeacon(row({ status: 'observed', key: 'input.terse', sign: 'preference' }), { root: r })
  const [empty] = buildReport(readBeacons({ root: r }), { now: Date.parse('2026-12-15T00:00:00Z') })
  assert.equal(empty.decision.same, 'no')
  assert.equal(empty.candidate.same, false)
  assert.equal(empty.dataQueue.same, false)
  for (const args of [
    ['did', '--root', r, '--treated', 'input.terse', '--control', 'format.links', '--cutoff', '2026-12-15T00:00:00Z', '--sign', 'same'],
    ['did', '--root', r, '--treated', 'nope', '--control', 'format.links', '--cutoff', '2026-12-15T00:00:00Z'],
    ['did', '--root', r, '--treated', 'input.terse', '--control', 'format.links', '--cutoff', 'not-a-date'],
  ]) {
    const res = spawnSync(process.execPath, ['scripts/beacons.mjs', ...args], { encoding: 'utf8' })
    assert.equal(res.status, 2, args.join(' '))
  }
  assert.throws(() => differenceInDifferences([], { treated: 'input.terse', control: 'format.links', cutoff: '2026-12-15T00:00:00Z', sign: 'bad' }), /sign/)
})