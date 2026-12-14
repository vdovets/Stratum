// beacons — журнал «Маячков»: append-only строки наблюдений и счёт по ключам.
//
// Где живёт: `<общий корень>/var/spiral/beacons.jsonl` — общий том, вне git.
// Формат и правила — `docs/spiral/beacons.md`. Журнал — источник правды,
// отчёт — кэш; строки не переписываются. Центральная функция — `buildReport`.
//
// Безопасность: секреты в поля не попадают; строка ограничена 2 КБ; файл 600.

import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repoRoot } from './spiral-events.mjs'

export const SCHEMA_VERSION = 1
export const MAX_LINE_BYTES = 2048
export const COST_HALF_LIFE_DAYS = 90
export const DRAFT_THRESHOLDS = {
  minOpportunities: 20, minSessions: 3, minDays: 2,
  factMinRepeats: 2, costHalfLifeDays: COST_HALF_LIFE_DAYS,
  betaPriorAlpha: 0.5, betaPriorBeta: 0.5,
}
export const SIGNS = ['fact', 'preference', 'friction']
export const REPEATS = ['same-session', 'next-session', 'none']
export const STATUSES = ['observed', 'confirmed', 'dismissed', 'applied']
export const REASONS = ['not-repeat', 'wrong-axis', 'stale', 'duplicate', 'other']
export const SEVERITIES = ['P1']

/** Закрытый словарь: ключ → ось и пример. Новый ключ — правкой PR. */
export const DICTIONARY = {
  'page.right-drawer': { sign: 'fact', example: 'меню справа' },
  'subject.weather': { sign: 'fact', example: 'погода в Москве' },
  'subject.clock': { sign: 'fact', example: 'время' },
  'ambiguity.drawer-trigger': { sign: 'friction', example: 'непонятно, что открывает меню' },
  'input.terse': { sign: 'preference', example: 'покороче' },
  'format.links': { sign: 'preference', example: 'ссылки' },
  'format.images': { sign: 'preference', example: 'картинки' },
  'format.short': { sign: 'preference', example: 'кратко' },
  'repeat.same-session': { sign: 'friction', example: 'опять то же в этой сессии' },
  'repeat.next-session': { sign: 'friction', example: 'опять то же в следующей сессии' },
  'pref.no-questions': { sign: 'preference', example: 'без вопросов' },
  'friction.contradiction': { sign: 'friction', example: 'противоречие' },
}

export class BeaconError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BeaconError'
    this.exitCode = 2
  }
}

function fail(message) {
  throw new BeaconError(message)
}

function levenshtein(a, b) {
  const m = String(a).length
  const n = String(b).length
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j += 1) d[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
  }
  return d[m][n]
}

export function nearestKey(key) {
  let best = ''
  let bestDistance = Infinity
  for (const candidate of Object.keys(DICTIONARY)) {
    const distance = levenshtein(String(key), candidate)
    if (distance < bestDistance) { best = candidate; bestDistance = distance }
  }
  return best
}

export function beaconsDir(root = repoRoot()) {
  return join(resolve(root), 'var', 'spiral')
}

export function beaconsPath(root = repoRoot()) {
  return join(beaconsDir(root), 'beacons.jsonl')
}

function validDate(value, field) {
  if (typeof value !== 'string' || !value.trim() || Number.isNaN(Date.parse(value))) {
    fail(`${field}: нужна дата ISO`)
  }
  return value.trim()
}

const SECRET_VALUE = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]+PRIVATE KEY-----|Bearer\s+[A-Za-z0-9._-]{20,})/

/** Проверка и сборка строки; ошибки — BeaconError (код 2). */
export function validateBeacon(input = {}, { now = Date.now() } = {}) {
  const key = String(input.key ?? '').trim()
  if (!key) fail('add: нужен --key')
  if (!DICTIONARY[key]) fail(`неизвестный ключ «${key}»; ближайший: ${nearestKey(key)} — новый ключ только через словарь в docs/spiral/beacons.md`)
  const sign = String(input.sign ?? '').trim()
  if (!SIGNS.includes(sign)) fail(`sign: нужен один из ${SIGNS.join(' | ')}`)
  if (L_DICTIONARY_SIGN(key) !== sign) fail(`sign «${sign}» не совпадает с осью ключа «${key}» (${L_DICTIONARY_SIGN(key)})`)
  const entity = String(input.entity ?? '').trim()
  if (!entity) fail('add: нужен --entity')
  if (entity.length > 200) fail('entity: слишком длинная (>200)')
  const cost = Number(input.cost)
  if (!Number.isInteger(cost) || cost < 0 || cost > 3) fail('cost: целое 0–3')
  const exposure = input.exposure === undefined || input.exposure === ''
    ? 1 : Number(input.exposure)
  if (exposure !== 0 && exposure !== 1) fail('exposure: 0 или 1')
  const repeat = String(input.repeat ?? 'none')
  if (!REPEATS.includes(repeat)) fail(`repeat: нужен один из ${REPEATS.join(' | ')}`)
  if (repeat !== 'none' && exposure !== 1) fail('repeat same-session/next-session требует exposure: 1')
  if (exposure === 0 && repeat !== 'none') fail('exposure: 0 требует repeat: none')
  const status = String(input.status ?? 'observed')
  if (!STATUSES.includes(status)) fail(`status: нужен один из ${STATUSES.join(' | ')}`)
  const reason = input.reason === undefined || input.reason === '' ? undefined : String(input.reason)
  if (status === 'dismissed') {
    if (!REASONS.includes(reason)) fail(`dismissed требует reason: ${REASONS.join(' | ')}`)
  } else if (reason !== undefined) {
    fail('reason допустим только при status: dismissed')
  }
  const appliedAt = input.applied_at === undefined || input.applied_at === '' ? undefined : String(input.applied_at)
  if (status === 'applied') {
    if (!appliedAt) fail('applied требует --applied-at')
    validDate(appliedAt, 'applied_at')
  } else if (appliedAt !== undefined) {
    fail('applied_at допустим только при status: applied')
  }
  const severity = input.severity === undefined || input.severity === '' ? undefined : String(input.severity)
  if (severity !== undefined && !SEVERITIES.includes(severity)) fail('severity: только P1')
  const evidence = input.evidence === undefined || input.evidence === '' ? undefined : String(input.evidence)
  if (evidence !== undefined) {
    if (evidence.length > 500 || /[\r\n]/.test(evidence)) fail('evidence: одна строка до 500 символов')
    if (SECRET_VALUE.test(evidence)) fail('evidence: похоже на секрет — в журнал только ссылки')
  }
  const answerVersion = input.answer_version === undefined || input.answer_version === ''
    ? undefined : String(input.answer_version)
  if (answerVersion !== undefined && answerVersion.length > 100) fail('answer_version: слишком длинная')
  const expires = input.expires === undefined || input.expires === '' ? undefined : String(input.expires)
  if (expires !== undefined) validDate(expires, 'expires')
  const session = String(input.session || process.env.DSH_SESSION_ID || 'pid-' + process.pid).slice(0, 200)
  const ts = input.ts ? validDate(String(input.ts), 'ts') : new Date(now).toISOString()
  const row = {
    schema_version: SCHEMA_VERSION, ts, session, key, entity, sign, exposure,
    repeat, cost, status,
    ...(reason ? { reason } : {}),
    ...(appliedAt ? { applied_at: appliedAt } : {}),
    ...(severity ? { severity } : {}),
    ...(evidence ? { evidence } : {}),
    ...(answerVersion ? { answer_version: answerVersion } : {}),
    ...(expires ? { expires } : {}),
  }
  if (Buffer.byteLength(JSON.stringify(row), 'utf8') > MAX_LINE_BYTES) fail(`строка больше ${MAX_LINE_BYTES} байт`)
  return row
}

function L_DICTIONARY_SIGN(key) {
  return DICTIONARY[key].sign
}

export function addBeacon(input, { root = repoRoot(), now = Date.now() } = {}) {
  const row = validateBeacon(input, { now })
  const dir = beaconsDir(root)
  mkdirSync(dir, { recursive: true })
  const file = beaconsPath(root)
  appendFileSync(file, JSON.stringify(row) + '\n', { encoding: 'utf8', mode: 0o600 })
  try { chmodSync(file, 0o600) } catch { /* файл мог быть создан с 600 */ }
  return row
}

/** Читает журнал: битые строки и чужие объекты пропускаются. */
export function readBeacons({ root = repoRoot() } = {}) {
  const file = beaconsPath(root)
  if (!existsSync(file)) return []
  const rows = []
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let row
    try { row = JSON.parse(line) } catch { continue }
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue
    if (typeof row.key !== 'string' || typeof row.entity !== 'string' || !SIGNS.includes(row.sign)) continue
    if (typeof row.ts !== 'string' || typeof row.cost !== 'number' || !Number.isInteger(row.cost) || ![0, 1].includes(Number(row.exposure))) continue
    if (!REPEATS.includes(row.repeat || 'none') || !STATUSES.includes(row.status || 'observed')) continue
    if (row.schema_version !== undefined && row.schema_version !== 1) continue
    rows.push(row)
  }
  return rows
}

export function listBeacons({ root = repoRoot(), filters = {} } = {}) {
  let since = null
  if (filters.since) {
    since = Date.parse(validDate(String(filters.since), 'since'))
  }
  return readBeacons({ root }).filter((row) => {
    if (filters.key && row.key !== filters.key) return false
    if (filters.sign && row.sign !== filters.sign) return false
    if (filters.entity && row.entity !== filters.entity) return false
    if (since !== null && Date.parse(row.ts) < since) return false
    return true
  })
}

/** Нижняя граница 95% интервала Уилсона (z=1.96). */
export function wilsonLower(returns, n, z = 1.96) {
  if (!n || n <= 0) return 0
  const p = Math.min(1, Math.max(0, returns / n))
  const denom = 1 + (z * z) / n
  const center = p + (z * z) / (2 * n)
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)
  return Math.max(0, (center - margin) / denom)
}

function gammaLn(x) {
  const cof = [76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let y = x
  let tmp = x + 5.5
  tmp -= (x + 0.5) * Math.log(tmp)
  let ser = 1.000000000190015
  for (let j = 0; j < 6; j += 1) ser += cof[j] / ++y
  return -tmp + Math.log(2.5066282746310005 * ser / x)
}

function betacf(a, b, x) {
  const MAXIT = 200
  const EPS = 3e-7
  const FPMIN = 1e-30
  const qab = a + b
  const qap = a + 1
  const qam = a - 1
  let c = 1
  let d = 1 - (qab * x) / qap
  if (Math.abs(d) < FPMIN) d = FPMIN
  d = 1 / d
  let h = d
  for (let m = 1; m <= MAXIT; m += 1) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d
    if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c
    if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d
    h *= d * c
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d
    if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c
    if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < EPS) break
  }
  return h
}

/** Регуляризованная неполная бета-функция I_x(a,b). */
export function betaCdf(x, a, b) {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const bt = Math.exp(gammaLn(a + b) - gammaLn(a) - gammaLn(b) + a * Math.log(x) + b * Math.log(1 - x))
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a
  return 1 - (bt * betacf(b, a, 1 - x)) / b
}

export function betaQuantile(p, a, b) {
  if (p <= 0) return 0
  if (p >= 1) return 1
  let lo = 0
  let hi = 1
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2
    if (betaCdf(mid, a, b) < p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Апостериорное Beta(α0+k, β0+n-k): mean + 95%-й credible interval. */
export function betaPosterior(k, n, { alpha = 0.5, beta = 0.5 } = {}) {
  if (!Number.isFinite(n) || n < 0 || !Number.isFinite(k) || k < 0 || k > n) {
    throw new Error('betaPosterior: нужно 0 <= k <= n')
  }
  const a = alpha + k
  const b = beta + n - k
  return {
    alpha: a, beta: b, mean: a / (a + b),
    lower: betaQuantile(0.025, a, b), upper: betaQuantile(0.975, a, b),
  }
}

export function betaProbabilityAbove(threshold, alpha, beta) {
  if (threshold <= 0) return 1
  if (threshold >= 1) return 0
  return 1 - betaCdf(threshold, alpha, beta)
}

/** Cohen's kappa для двух списков категорий одинаковой длины. */
export function cohensKappa(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    throw new Error('cohensKappa: нужны два непустых списка одинаковой длины')
  }
  const n = a.length
  const countsA = new Map()
  const countsB = new Map()
  let diagonal = 0
  for (let i = 0; i < n; i += 1) {
    const ka = String(a[i])
    const kb = String(b[i])
    if (ka === kb) diagonal += 1
    countsA.set(ka, (countsA.get(ka) || 0) + 1)
    countsB.set(kb, (countsB.get(kb) || 0) + 1)
  }
  let pe = 0
  for (const [category, count] of countsA) pe += (count * (countsB.get(category) || 0)) / (n * n)
  const po = diagonal / n
  const kappa = Math.abs(1 - pe) < 1e-12 ? (po === 1 ? 1 : 0) : (po - pe) / (1 - pe)
  return { n, po, pe, kappa }
}

function costWeight(cost, ageDays, halfLife = COST_HALF_LIFE_DAYS) {
  return cost * 0.5 ** (Math.max(0, ageDays) / halfLife)
}

function costWeightFactory(halfLife = COST_HALF_LIFE_DAYS) {
  return (cost, ageDays) => costWeight(cost, ageDays, halfLife)
}
function withThreshold(stat, threshold) {
  return { ...stat, pAboveThreshold: betaProbabilityAbove(threshold, stat.alpha, stat.beta) }
}

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Эмпирический Beta-prior по ключам: method of moments (method of moments). */
export function empiricalBetaPrior(items) {
  const usable = items.filter((it) => it.n > 0)
  if (usable.length < 2) return { alpha: 0.5, beta: 0.5, mu: 0.5, nu: 1 }
  const totalN = usable.reduce((sum, it) => sum + it.n, 0)
  const mu = usable.reduce((sum, it) => sum + it.k, 0) / totalN
  if (mu <= 0 || mu >= 1) return { alpha: 0.5, beta: 0.5, mu, nu: 1 }
  let weightedVar = 0
  let within = 0
  for (const it of usable) {
    const p = it.k / it.n
    weightedVar += (it.n * (p - mu) * (p - mu)) / totalN
    within += (p * (1 - p)) / totalN
  }
  const tau2 = Math.max(0, weightedVar - within)
  if (tau2 < 1e-9) return { alpha: mu * 100, beta: (1 - mu) * 100, mu, nu: 100 }
  const nu = Math.min(100, Math.max(2, (mu * (1 - mu)) / tau2 - 1))
  return { alpha: mu * nu, beta: (1 - mu) * nu, mu, nu }
}

function clusterDesignEffect(clusters, field) {
  const n = clusters.reduce((sum, c) => sum + c.n, 0)
  const k = clusters.reduce((sum, c) => sum + c[field], 0)
  if (clusters.length < 2 || n === 0) return 1
  const p = k / n
  if (p <= 0 || p >= 1) return 1
  let variance = 0
  for (const c of clusters) {
    const diff = (c[field] / c.n) - p
    variance += (c.n * c.n * diff * diff) / (n * n)
  }
  variance *= clusters.length / (clusters.length - 1)
  const binomial = (p * (1 - p)) / n
  const deff = binomial > 0 ? variance / binomial : 1
  return Math.max(0, deff)
}

function clusterBootstrapCI(clusters, field, seed = 17, iterations = 400) {
  if (clusters.length < 2) return null
  const rand = seededRandom(seed)
  const values = []
  for (let i = 0; i < iterations; i += 1) {
    let n = 0
    let k = 0
    for (let j = 0; j < clusters.length; j += 1) {
      const c = clusters[Math.floor(rand() * clusters.length)]
      n += c.n
      k += c[field]
    }
    values.push(n ? k / n : 0)
  }
  values.sort((a, b) => a - b)
  const at = (q) => values[Math.min(values.length - 1, Math.floor(q * values.length))]
  return { lower: at(0.025), upper: at(0.975) }
}

/**
 * Кластерная оценка разности разностей: treated/control, окно до/после cutoff.
 * Не причинный вывод; проверка параллельных трендов остаётся на человеке.
 */
export function differenceInDifferences(rows, { treated, control, cutoff, sign = 'same-session', now = Date.now() } = {}) {
  if (!['same-session', 'next-session'].includes(sign)) throw new Error('DiD: sign — same-session или next-session')
  if (!DICTIONARY[treated] || !DICTIONARY[control]) throw new Error('DiD: treated/control должны быть ключами словаря')
  if (!treated || !control || treated === control) throw new Error('DiD: нужны разные treated и control')
  const latestApplied = rows.filter((r) => r.key === treated && r.applied_at)
    .sort((a, b) => Date.parse(a.applied_at) - Date.parse(b.applied_at)).pop()?.applied_at
  const cut = cutoff || latestApplied
  if (!cut) throw new Error('DiD: нужен cutoff или applied_at у treated')
  const cutMs = Date.parse(cut)
  if (Number.isNaN(cutMs)) throw new Error('DiD: cutoff не распознан как дата ISO')
  const rateFor = (key) => {
    const sorted = [...rows].filter((r) => r.key === key).sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0))
    const last = new Map()
    const before = { opportunities: 0, returns: 0 }
    const after = { opportunities: 0, returns: 0 }
    for (const row of sorted) {
      const status = STATUSES.includes(row.status) ? row.status : 'observed'
      const exp = Number(row.exposure)
      const repeat = REPEATS.includes(row.repeat) ? row.repeat : 'none'
      const expired = Boolean(row.expires) && Date.parse(row.expires) < now
      const entityKey = `${key}\u0000${row.entity}`
      const previous = last.get(entityKey)
      const sameVersion = String(row.answer_version ?? '') === String(previous ?? '')
      const matches = last.has(entityKey) && sameVersion
      const eligible = status === 'confirmed' && exp === 1 && row.severity !== 'P1' && !expired && (!last.has(entityKey) || sameVersion)
      if (eligible) {
        const bucket = (Date.parse(row.ts) || 0) <= cutMs ? before : after
        bucket.opportunities += 1
        if (matches && repeat === sign) bucket.returns += 1
      }
      if (status !== 'applied') last.set(entityKey, row.answer_version)
    }
    const r = (b) => (b.opportunities ? b.returns / b.opportunities : 0)
    return { before, after, rateBefore: r(before), rateAfter: r(after) }
  }
  const t = rateFor(treated)
  const c = rateFor(control)
  const did = (t.rateAfter - t.rateBefore) - (c.rateAfter - c.rateBefore)
  return {
    treated, control, sign, cutoff: cut, treatedRates: t, controlRates: c, did,
    note: 'не причинный вывод; параллельные тренды не проверены',
  }
}

/**
 * Счёт по ключам. В долю порога входят только confirmed + exposure=1, без P1
 * и истёкшего expires; возврат засчитывается только при совпадении answer_version
 * с предыдущей строкой того же ключа/сущности. Никаких авто-действий.
 */
export function buildReport(rows, { now = Date.now(), thresholds = DRAFT_THRESHOLDS, costs = {} } = {}) {
  const costValue = (value, name) => {
    const n = value === undefined ? 1 : Number(value)
    if (!Number.isFinite(n) || n < 0) throw new Error(`buildReport: ${name} — конечное число >= 0`)
    return n
  }
  const cFP = costValue(costs.falsePositive, 'falsePositive')
  const cFN = costValue(costs.falseNegative, 'falseNegative')
  const ordered = [...rows].sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0))
  const lastVersion = new Map()
  const groups = new Map()
  for (const row of ordered) {
    const key = row.key
    if (!groups.has(key)) {
      groups.set(key, {
        key, opportunities: 0, returns: { same: 0, next: 0 }, observed: 0, confirmed: 0,
        dismissed: 0, applied: 0, costRaw: 0, costWeighted: 0,
        appliedDates: [], returnTimes: { same: [], next: [] },
        eligibleTimes: [], weightSum: 0, weightSq: 0,
        sessions: new Set(), days: new Set(), clusters: new Map(),
      })
    }
    const g = groups.get(key)
    const status = STATUSES.includes(row.status) ? row.status : 'observed'
    const exposure = Number(row.exposure)
    const repeat = REPEATS.includes(row.repeat) ? row.repeat : 'none'
    const expired = Boolean(row.expires) && Date.parse(row.expires) < now
    const entityKey = `${key}\u0000${row.entity}`
    const previous = lastVersion.get(entityKey)
    const sameVersion = String(row.answer_version ?? '') === String(previous ?? '')
    const matchesPrevious = lastVersion.has(entityKey) && sameVersion
    const sameVersionAsPrevious = !lastVersion.has(entityKey) || sameVersion
    const eligible = status === 'confirmed' && exposure === 1 && row.severity !== 'P1' && !expired && sameVersionAsPrevious
    if (eligible) {
      g.opportunities += 1
      if (row.session) g.sessions.add(row.session)
      if (row.ts) g.days.add(String(row.ts).slice(0, 10))
      const cost = Number(row.cost) || 0
      const ageDays = Math.max(0, (now - (Date.parse(row.ts) || now)) / 86400000)
      g.costRaw += cost
      g.costWeighted += costWeightFactory(thresholds.costHalfLifeDays)(cost, ageDays)
      const ageWeight = 0.5 ** (ageDays / thresholds.costHalfLifeDays)
      const clusterKey = row.session || '—'
      const cluster = g.clusters.get(clusterKey) || { n: 0, same: 0, next: 0 }
      cluster.n += 1
      if (matchesPrevious && repeat === 'same-session') cluster.same += 1
      if (matchesPrevious && repeat === 'next-session') cluster.next += 1
      g.clusters.set(clusterKey, cluster)
      g.weightSum += ageWeight
      g.weightSq += ageWeight * ageWeight
      g.eligibleTimes.push(row.ts)
      if (matchesPrevious && repeat === 'same-session') { g.returns.same += 1; g.returnTimes.same.push(row.ts) }
      if (matchesPrevious && repeat === 'next-session') { g.returns.next += 1; g.returnTimes.next.push(row.ts) }
    }
    if (status === 'observed') g.observed += 1
    if (status === 'dismissed') g.dismissed += 1
    if (status === 'confirmed') g.confirmed += 1
    if (status === 'applied') { g.applied += 1; if (row.applied_at) g.appliedDates.push(row.applied_at) }
    if (status !== 'applied') lastVersion.set(entityKey, row.answer_version)
  }
  const groupList = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key))
  const priorSame = empiricalBetaPrior(groupList.map((g) => ({ key: g.key, n: g.opportunities, k: g.returns.same })))
  const priorNext = empiricalBetaPrior(groupList.map((g) => ({ key: g.key, n: g.opportunities, k: g.returns.next })))
  return groupList.map((g) => {
    const shareSame = g.opportunities ? g.returns.same / g.opportunities : 0
    const shareNext = g.opportunities ? g.returns.next / g.opportunities : 0
    const wilsonSame = wilsonLower(g.returns.same, g.opportunities)
    const wilsonNext = wilsonLower(g.returns.next, g.opportunities)
    const base = g.opportunities >= thresholds.minOpportunities && g.sessions.size >= thresholds.minSessions && g.days.size >= thresholds.minDays
    const factEnough = DICTIONARY[g.key]?.sign !== 'fact' || (g.returns.same + g.returns.next) >= thresholds.factMinRepeats
    const dismissalDenom = g.confirmed + g.dismissed
    const appliedAt = [...g.appliedDates].sort((a, b) => Date.parse(a) - Date.parse(b))
    const latestApplied = appliedAt.length ? appliedAt[appliedAt.length - 1] : null
    const splitByDate = (times) => {
      const before = times.filter((ts) => Date.parse(ts) <= Date.parse(latestApplied)).length
      return { before, after: times.length - before }
    }
    const effect = latestApplied
      ? {
        since: latestApplied,
        opportunities: splitByDate(g.eligibleTimes),
        same: splitByDate(g.returnTimes.same),
        next: splitByDate(g.returnTimes.next),
        note: 'не причинный вывод: до/после',
      }
      : null
    const rawKeyCosts = costs.byKey && typeof costs.byKey === 'object' && !Array.isArray(costs.byKey) ? costs.byKey[g.key] : undefined
    if (rawKeyCosts !== undefined && (rawKeyCosts === null || typeof rawKeyCosts !== 'object' || Array.isArray(rawKeyCosts))) throw new Error(`buildReport: byKey.${g.key} — нужен объект с falsePositive/falseNegative`)
    const keyCosts = rawKeyCosts || {}
    const kFP = costValue(keyCosts.falsePositive ?? cFP, `byKey.${g.key}.falsePositive`)
    const kFN = costValue(keyCosts.falseNegative ?? cFN, `byKey.${g.key}.falseNegative`)
    const costThreshold = kFP + kFN > 0 ? kFP / (kFP + kFN) : 0.5
    const betaSame = withThreshold(betaPosterior(g.returns.same, g.opportunities, {
      alpha: thresholds.betaPriorAlpha, beta: thresholds.betaPriorBeta,
    }), costThreshold)
    const betaNext = withThreshold(betaPosterior(g.returns.next, g.opportunities, {
      alpha: thresholds.betaPriorAlpha, beta: thresholds.betaPriorBeta,
    }), costThreshold)
    const hierarchicalSame = withThreshold(betaPosterior(g.returns.same, g.opportunities, {
      alpha: priorSame.alpha, beta: priorSame.beta,
    }), costThreshold)
    const hierarchicalNext = withThreshold(betaPosterior(g.returns.next, g.opportunities, {
      alpha: priorNext.alpha, beta: priorNext.beta,
    }), costThreshold)
    const expectedLoss = {
      same: { act: kFP * (1 - betaSame.mean), noAct: kFN * betaSame.mean },
      next: { act: kFP * (1 - betaNext.mean), noAct: kFN * betaNext.mean },
    }
    const decision = {
      same: base && factEnough && betaSame.mean >= costThreshold ? 'act' : 'no',
      next: base && factEnough && betaNext.mean >= costThreshold ? 'act' : 'no',
    }
    const dataQueue = {
      same: base && factEnough && betaSame.pAboveThreshold > 0.2 && betaSame.pAboveThreshold < 0.8,
      next: base && factEnough && betaNext.pAboveThreshold > 0.2 && betaNext.pAboveThreshold < 0.8,
    }
    const clusters = [...g.clusters.values()]
    const designEffect = {
      same: clusterDesignEffect(clusters, 'same'),
      next: clusterDesignEffect(clusters, 'next'),
    }
    const clusterBootstrap = {
      same: clusterBootstrapCI(clusters, 'same', 17),
      next: clusterBootstrapCI(clusters, 'next', 19),
    }
    return {
      key: g.key, opportunities: g.opportunities,
      returns: g.returns, shares: { same: shareSame, next: shareNext },
      wilson: { same: wilsonSame, next: wilsonNext },
      beta: { same: betaSame, next: betaNext },
      hierarchical: { same: hierarchicalSame, next: hierarchicalNext },
      prior: {
        same: { alpha: priorSame.alpha, beta: priorSame.beta },
        next: { alpha: priorNext.alpha, beta: priorNext.beta },
      },
      costThreshold, costs: { falsePositive: kFP, falseNegative: kFN },
      expectedLoss, decision, dataQueue,
      nEff: g.weightSq ? (g.weightSum * g.weightSum) / g.weightSq : 0,
      sessions: g.sessions.size, days: g.days.size,
      clusters: clusters.length, designEffect, clusterBootstrap,
      observed: g.observed, confirmed: g.confirmed, dismissed: g.dismissed, applied: g.applied,
      appliedAt, effect,
      dismissalShare: dismissalDenom ? g.dismissed / dismissalDenom : 0,
      costRaw: g.costRaw, costWeighted: g.costWeighted,
      candidate: {
        same: base && factEnough && betaSame.mean >= costThreshold,
        next: base && factEnough && betaNext.mean >= costThreshold,
      },
      draft: true,
    }
  })
}
