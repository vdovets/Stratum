import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { CHECKS, WRITERS } from './contour-keeper.mjs'

test('контур-смотритель проверяет все пять производных снимков', () => {
  assert.deepEqual(CHECKS.map((c) => c.name), ['сессии', 'релизы', 'карты', 'претензии', 'инвентарь'])
  for (const c of CHECKS) assert.ok(existsSync(new URL('../' + c.script, import.meta.url)), c.script)
})

test('инвентарь пересобирается последним: он считает уже обновлённые файлы', () => {
  assert.equal(WRITERS[WRITERS.length - 1][0], 'scripts/inventory.mjs')
  assert.deepEqual(WRITERS[3], ['scripts/portal-claims.mjs', []])
})
