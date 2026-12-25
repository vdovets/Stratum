import assert from 'node:assert/strict'
import test from 'node:test'
import { checkPage, checkPortal, checkInternalPages } from './portal-live-check.mjs'

const fake = (status) => async () => ({ status })

test('checkPage: 200 и 401 — норма, 500 и сбой — нет', async () => {
  assert.equal((await checkPage('https://x/a', fake(200))).ok, true)
  assert.equal((await checkPage('https://x/a', fake(401))).ok, true)
  assert.equal((await checkPage('https://x/a', fake(500))).ok, false)
  const boom = async () => { throw new Error('timeout') }
  const failed = await checkPage('https://x/a', boom)
  assert.equal(failed.ok, false)
  assert.match(failed.note, /timeout/)
})

test('checkPortal: все страницы проверены, одна упавшая валит итог', async () => {
  const ok = await checkPortal({ pages: ['/a', '/b'], fetchImpl: fake(401) })
  assert.equal(ok.ok, true)
  assert.equal(ok.results.length, 2)
  const bad = await checkPortal({ pages: ['/a', '/b'], fetchImpl: async (u) => ({ status: u.endsWith('/b') ? 502 : 200 }) })
  assert.equal(bad.ok, false)
})

test('checkInternalPages: 200 ок, 502 и пустой ответ — провал', () => {
  const ok = checkInternalPages({ pages: ['/a', '/b'], run: () => '/a 200\n/b 200\n' })
  assert.equal(ok.ok, true)
  assert.match(ok.results[0].note, /внутренняя проверка/)
  const bad = checkInternalPages({ pages: ['/a', '/b'], run: () => '/a 200\n/b 502\n' })
  assert.equal(bad.ok, false)
  const missing = checkInternalPages({ pages: ['/a'], run: () => '' })
  assert.equal(missing.ok, false)
})
