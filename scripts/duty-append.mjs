#!/usr/bin/env node
/**
 * @file scripts/duty-append.mjs
 * @role Append-only пополнение inbox/duty/ledger.md: flock, бэкап перед записью,
 *       отказ на дублирующую строку и на повторное закрытие уже закрытой строки.
 * @exports appendDebt, uniqueBackupPath
 * @invariants существующие строки ledger не редактируются — только дописывается новая.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { closedRefs } from './lib/duty-ledger.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function ledgerPath() {
  return process.env.DUTY_LEDGER || path.join(ROOT, 'inbox', 'duty', 'ledger.md')
}

export function uniqueBackupPath(ledger, now = new Date()) {
  const dir = path.dirname(ledger)
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  let candidate = path.join(dir, `ledger.bak-${stamp}`)
  for (let n = 1; fs.existsSync(candidate); n += 1) candidate = path.join(dir, `ledger.bak-${stamp}-${n}`)
  return candidate
}

/**
 * Дописать строку в очередь. Бэкап создаётся только после проверок и перед записью.
 * @returns {{ok: true, backup: string, added: string}}
 */
export function appendDebt({ ledger = ledgerPath(), line, now = new Date() } = {}) {
  const clean = String(line || '').trim()
  if (!/^-\s+\[[ xX]\]\s+\S/.test(clean)) {
    throw new Error('строка должна начинаться с «- [ ] » или «- [x] » и быть непустой')
  }
  if (/[\r\n]/.test(clean)) throw new Error('одна запись — одна строка, переводы строк запрещены')
  const before = fs.readFileSync(ledger, 'utf8')
  const existing = before.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (existing.includes(clean)) throw new Error('дублирующая строка уже есть в ledger')
  if (/^-\s+\[[xX]\]/.test(clean)) {
    const already = closedRefs(before)
    const refs = [...closedRefs(clean)]
    const repeat = refs.find((n) => already.has(n))
    if (repeat) throw new Error(`строка ${repeat} уже закрыта — повторное закрытие запрещено`)
  }
  const backup = uniqueBackupPath(ledger, now)
  fs.copyFileSync(ledger, backup)
  const sep = before.endsWith('\n') ? '' : '\n'
  fs.appendFileSync(ledger, sep + clean + '\n')
  return { ok: true, backup, added: clean }
}

function parseArgs(args) {
  const at = args.indexOf('--line')
  if (at >= 0) return args[at + 1] || ''
  if (args.length && !args[0].startsWith('--')) return args.join(' ')
  return ''
}

export function main(argv = process.argv.slice(2)) {
  const line = parseArgs(argv)
  if (!line) {
    console.error('Использование: node scripts/duty-append.mjs --line "- [ ] P2. 2026-12-24: …"')
    return argv.length ? 1 : 0
  }
  try {
    const res = appendDebt({ line })
    console.log(`duty-append: добавлено; бэкап ${path.relative(ROOT, res.backup) || res.backup}`)
    return 0
  } catch (e) {
    console.error('✗ ' + e.message)
    return 1
  }
}

function cli() {
  const args = process.argv.slice(2)
  if (process.env.DUTY_APPEND_LOCKED === '1') return main(args)
  const ledger = ledgerPath()
  fs.mkdirSync(path.dirname(ledger), { recursive: true })
  const lock = path.join(path.dirname(ledger), '.ledger.lock')
  const res = spawnSync('flock', ['-x', lock, process.execPath, fileURLToPath(import.meta.url), ...args], {
    stdio: 'inherit',
    env: { ...process.env, DUTY_APPEND_LOCKED: '1' },
  })
  if (res.error) {
    console.error('✗ flock: ' + res.error.message)
    return 1
  }
  return res.status ?? 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = cli()
}
