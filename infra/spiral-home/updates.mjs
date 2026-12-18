/**
 * Журнал изменений и подготовка к обновлению DSH.
 * Только локальные файлы; сеть — отдельным скриптом scripts/dsh-update-news.mjs.
 * Обновление прод-контура здесь не запускается: вкладка готовит и проверяет.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function text(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max)
}

/** История выкладок и откатов: журнал операций + карточки docs/history. */
export function historySnapshot(root, now = Date.now()) {
  const ops = []
  try {
    const lines = readFileSync(join(root, 'var', 'ops-journal.log'), 'utf8').trim().split('\n')
    for (const line of lines.slice(-80)) {
      if (!line) continue
      const [at, status, name] = line.split('\t')
      if (!at) continue
      ops.push({
        at,
        status: String(status || ''),
        name: String(name || ''),
        rollback: /rollback|fail/i.test(String(status || '')),
      })
    }
  } catch { /* журнала нет */ }
  const files = []
  try {
    const dir = join(root, 'docs', 'history')
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      const path = join(dir, name)
      let mtime = 0
      try { mtime = statSync(path).mtimeMs } catch { /* пропуск */ }
      let title = name.replace(/\.md$/, '')
      try {
        const first = readFileSync(path, 'utf8').split('\n').find((l) => l.trim())
        if (first && first.startsWith('#')) title = first.replace(/^#+\s*/, '')
      } catch { /* заголовок необязателен */ }
      const m = name.match(/^(\d{4}-\d{2}-\d{2})/)
      files.push({
        name,
        title: text(title, 160),
        date: m ? m[1] : new Date(mtime || now).toISOString().slice(0, 10),
        updatedAt: new Date(mtime || now).toISOString(),
      })
    }
    files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  } catch { /* каталога нет */ }
  return { ops: ops.reverse().slice(0, 30), files: files.slice(0, 30), at: new Date(now).toISOString() }
}

function parseVersion(value) {
  const m = String(value || '').trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

function cmp(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  }
  return 0
}

/** Простая проверка диапазона semver: ^, >=, <=, >, <, точная версия, ||. */
export function satisfies(version, range) {
  const v = parseVersion(version)
  if (!v) return null
  const parts = String(range || '').split('||').map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return null
  for (const part of parts) {
    let ok = true
    for (const token of part.split(/\s+/)) {
      if (!token) continue
      const op = (token.match(/^(>=|<=|>|<|\^|=)?/) || [])[1] || ''
      const raw = token.slice(op.length).replace(/^v/, '')
      const w = token.slice(op.length)
      if (w === '*' || w === 'x') continue
      const majorOnly = raw.match(/^(\d+)(?:\.x)?$/)
      if (majorOnly && op === '^') {
        const base = [Number(majorOnly[1]), 0, 0]
        if (cmp(v, base) < 0 || v[0] !== base[0]) ok = false
        continue
      }
      const target = parseVersion(raw)
      if (!target) { ok = null; break }
      if (op === '^') {
        const upper = target[0] > 0 ? [target[0] + 1, 0, 0] : target[1] > 0 ? [0, target[1] + 1, 0] : [0, 0, target[2] + 1]
        if (cmp(v, target) < 0 || cmp(v, upper) >= 0) ok = false
      } else if (op === '>=') { if (cmp(v, target) < 0) ok = false }
      else if (op === '<=') { if (cmp(v, target) > 0) ok = false }
      else if (op === '>') { if (cmp(v, target) <= 0) ok = false }
      else if (op === '<') { if (cmp(v, target) >= 0) ok = false }
      else if (cmp(v, target) !== 0) ok = false
    }
    if (ok === true) return true
    if (ok === null) return null
  }
  return false
}

function dshInstall() {
  const candidates = [
    process.env.DSH_ROOT && join(process.env.DSH_ROOT, 'package.json'),
    '/usr/local/lib/node_modules/@deepseek-ai/dsh/package.json',
  ].filter(Boolean)
  for (const p of candidates) {
    const pkg = readJson(p)
    if (pkg && pkg.name) return pkg
  }
  return null
}

/** Плагины контура с ограничениями на пакеты ядра DSH. */
export function pluginCaps(root, target) {
  const out = []
  let names = []
  try { names = readdirSync(join(root, 'infra')).sort() } catch { return out }
  for (const dir of names) {
    const pkg = readJson(join(root, 'infra', dir, 'package.json'))
    if (!pkg || typeof pkg.name !== 'string') continue
    for (const field of ['dependencies', 'peerDependencies']) {
      const deps = pkg[field]
      if (!deps || typeof deps !== 'object') continue
      for (const [dep, range] of Object.entries(deps)) {
        if (!dep.startsWith('@deepseek-ai/')) continue
        const hasCap = /[<]/.test(String(range)) || /\^/.test(String(range))
        if (!hasCap) continue
        const ok = target ? satisfies(target, String(range)) : null
        out.push({ plugin: pkg.name, dir, field, dep, range: String(range), target: target || '', blocks: ok === false })
      }
    }
    const inject = pkg?.dsh?.client?.inject
    if (Array.isArray(inject)) {
      for (const dep of inject) {
        if (typeof dep !== 'string' || !dep.startsWith('@deepseek-ai/')) continue
        out.push({ plugin: pkg.name, dir, field: 'dsh.client.inject', dep, range: '', target: target || '', blocks: false, unknown: true })
      }
    }
  }
  return out
}

function localDocs(root) {
  const rows = []
  const candidates = [
    ['docs/dsh-upgrade-0.3.md', 'Что известно об обновлении 0.3'],
    ['docs/dsh-upstream/README.md', 'Upstream DSH: заметки и патчи'],
  ]
  for (const [rel, fallback] of candidates) {
    try {
      const body = readFileSync(join(root, rel), 'utf8')
      const title = (body.split('\n').find((l) => l.startsWith('# ')) || fallback).replace(/^#\s*/, '')
      const lines = body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('|') && !l.startsWith('```'))
      rows.push({ file: rel, title: text(title, 140), excerpt: text(lines.slice(0, 2).join(' '), 360) })
    } catch { /* документа нет */ }
  }
  return rows
}

export function readUpdateNews(root) {
  const raw = readJson(join(root, 'var', 'spiral', 'updates.json'))
  if (!raw || typeof raw !== 'object') return null
  return {
    fetchedAt: raw.fetchedAt || '',
    latest: raw.latest || '',
    next: raw.next || '',
    tags: raw.tags || {},
    versions: Array.isArray(raw.versions) ? raw.versions.slice(0, 12).map((v) => ({ version: String(v.version || ''), time: String(v.time || '') })) : [],
    source: raw.source || 'npm registry @deepseek-ai/dsh',
    error: raw.error || '',
  }
}

function lastGate(root) {
  const raw = readJson(join(root, 'var', 'one-gate-last.json'))
  if (!raw || !raw.result) return null
  return { at: String(raw.at || ''), ok: Boolean(raw.result.ok), passed: Number(raw.result.passed) || 0, total: Number(raw.result.total) || 0 }
}

/** Снимок готовности к обновлению DSH: версия, новости, совместимость, проверки. */
export function updatesSnapshot(root, now = Date.now()) {
  const pkg = dshInstall()
  const current = pkg ? { version: String(pkg.version || ''), node: String(pkg.engines?.node || '') } : null
  const news = readUpdateNews(root)
  const target = news && (news.latest || news.next) ? String(news.latest || news.next) : ''
  const caps = pluginCaps(root, target)
  const blocked = caps.filter((c) => c.blocks)
  const semverCaps = caps.filter((c) => !c.unknown)
  const injectCaps = caps.filter((c) => c.unknown)
  const nodeVersion = process.version
  const nodeOk = current && current.node ? satisfies(nodeVersion, current.node) : null
  const gate = lastGate(root)
  const checks = [
    { id: 'dsh-version', label: 'Установленный DSH найден', ok: Boolean(current && current.version), detail: current ? `сейчас ${current.version}${target ? ` · доступно ${target}` : ''}` : 'package.json DSH не найден' },
    { id: 'node', label: 'Node.js подходит для DSH', ok: nodeOk !== false && Boolean(current?.node), detail: current?.node ? `${nodeVersion} · требуется ${current.node}` : 'требование не указано' },
    { id: 'plugins', label: 'Плагины совместимы с целью', ok: Boolean(target) && blocked.length === 0 && semverCaps.length > 0, detail: target ? `${semverCaps.length} semver-ограничений, ${injectCaps.length} inject-зависимостей, блокируют ${blocked.length}${semverCaps.length ? '' : ' · совместимость не подтверждена (нет semver-ограничений)'}` : `${semverCaps.length} semver, ${injectCaps.length} inject (цель ещё не известна)` },
    { id: 'one-gate', label: 'Проверки системы зелёные', ok: Boolean(gate && gate.ok), detail: gate ? `${gate.passed}/${gate.total} · ${gate.at}` : 'one-gate ещё не запускался' },
  ]
  const currentV = parseVersion(current?.version)
  const targetV = parseVersion(target)
  const newer = Boolean(currentV && targetV && cmp(targetV, currentV) > 0)
  const ready = checks.every((c) => c.ok) && Boolean(target) && Boolean(current) && newer
  const prepared = readJson(join(root, 'var', 'spiral', 'updates-prepared.json'))
  const request = readJson(join(root, 'var', 'spiral', 'updates-request.json'))
  const preparedMatches = Boolean(prepared && prepared.ok === true && prepared.target === target && prepared.current === (current ? current.version : ''))
  return {
    ok: true,
    generatedAt: new Date(now).toISOString(),
    current,
    target,
    news,
    docs: localDocs(root),
    caps: caps.slice(0, 20),
    checks,
    ready,
    prepared: prepared || null,
    canUpdate: Boolean(preparedMatches && ready),
    request: request || null,
    command: 'node scripts/dsh-update-news.mjs (новости), node scripts/one-gate.mjs (проверки); обновление ядра — скриптом на хосте после подтверждения владельца',
  }
}

export function prepareUpdates(root, now = new Date()) {
  const snap = updatesSnapshot(root, now.getTime())
  const record = {
    at: now.toISOString(),
    ok: snap.ready,
    target: snap.target,
    current: snap.current ? snap.current.version : '',
    checks: snap.checks,
  }
  const path = join(root, 'var', 'spiral', 'updates-prepared.json')
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n')
  return { ...updatesSnapshot(root, now.getTime()), prepared: record }
}

export function requestUpdate(root, now = new Date()) {
  const snap = updatesSnapshot(root, now.getTime())
  if (!snap.canUpdate) {
    const err = new Error('prepare-first')
    err.status = 409
    throw err
  }
  if (!existsSync(join(root, 'var', 'spiral'))) mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
  const record = {
    at: now.toISOString(),
    target: snap.target,
    current: snap.current.version,
    status: 'запрошено',
    note: 'Обновление DSH выполняется на хосте скриптом/Portainer после подтверждения владельца; вкладка только готовит и фиксирует готовность.',
  }
  const path = join(root, 'var', 'spiral', 'updates-request.json')
  writeFileSync(path, JSON.stringify(record, null, 2) + '\n')
  return { ...snap, request: record }
}
