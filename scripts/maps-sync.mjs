#!/usr/bin/env node
/**
 * @file scripts/maps-sync.mjs
 * @role Пересобирает все генерируемые карты портала из их реестров:
 *       tools-map (docs/tools/registry.json), admin-scripts-catalog
 *       (docs/admin-scripts.md), rules-map (docs/rules/registry.json + AGENTS.md).
 * @usage node scripts/maps-sync.mjs --check | --write
 * @invariants Без сети и без модели; меняет только файлы страниц через генераторы.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const MAPS = [
  { id: 'tools-map', script: 'scripts/tools-map.mjs' },
  { id: 'admin-scripts-catalog', script: 'scripts/admin-scripts-catalog.mjs' },
  { id: 'rules-map', script: 'scripts/rules-map.mjs' },
  { id: 'scripts-catalog', script: 'scripts/scripts-catalog.mjs' },
]

function defaultRun(command, args, opts) {
  const res = spawnSync(command, args, { maxBuffer: 8 * 1024 * 1024, ...opts })
  if (res.error) return { status: 1, stdout: '', stderr: res.error.message }
  return res
}

/** Прогнать все карты в режиме --check или --write; вернуть итог по каждой. */
export function syncMaps(mode, { root = ROOT, run = defaultRun } = {}) {
  const results = []
  for (const map of MAPS) {
    const res = run(process.execPath, [path.join(root, map.script), mode], { cwd: root, encoding: 'utf8' })
    results.push({
      id: map.id,
      ok: res.status === 0,
      status: res.status,
      output: `${res.stdout || ''}${res.stderr || ''}`.trim(),
    })
  }
  return { ok: results.every((r) => r.ok), results }
}

function main() {
  const mode = process.argv[2]
  if (mode !== '--check' && mode !== '--write') {
    console.log('Использование: node scripts/maps-sync.mjs --check | --write')
    process.exit(process.argv.length > 2 ? 1 : 0)
  }
  const result = syncMaps(mode)
  for (const r of result.results) {
    const line = r.output.split('\n').filter(Boolean).pop() || (r.ok ? 'ok' : 'ошибка')
    console.log(`${r.ok ? '✓' : '✗'} ${r.id}: ${line}`)
  }
  if (result.ok) {
    console.log(`maps-sync: ${MAPS.length}/${MAPS.length} ok (${mode === '--check' ? 'актуальны' : 'обновлены'})`)
  }
  process.exit(result.ok ? 0 : 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
