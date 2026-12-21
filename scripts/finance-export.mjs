#!/usr/bin/env node
/**
 * @file scripts/finance-export.mjs
 * @role Экспорт финансов (CSV/JSON) по периодам МСК из finance-snapshot.
 *       Читает var/finance/snapshot.json или строит свежий снимок; без сети/ключей.
 * @usage node scripts/finance-export.mjs [--format csv|json] [--days 30] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out FILE]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSnapshot } from '../infra/spiral-finance/core.mjs'
import { buildExport } from '../infra/spiral-finance/extras.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function flag(args, name, fallback) {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

export function loadSnapshot(root = ROOT, { now = Date.now(), days = 30 } = {}) {
  const prebuilt = join(root, 'var', 'finance', 'snapshot.json')
  if (existsSync(prebuilt)) {
    try {
      const snap = JSON.parse(readFileSync(prebuilt, 'utf8'))
      if (snap && snap.schema === 'finance-snapshot/1') return { snapshot: snap, source: 'file' }
    } catch {}
  }
  const sessionsDir = process.env.DSH_HOME ? join(process.env.DSH_HOME, 'sessions') : join(homedir(), '.dsh', 'sessions')
  return {
    snapshot: buildSnapshot({
      sessionsDir,
      tasksFile: join(root, 'docs', 'tasks', 'registry.json'),
      pricesFile: join(root, 'docs', 'finance-prices.json'),
      topupsFile: join(root, 'var', 'finance', 'topups.json'),
      now,
      days,
    }),
    source: 'computed',
  }
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('использование: node scripts/finance-export.mjs [--format csv|json] [--days 30] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out FILE]')
    return 0
  }
  const format = String(flag(argv, '--format', 'csv')).toLowerCase() === 'json' ? 'json' : 'csv'
  const days = Number(flag(argv, '--days', '30')) || 30
  const from = flag(argv, '--from', '')
  const to = flag(argv, '--to', '')
  const { snapshot, source } = loadSnapshot(ROOT, { days })
  const out = buildExport(snapshot, { format, days, from, to })
  const file = flag(argv, '--out', '')
  if (file) writeFileSync(resolve(flag(argv, '--dir', ROOT), file), out.body)
  else process.stdout.write(out.body)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main()
}
