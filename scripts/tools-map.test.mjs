import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'tools-map.mjs')
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('tools-map: реестр целый, пути входа/доков существуют, таблица актуальна', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /tools-map: \d+ инструментов, карта актуальна/)
})

test('tools-map: поиск находит AGENTS и кнопку проверки', () => {
  const r = run(['--query', 'AGENTS'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /agents-rule-guard —/)
  assert.match(r.stdout, /agents-button —/)
})
