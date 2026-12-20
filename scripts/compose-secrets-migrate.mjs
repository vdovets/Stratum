#!/usr/bin/env node
/**
 * @file scripts/compose-secrets-migrate.mjs
 * @role Перенос literal-секретов из live-compose Portainer в Portainer Env (`${KEY}`), без печати значений.
 * @exports migrateCompose, stripQuotes
 * @invariants Значения секретов не выводятся в stdout/stderr; бэкап пишется с правами 600 в inbox/backups;
 *             env-конфликт (literal != существующий env) — отказ без изменений; при ошибке — авто-откат.
 * Использование:
 *   node scripts/compose-secrets-migrate.mjs --plan [--stack <name>]
 *   node scripts/compose-secrets-migrate.mjs --apply [--stack <name>]
 *   node scripts/compose-secrets-migrate.mjs --rollback <backup-dir>
 */
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isSecretKey, literalSecretValue } from './compose-secrets-scan.mjs'

export function stripQuotes(v) {
  const s = String(v ?? '').trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1)
  return s
}

function parseEnvLine(line) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  const list = /^-\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*=\s*(.*)$/.exec(trimmed)
  const map = /^["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*:\s*(.*)$/.exec(trimmed)
  if (list) return { key: list[1], raw: list[2], style: 'list' }
  if (map) return { key: map[1], raw: map[2], style: 'map' }
  return null
}

/**
 * Заменить literal-секреты в compose на ${KEY} и (при отсутствии) добавить KEY в env.
 * Возвращает { text, env, changes, errors }; значения в changes не попадают.
 */
export function migrateCompose(text, envInput = []) {
  const env = envInput.map((e) => ({ ...e }))
  const byName = new Map(env.map((e) => [e.name, e]))
  const changes = []
  const errors = []
  const lines = String(text || '').split('\n')
  const out = lines.map((line, idx) => {
    const parsed = parseEnvLine(line)
    if (!parsed) return line
    const { key, raw } = parsed
    if (!isSecretKey(key) || !literalSecretValue(raw)) return line
    const rawTrim = raw.trim()
    const value = stripQuotes(rawTrim)
    const quote = rawTrim.startsWith('"') || rawTrim.startsWith("'") ? rawTrim[0] : ''
    const existing = byName.get(key)
    if (existing) {
      if (String(existing.value) !== value) {
        errors.push({ key, line: idx + 1, reason: 'env-mismatch' })
        return line
      }
      changes.push({ key, line: idx + 1, action: 'env-match' })
    } else {
      const entry = { name: key, value }
      env.push(entry)
      byName.set(key, entry)
      changes.push({ key, line: idx + 1, action: 'env-add' })
    }
    const indent = line.slice(0, line.length - line.trimStart().length)
    const trimmed = line.trim()
    const prefix = trimmed.slice(0, trimmed.length - rawTrim.length)
    const newVal = quote ? `${quote}\${${key}}${quote}` : `\${${key}}`
    return indent + prefix + newVal
  })
  return { text: out.join('\n'), env, changes, errors }
}

function apiConfig() {
  const base = (process.env.PORTAINER_URL || 'https://infra.offlinenet.io').replace(/\/+$/, '')
  const endpoint = String(process.env.PORTAINER_ENDPOINT || '3')
  const tokenFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  const token = fs.readFileSync(tokenFile, 'utf8').trim()
  return { base, endpoint, token }
}

async function api(cfg, path, opts = {}) {
  const res = await fetch(cfg.base + path, {
    ...opts,
    headers: { 'X-API-Key': cfg.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(60000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path} -> ${res.status}`)
  try { return JSON.parse(text) } catch { return text }
}

async function stackState(cfg, stack) {
  const detail = await api(cfg, `/api/stacks/${stack.Id}`)
  const env = Array.isArray(detail?.Env) ? detail.Env : []
  const file = await api(cfg, `/api/stacks/${stack.Id}/file`)
  const compose = typeof file === 'string' ? file : (file?.StackFileContent || '')
  return { env, compose }
}

async function updateStack(cfg, id, compose, env) {
  return api(cfg, `/api/stacks/${id}?endpointId=${cfg.endpoint}`, {
    method: 'PUT',
    body: JSON.stringify({ stackFileContent: compose, env, prune: false }),
  })
}

function backupWrite(root, stamp, name, data) {
  const dir = join(root, `${stamp}-secrets-migrate`)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `${name}.json`)
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  return dir
}

async function main(argv = process.argv.slice(2)) {
  const plan = argv.includes('--plan')
  const apply = argv.includes('--apply')
  const ri = argv.indexOf('--rollback')
  const rollbackDir = ri >= 0 ? argv[ri + 1] : ''
  const si = argv.indexOf('--stack')
  const stackFilter = si >= 0 ? argv[si + 1] : ''
  const cfg = apiConfig()
  const backupRoot = process.env.SECRETS_BACKUP_ROOT || '/workspace/inbox/backups'
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')

  if (rollbackDir) {
    const dir = resolve(rollbackDir)
    const manifest = JSON.parse(fs.readFileSync(join(dir, 'manifest.json'), 'utf8'))
    for (const item of manifest.stacks) {
      const data = JSON.parse(fs.readFileSync(join(dir, `${item.name}.json`), 'utf8'))
      await updateStack(cfg, data.id, data.compose, data.env)
      console.log(`rollback ${item.name}: отправлен прежний compose/env`)
    }
    console.log('rollback завершён: прежний compose/env возвращён в Portainer')
    return 0
  }

  const stacks = (await api(cfg, '/api/stacks')).filter((s) => Number(s.EndpointId) === Number(cfg.endpoint))
  const targets = []
  for (const s of stacks) {
    if (stackFilter && s.Name !== stackFilter) continue
    const st = await stackState(cfg, s)
    const res = migrateCompose(st.compose, st.env)
    if (res.changes.length === 0 && res.errors.length === 0) continue
    targets.push({ stack: s, state: st, plan: res })
  }
  if (!targets.length) { console.log('нечего мигрировать: literal-секретов в live-compose нет'); return 0 }

  for (const t of targets) {
    if (t.plan.errors.length) {
      for (const e of t.plan.errors) console.error(`${t.stack.Name}: конфликт env ${e.key} (строка ${e.line}) — literal не равен Portainer Env`)
      console.error('plan отклонён: сначала согласуйте значения env/литерала; изменения не отправлялись')
      return 1
    }
  }
  if (plan) {
    for (const t of targets) {
      console.log(`${t.stack.Name}: ${t.plan.changes.map((c) => `${c.key}@${c.line}:${c.action}`).join(', ')}`)
    }
    console.log('plan: значения не изменялись')
    return 0
  }
  if (!apply) { console.error('использование: --plan | --apply | --rollback <dir>'); return 2 }

  const backupDir = join(backupRoot, `${stamp}-secrets-migrate`)
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 })
  const manifest = { stamp, stacks: [] }
  for (const t of targets) {
    backupWrite(backupRoot, stamp, t.stack.Name, { id: t.stack.Id, name: t.stack.Name, compose: t.state.compose, env: t.state.env })
    manifest.stacks.push({ name: t.stack.Name, id: t.stack.Id })
  }
  fs.writeFileSync(join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
  console.log('бэкап: ' + backupDir)

  const applied = []
  try {
    for (const t of targets) {
      await updateStack(cfg, t.stack.Id, t.plan.text, t.plan.env)
      applied.push(t)
      const after = migrateCompose((await stackState(cfg, t.stack)).compose, (await stackState(cfg, t.stack)).env)
      const left = after.changes.filter((c) => c.action !== 'env-match').length
      if (left > 0) throw new Error(`${t.stack.Name}: после обновления остались literal-секреты (${left})`)
      console.log(`${t.stack.Name}: перенесено ключей ${t.plan.changes.length} (${t.plan.changes.map((c) => c.key).join(', ')})`)
    }
  } catch (e) {
    console.error('ошибка применения: ' + String(e.message || e) + ' — авто-откат')
    for (const t of applied.reverse()) {
      try { await updateStack(cfg, t.stack.Id, t.state.compose, t.state.env) } catch {}
    }
    return 1
  }
  console.log('готово: literal-секреты перенесены в Portainer Env; значения не печатались; бэкап ' + backupDir)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main())
}
