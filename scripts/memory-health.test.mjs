import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { historyEntry, main, readHistory, recordHistory } from './memory-health.mjs'

test('historyEntry хранит только счётчики по четырём слоям', () => {
  const entry = historyEntry({
    generatedAt: '2026-12-17T10:00:00.000Z',
    health: { score: 57, level: 'warn' },
    types: [
      { id: 'vector', status: 'warn', rings: [{ share: 1 }, { share: 0.5 }], stats: [{ label: 'Дрейф', value: '31 файлов (нет 19)' }] },
      { id: 'map', status: 'warn', rings: [{ share: 0.98 }], stats: [{ label: 'Расхождений', value: '6' }] },
      { id: 'recall', status: 'missing', rings: [], stats: [] },
      { id: 'local', status: 'ok', rings: [{ share: 1 }], stats: [{ label: 'Дрейф', value: '0 файлов' }], counts: { drift: 0 } },
    ],
  })
  assert.equal(entry.score, 57)
  assert.equal(entry.types.vector.share, 0.75)
  assert.equal(entry.types.vector.drift, 31)
  assert.equal(entry.types.map.drift, 6)
  assert.equal(entry.types.recall.share, null)
  assert.equal(entry.types.local.drift, 0)
  assert.equal(entry.types.local.status, 'ok')
  assert.ok(!JSON.stringify(entry).includes('файлов'))
})

test('recordHistory дописывает замеры, держит лимит и читается обратно', () => {
  const root = mkdtempSync(join(tmpdir(), 'memory-health-'))
  const file = join(root, 'state', 'memory-health.json')
  for (let i = 0; i < 4; i += 1) recordHistory({ root, file, now: Date.now() + i * 1000, keep: 3 })
  const runs = readHistory(file)
  assert.equal(runs.length, 3)
  assert.ok(runs.every((run) => Object.keys(run.types).join(',') === 'vector,map,recall,local'))
  assert.equal(readHistory(join(root, 'absent.json')).length, 0)
})

test('CLI: --record, --check и ошибки режима', () => {
  const root = mkdtempSync(join(tmpdir(), 'memory-health-cli-'))
  const file = join(root, 'memory-health.json')
  assert.equal(main(['--record', '--root', root, '--file', file]), 0)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).runs.length, 1)
  assert.equal(main(['--check', '--file', file]), 0)
  assert.equal(main([]), 2)
  assert.equal(main(['--record', '--check']), 2)
  writeFileSync(file, 'not-json')
  assert.equal(main(['--check', '--file', file]), 1)
})
