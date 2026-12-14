#!/usr/bin/env node
/**
 * @file infra/dsh-laptop/check.mjs
 * @role Проверки локального полигона T490: DSH жив, профиль полон, Ollama
 *       отвечает, теги настроены, подтверждения пишутся, preflight прогнан.
 * @exports REQUIRED, parseArgs, profileFromManifest, dshFromStatus, ollamaFromTags,
 *          summarizeAudit, parsePreflightLog, collect, formatReport, main
 *
 * Зачем отдельный скрипт, а не `curl` в чате: одинаковый набор проверок нужен
 * и человеку (вывод), и локальному порталу (`/health`), и будущему второму
 * контуру. Порог готовности назван в одном месте — здесь.
 *
 * Сеть только к loopback и к Ollama; значений секретов не читает и не печатает.
 *
 * Использование:
 *   node check.mjs                       # человеку: строки и итог
 *   node check.mjs --json                # порталу: {ok, checks:[…]}
 *   node check.mjs --run-preflight       # плюс один прогон scripts/preflight.sh
 *   node check.mjs --home ~/.dsh --profile laptop --repo ~/dsh/repo
 *
 * Код возврата: 0 — все проверки зелёные, 1 — есть красная, 2 — аргументы.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Плагины полигона: каталог в infra/ → имя пакета в профиле. */
export const REQUIRED = [
  ['dsh-control', '@stratum/control'],
  ['dsh-tags', '@stratum/tags'],
  ['dsh-push', '@stratum/push'],
  ['dsh-pwa', '@stratum/pwa-brand'],
  ['dsh-reconnect', '@stratum/reconnect'],
  ['dsh-stratum-mcp', '@stratum/dsh-stratum-mcp'],
  ['dsh-plane-mcp', '@stratum/dsh-plane-mcp'],
]

export const HOME = os.homedir()

/** Разбор аргументов: значения по умолчанию рассчитаны на установку setup.sh. */
export function parseArgs(argv = process.argv.slice(2)) {
  const opts = {
    home: process.env.DSH_HOME || path.join(HOME, '.dsh'),
    profile: process.env.DSH_LAPTOP_PROFILE || 'laptop',
    repo: process.env.DSH_LAPTOP_REPO || path.join(HOME, 'dsh', 'repo'),
    dsh: process.env.DSH_WEB_URL || 'http://127.0.0.1:3080',
    ollama: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
    audit: process.env.DSH_LAPTOP_AUDIT || path.join(HOME, 'dsh', 'audit'),
    log: process.env.DSH_LAPTOP_PREFLIGHT_LOG || path.join(HOME, 'dsh', 'preflight.log'),
    json: false,
    runPreflight: false,
    timeoutMs: 2500,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`у ${arg} нет значения`)
      return v
    }
    if (arg === '--home') opts.home = value()
    else if (arg === '--profile') opts.profile = value()
    else if (arg === '--repo') opts.repo = value()
    else if (arg === '--dsh') opts.dsh = value()
    else if (arg === '--ollama') opts.ollama = value()
    else if (arg === '--audit') opts.audit = value()
    else if (arg === '--log') opts.log = value()
    else if (arg === '--timeout') opts.timeoutMs = Number(value()) * 1000
    else if (arg === '--json') opts.json = true
    else if (arg === '--run-preflight') opts.runPreflight = true
    else throw new Error(`неизвестный аргумент: ${arg}`)
  }
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs <= 0) throw new Error('--timeout: нужно число секунд')
  return opts
}

/** Профиль: какие бандлы записаны и каких из семи нет. Чистая функция. */
/** Число загружаемых строк полигона в выводе `dsh --profile … --dump-config`. */
export function polygonRows(dump) {
  const m = String(dump || '').match(/^- id: (?:stratum-(?:control|tags|push|pwa-brand|reconnect|mcp)|plane-mcp)\s*$/gm)
  return m ? m.length : 0
}

export function profileFromManifest(manifest, required = REQUIRED) {
  const bundles = Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : []
  const names = required.map(([, name]) => name)
  const missing = names.filter((name) => !bundles.includes(name))
  return { bundles, missing, ok: missing.length === 0, total: names.length }
}

/** DSH жив, если веб-сервер отвечает своим обычным кодом (401 — тоже жив: нужен вход). */
export function dshFromStatus(status) {
  const alive = status === 200 || status === 302 || status === 401 || status === 403
  return { status, ok: alive }
}

/** Ollama: bge-m3 на месте и есть хотя бы одна разговорная модель (клерк 4B). */
export function ollamaFromTags(payload) {
  const models = (Array.isArray(payload?.models) ? payload.models : [])
    .map((m) => String(m?.name || m?.model || ''))
    .filter(Boolean)
  const hasBge = models.some((name) => /bge[-_:]?m3/i.test(name))
  const clerk = models.filter((name) => /\b[1-4]b\b/i.test(name) && !/bge|embed/i.test(name))
  return {
    ok: hasBge && clerk.length > 0,
    hasBge,
    clerk,
    models: models.slice(0, 12),
  }
}

/** Аудит подтверждений: последний `plugin-ready` и сколько событий решений записано. */
export function summarizeAudit(files) {
  const events = []
  for (const file of files) {
    for (const line of String(file.text || '').split('\n')) {
      if (!line.trim()) continue
      try {
        events.push(JSON.parse(line))
      } catch {
        // битая строка — не повод считать аудит живым; просто пропускаем
      }
    }
  }
  const ready = events.filter((e) => e?.kind === 'plugin-ready').pop() || null
  const decisionKinds = /^(irreversible|protected|approval|mode-|subagent|idle-revert|secret-redacted|call-budget)/
  const decisions = events.filter((e) => decisionKinds.test(String(e?.kind || '')))
  return {
    ok: Boolean(ready),
    readyAt: ready?.ts || '',
    version: ready?.version || '',
    events: events.length,
    decisions: decisions.length,
    lastKind: events.length ? String(events[events.length - 1]?.kind || '') : '',
  }
}

/** Последний прогон preflight по сохранённому логу. */
export function parsePreflightLog(text) {
  const body = String(text || '')
  const lines = body.split('\n').filter(Boolean)
  const last = lines.length ? lines[lines.length - 1] : ''
  const failed = /есть нарушения|НАРУШЕНО/i.test(body)
  // Свой лог начинается с команды, чужой — с «== дерево»: принимаем оба.
  const ran = /\$ bash scripts\/preflight\.sh/.test(body) || /== дерево/.test(body)
  return { ran, ok: ran && !failed, last }
}

/** Сколько секунд назад изменён файл (для «свежести»). */
function ageHours(file) {
  try {
    return (Date.now() - fs.statSync(file).mtimeMs) / 3_600_000
  } catch {
    return null
  }
}

async function probe(url, timeoutMs) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' })
    return { status: res.status, text: await res.text().catch(() => '') }
  } catch (error) {
    return { error: String(error?.message || error) }
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function readAuditFiles(dir) {
  try {
    const names = fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort()
    return names.slice(-2).map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') }))
  } catch {
    return []
  }
}

/** Все проверки одним списком: портал рисует из него, человек читает то же самое. */
export async function collect(opts) {
  const checks = []

  const dsh = await probe(`${opts.dsh.replace(/\/+$/, '')}/`, opts.timeoutMs)
  checks.push({
    id: 'dsh',
    title: 'DSH',
    ...(dsh.error ? { ok: false, detail: `нет ответа: ${opts.dsh} (${dsh.error})` } : { ...dshFromStatus(dsh.status), detail: `HTTP ${dsh.status} — жив${dsh.status === 401 ? ', нужен вход' : ''}` }),
    hint: 'запуск: dsh --profile ' + opts.profile,
  })

  const manifestFile = path.join(opts.home, 'profiles', opts.profile, 'package.json')
  const manifest = readJson(manifestFile)
  const profile = manifest ? profileFromManifest(manifest) : { ok: false, missing: REQUIRED.map(([, n]) => n), total: REQUIRED.length, bundles: [] }
  const dump = spawnSync('dsh', ['--profile', opts.profile, '--dump-config'], { env: { ...process.env, DSH_HOME: opts.home }, encoding: 'utf8', timeout: 15000 })
  const rows = dump.error || dump.status !== 0 ? null : polygonRows(dump.stdout)
  const rowsOk = rows === null || rows === REQUIRED.length
  checks.push({
    id: 'profile',
    title: 'Профиль',
    ok: profile.ok && rowsOk,
    detail: manifest ? `${profile.total - profile.missing.length}/${profile.total} плагинов${profile.missing.length ? '; нет: ' + profile.missing.join(', ') : ''}${rows === null ? '' : `; строк в --dump-config: ${rows}`}` : `нет манифеста ${manifestFile}`,
    hint: 'установка: bash infra/dsh-laptop/setup.sh',
  })

  const tags = await probe(`${opts.ollama.replace(/\/+$/, '')}/api/tags`, opts.timeoutMs)
  if (tags.error) {
    checks.push({ id: 'ollama', title: 'Ollama', ok: false, detail: `нет ответа: ${opts.ollama} (${tags.error})`, hint: 'Windows: OLLAMA_HOST=<IP vEthernet (WSL)>:11434, не 0.0.0.0 в LAN' })
  } else {
    let payload = null
    try {
      payload = JSON.parse(tags.text)
    } catch {
      payload = null
    }
    const summary = ollamaFromTags(payload)
    checks.push({
      id: 'ollama',
      title: 'Ollama',
      ok: summary.ok,
      detail: payload ? `${summary.models.length} моделей, bge-m3 ${summary.hasBge ? 'есть' : 'нет'}${summary.clerk.length ? ', клерк: ' + summary.clerk.slice(0, 3).join(', ') : ''}` : 'ответ не JSON',
      hint: 'ollama list — ожидаются bge-m3 и 4B-модель',
    })
  }

  const hasTags = profile.bundles?.includes('@stratum/tags')
  checks.push({
    id: 'tags',
    title: 'Теги',
    ok: Boolean(hasTags),
    detail: hasTags ? 'плагин в профиле; без моста окно покажет ошибку связи, запись выключена' : 'плагина нет в профиле',
    hint: 'в вебе: кнопка 🏷 в шапке сессии',
  })

  const audit = readAuditFiles(opts.audit)
  const auditSummary = summarizeAudit(audit)
  checks.push({
    id: 'approvals',
    title: 'Подтверждения',
    ok: auditSummary.ok,
    detail: auditSummary.ok
      ? `аудит свежий, plugin-ready ${auditSummary.version || '(версия не указана)'}${auditSummary.decisions ? `, событий решений ${auditSummary.decisions}` : ''}`
      : `нет plugin-ready в ${opts.audit} — плагин не писал аудит`,
    hint: 'живая проверка: попросить агента прочитать профиль DSH — должна появиться карточка',
  })

  const preflightText = (() => {
    try {
      return fs.readFileSync(opts.log, 'utf8')
    } catch {
      return ''
    }
  })()
  const preflight = parsePreflightLog(preflightText)
  const hours = ageHours(opts.log)
  checks.push({
    id: 'preflight',
    title: 'Preflight',
    ok: preflight.ok,
    detail: preflight.ran
      ? `${preflight.ok ? 'без нарушений' : 'есть нарушения'}${hours !== null ? `, ${hours < 1 ? 'только что' : Math.round(hours) + ' ч назад'}` : ''}`
      : 'прогона нет',
    hint: 'node infra/dsh-laptop/check.mjs --run-preflight',
  })

  return checks
}

/** Человеческий отчёт: строки и итог, без таблиц и без значений секретов. */
export function formatReport(checks) {
  const lines = checks.map((c) => `  ${c.ok ? '✔' : '✖'} ${c.title.padEnd(13)} ${c.detail}`)
  const pass = checks.filter((c) => c.ok).length
  lines.push('', `итог: ${pass} из ${checks.length}${pass === checks.length ? ' — полигон готов' : ''}`)
  for (const c of checks.filter((x) => !x.ok)) lines.push(`  далее: ${c.title} — ${c.hint}`)
  return lines.join('\n')
}

/** Один прогон preflight: код возврата и хвост в лог, чтобы его прочитал портал. */
export function runPreflight(opts) {
  const dir = path.dirname(opts.log)
  fs.mkdirSync(dir, { recursive: true })
  // Не «есть нарушения», а честная причина: иначе красный preflight врёт без строки.
  if (!fs.existsSync(path.join(opts.repo, 'scripts', 'preflight.sh'))) {
    const text = `$ bash scripts/preflight.sh\nнет scripts/preflight.sh в ${opts.repo} — укажите --repo <путь к клону>\nитог: есть нарушения`
    fs.writeFileSync(opts.log, text)
    return { code: 1, ok: false, reason: `нет клона: ${opts.repo}` }
  }
  // Без `--quiet`: в лог попадёт причина нарушения, а не только код.
  const res = spawnSync('bash', ['scripts/preflight.sh'], {
    cwd: opts.repo,
    encoding: 'utf8',
    timeout: 300_000,
  })
  const code = typeof res.status === 'number' ? res.status : 1
  const text = `$ bash scripts/preflight.sh\n${res.stdout || ''}${res.stderr || ''}\nитог: ${code === 0 ? 'без нарушений' : 'есть нарушения'}`
  fs.writeFileSync(opts.log, text)
  return { code, ok: code === 0 }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.runPreflight) {
    const run = runPreflight(opts)
    if (!opts.json) console.log(`preflight: ${run.ok ? 'без нарушений' : 'есть нарушения'} (код ${run.code})`)
  }
  const checks = await collect(opts)
  const ok = checks.every((c) => c.ok)
  if (opts.json) console.log(JSON.stringify({ ok, checks }, null, 2))
  else console.log(formatReport(checks))
  return ok ? 0 : 1
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error(`check: ${error.message}`)
    process.exit(2)
  })
}
