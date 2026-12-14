/**
 * @file test/proxy.test.mjs
 * @role Хост-половина «Реестра»: точный маршрут /api/stratum-registry/state,
 *       прокси к мосту /registry.json, без токена и без записи.
 * @uses index.js (хост-половина бандла)
 * @run node --test infra/dsh-registry/test/*.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const { apply, inject } = await import('../index.js')

function makeCtx(routes) {
  return {
    connection: { fetch: { register: (route) => routes.push(route) } },
    effect: (cb) => cb(),
    logger: { info() {}, warn() {} },
  }
}

function upstreamResponse(body, status = 200) {
  return { status, text: async () => JSON.stringify(body) }
}

test('регистрирует один точный маршрут чтения', () => {
  const routes = []
  apply(makeCtx(routes), {})
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, '/api/stratum-registry/state')
  assert.deepEqual(routes[0].methods, ['GET'])
  assert.deepEqual(inject, ['connection'])
})

test('прокси возвращает снимок моста и подпись версии', async () => {
  const routes = []
  apply(makeCtx(routes), { endpoint: 'http://bridge.test:8098/' })
  const original = globalThis.fetch
  let called = ''
  globalThis.fetch = async (url) => {
    called = String(url)
    return upstreamResponse({ ok: true, rows: [{ theme: 'Крипта' }], counts: { total: 1 }, updatedAt: '2026-12-14T01:00:00Z' })
  }
  try {
    const res = await routes[0].fetch()
    assert.equal(called, 'http://bridge.test:8098/registry.json')
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.rows.length, 1)
    assert.equal(body.proxy.version, '0.1.0')
  } finally {
    globalThis.fetch = original
  }
})

test('мост без снимка → 502 и честная причина', async () => {
  const routes = []
  apply(makeCtx(routes), {})
  const original = globalThis.fetch
  globalThis.fetch = async () => upstreamResponse({ ok: false, error: 'ENOENT' }, 503)
  try {
    const res = await routes[0].fetch()
    const body = await res.json()
    assert.equal(res.status, 502)
    assert.equal(body.ok, false)
    assert.equal(body.error, 'upstream')
  } finally {
    globalThis.fetch = original
  }
})

test('нет ctx.connection.fetch — плагин молчит, а не падает', () => {
  const warnings = []
  const ctx = { connection: {}, effect: (cb) => cb(), logger: { info() {}, warn: (m) => warnings.push(m) } }
  apply(ctx, {})
  assert.equal(warnings.length, 1)
})
