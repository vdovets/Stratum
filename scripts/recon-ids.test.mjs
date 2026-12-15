import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Страж реестра и матрицы: номер объекта должен быть уникален. 14.12 выяснилось,
// что `portal-map-check` проверяет наличие строки, но не занятость номера: новая
// страница получила PR-61, который уже принадлежал другой странице, и это не
// поймал ни один гейт — только страж сессии.

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')

async function rows(rel) {
  const text = await readFile(path.join(repo, rel), 'utf8')
  return text
    .split('\n')
    .map((line) => line.match(/^\|\s*((?:ST|DM|CR|TM|DT|NW|BT|PR|DC|EX|PL|EN|RC|BK)-\d+)(?=[\s`|])/))
    .filter(Boolean)
    .map((m) => m[1])
}

test('registry ids are unique', async () => {
  const ids = await rows('docs/recon/registry.md')
  assert.ok(ids.length > 50, `реестр разобран неверно: ${ids.length} строк`)
  const seen = new Set()
  const dupes = []
  for (const id of ids) {
    if (seen.has(id)) dupes.push(id)
    seen.add(id)
  }
  assert.deepEqual([...new Set(dupes)], [], 'один номер на два объекта — переименуйте новый')
})

test('matrix ids are unique', async () => {
  const ids = await rows('docs/recon/matrix.md')
  assert.ok(ids.length > 50, `матрица разобрана неверно: ${ids.length} строк`)
  const seen = new Set()
  const dupes = []
  for (const id of ids) {
    if (seen.has(id)) dupes.push(id)
    seen.add(id)
  }
  assert.deepEqual([...new Set(dupes)], [], 'в матрице дважды записан один и тот же номер')
})
