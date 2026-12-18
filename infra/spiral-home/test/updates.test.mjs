import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const { historySnapshot, updatesSnapshot, prepareUpdates, requestUpdate, pluginCaps, satisfies } = await import('../updates.mjs')
const { economySnapshot } = await import('../scheme.mjs')

const NOW = new Date('2026-12-17T12:00:00.000Z')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-updates-'))
  mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
  mkdirSync(join(root, 'docs', 'history'), { recursive: true })
  mkdirSync(join(root, 'infra', 'demo-plugin'), { recursive: true })
  mkdirSync(join(root, 'docs', 'dsh-upstream'), { recursive: true })
  writeFileSync(join(root, 'var', 'ops-journal.log'), [
    '2026-12-17T09:00:00+00:00\tok\tdeploy-portal',
    '2026-12-17T09:05:00+00:00\tfail-verify-rollback-ok\tdemo',
  ].join('\n') + '\n')
  writeFileSync(join(root, 'docs', 'history', '2026-12-17-demo.md'), '# Демо-выкладка\n\nтекст\n')
  writeFileSync(join(root, 'infra', 'demo-plugin', 'package.json'), JSON.stringify({
    name: '@stratum/demo-plugin', version: '1.0.0', peerDependencies: { '@deepseek-ai/dsh': '<0.3.0' },
  }))
  writeFileSync(join(root, 'docs', 'dsh-upgrade-0.3.md'), '# Обновление 0.3\n\nЧто нового: пример.\n')
  writeFileSync(join(root, 'docs', 'dsh-upstream', 'README.md'), '# Upstream\n\nЗаметки.\n')
  writeFileSync(join(root, 'var', 'spiral', 'updates.json'), JSON.stringify({
    fetchedAt: '2026-12-17T10:00:00.000Z', latest: '9.9.9', next: '9.9.10', tags: { latest: '9.9.9', next: '9.9.10' },
    versions: [{ version: '9.9.9', time: '2026-12-17T09:00:00.000Z' }],
  }))
  writeFileSync(join(root, 'var', 'one-gate-last.json'), JSON.stringify({
    ok: true, at: '2026-12-17T11:00:00.000Z', result: { ok: true, passed: 14, total: 14 },
  }))
  return root
}

test('satisfies handles ranges used in plugin caps', () => {
  assert.equal(satisfies('0.3.0', '<0.3.0'), false)
  assert.equal(satisfies('0.2.5', '<0.3.0'), true)
  assert.equal(satisfies('0.3.2', '^0.3.0'), true)
  assert.equal(satisfies('0.4.0', '^0.3.0'), false)
  assert.equal(satisfies('24.22.3', '^24.22.3 || >=26.13.1'), true)
  assert.equal(satisfies('22.22.3', '^24.22.3 || >=26.13.1'), false)
})

test('historySnapshot returns ops with rollback flag and docs/history cards', () => {
  const h = historySnapshot(fixture(), NOW.getTime())
  assert.equal(h.ops.length, 2)
  assert.equal(h.ops[0].name, 'demo')
  assert.equal(h.ops[0].rollback, true)
  assert.equal(h.files[0].title, 'Демо-выкладка')
  assert.equal(h.files[0].date, '2026-12-17')
})

test('pluginCaps detects DSH core caps and blocks incompatible target', () => {
  const caps = pluginCaps(fixture(), '0.3.0')
  assert.equal(caps.length, 1)
  assert.equal(caps[0].plugin, '@stratum/demo-plugin')
  assert.equal(caps[0].blocks, true)
  assert.equal(pluginCaps(fixture(), '0.2.9')[0].blocks, false)
})

test('updatesSnapshot reports news, checks and blocks update when plugin blocks target', () => {
  const snap = updatesSnapshot(fixture(), NOW.getTime())
  assert.equal(snap.target, '9.9.9')
  assert.equal(snap.news.latest, '9.9.9')
  assert.equal(snap.checks.length, 4)
  assert.ok(snap.caps.some((c) => c.plugin === '@stratum/demo-plugin'))
  assert.equal(snap.canUpdate, false)
  assert.match(snap.command, /dsh-update-news/)
})

test('prepareUpdates writes state; requestUpdate requires green preparation', () => {
  const root = fixture()
  // без новостей подготовка не готова — заявка отклоняется
  writeFileSync(join(root, 'var', 'spiral', 'updates.json'), JSON.stringify({ latest: '9.9.9' }))
  const prepared = prepareUpdates(root, NOW)
  assert.equal(prepared.prepared.ok, false)
  assert.equal(readFileSync(join(root, 'var', 'spiral', 'updates-prepared.json'), 'utf8').includes('"ok": false'), true)
  assert.throws(() => requestUpdate(root, NOW), /prepare-first/)
})

test('economySnapshot reports no data and a formula without journals', () => {
  const snap = economySnapshot(fixture(), NOW.getTime(), { sessionsDir: join(tmpdir(), 'none-such-spiral-sessions') })
  assert.equal(snap.savedTokens, null)
  assert.equal(snap.requests, 0)
  assert.match(snap.formula, /62700/)
})

test('prepareUpdates возвращает свежий canUpdate после первой подготовки', () => {
  const root = fixture()
  const dshRoot = mkdtempSync(join(tmpdir(), 'dsh-install-'))
  writeFileSync(join(dshRoot, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '1.0.0', engines: { node: '>=20' } }))
  writeFileSync(join(root, 'infra', 'demo-plugin', 'package.json'), JSON.stringify({ name: '@stratum/demo-plugin', version: '1.0.0', peerDependencies: { '@deepseek-ai/dsh': '<10.0.0' } }))
  const old = process.env.DSH_ROOT
  process.env.DSH_ROOT = dshRoot
  try {
    const prepared = prepareUpdates(root, NOW)
    assert.equal(prepared.prepared.ok, true)
    assert.equal(prepared.canUpdate, true)
  } finally {
    if (old === undefined) delete process.env.DSH_ROOT
    else process.env.DSH_ROOT = old
  }
})
test('pluginCaps учитывает dsh.client.inject и не даёт ложную зелёную совместимость', () => {
  const root = fixture()
  writeFileSync(join(root, 'infra', 'demo-plugin', 'package.json'), JSON.stringify({ name: '@stratum/inject-plugin', version: '1.0.0', dsh: { client: { inject: ['@deepseek-ai/dsh-client-ui-sidebar'] } } }))
  const caps = pluginCaps(root, '9.9.9')
  assert.equal(caps.length, 1)
  assert.equal(caps[0].field, 'dsh.client.inject')
  assert.equal(caps[0].blocks, false)
  const snap = updatesSnapshot(root, NOW.getTime())
  assert.equal(snap.checks.find((c) => c.id === 'plugins').ok, false)
})
