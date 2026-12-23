import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const { apply, snapshot, inject } = await import('../index.js')

const NOW = Date.parse('2026-12-14T12:00:00.000Z')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-'))
  mkdirSync(join(root, 'docs', 'program'), { recursive: true })
  mkdirSync(join(root, '.cache', 'session-claims'), { recursive: true })
  mkdirSync(join(root, '.cache', 'session-notes'), { recursive: true })
  mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
  writeFileSync(join(root, 'docs', 'program', 'plan.json'), JSON.stringify({
    current: 'E0.5',
    next: 'E1',
    pulse: { now: 'K7 выложен' },
    stages: [{ id: 'E0', title: 'Шина', status: 'done' }],
    contours: [{ id: 'K7', title: 'Диалог', status: 'doing' }],
    principles: [{ id: 'G1', title: 'Один хозяин' }],
  }))
  writeFileSync(join(root, '.cache', 'session-claims', 'live.json'), JSON.stringify({
    session: 's1', topic: 'K7', paths: ['docs/'], ts: NOW - 60_000, ttl: 90,
  }))
  writeFileSync(join(root, '.cache', 'session-claims', 'old.json'), JSON.stringify({
    session: 's2', topic: 'старая', paths: ['docs/'], ts: NOW - 100 * 60_000, ttl: 90,
  }))
  writeFileSync(join(root, '.cache', 'session-claims', 'bad.json'), JSON.stringify({
    session: 's3', topic: 'битая', paths: ['docs/'], ts: 'nope', ttl: 90,
  }))
  writeFileSync(join(root, '.cache', 'session-notes', 'live.json'), JSON.stringify({
    id: 'live', from: 's1', to: 'all', topic: 'K7', text: 'живая заметка',
    ts: new Date(NOW - 60_000).toISOString(), expires: '2099-01-01T00:00:00Z', read: true,
  }))
  writeFileSync(join(root, '.cache', 'session-notes', 'old.json'), JSON.stringify({
    id: 'old', from: 's2', to: 'all', topic: 'old', text: 'старая',
    ts: new Date(NOW - 10 * 60_000).toISOString(), expires: '2000-01-01T00:00:00Z', read: false,
  }))
  writeFileSync(join(root, '.cache', 'session-notes', 'bad.json'), JSON.stringify({
    id: 'bad', from: 's3', to: 'all', topic: 'bad', text: 'битая',
    ts: new Date(NOW - 60_000).toISOString(), expires: 'not-a-date', read: false,
  }))
  writeFileSync(join(root, 'var', 'spiral', 'events.jsonl'), [
    JSON.stringify({ ts: '2026-12-14T11:00:00Z', type: 'session.start', module: 'session', data: {} }),
    'not json',
    JSON.stringify({ ts: '2026-12-14T11:55:00Z', type: 'deploy.ok', module: 'deploy', data: { target: 'portal' } }),
  ].join('\n'))
  mkdirSync(join(root, 'docs', 'portal'), { recursive: true })
  mkdirSync(join(root, 'infra', 'spiral-notes'), { recursive: true })
  mkdirSync(join(root, 'infra', 'dsh-control'), { recursive: true })
  writeFileSync(join(root, 'infra', 'spiral-notes', 'package.json'), JSON.stringify({ name: '@stratum/spiral-notes', version: '0.2.0', description: 'Заметки' }))
  writeFileSync(join(root, 'infra', 'dsh-control', 'package.json'), JSON.stringify({ name: '@stratum/control', version: '0.7.2', description: 'Контроль' }))
  writeFileSync(join(root, 'docs', 'portal', 'code-review.json'), JSON.stringify({ modules: [
    { id: 'spiral-notes', title: '@stratum/spiral-notes', version: '0.1.0', path: 'infra/spiral-notes', tests: 'pass', review: 'findings', polygon: 'pending' },
    { id: 'dsh-control', title: '@stratum/control', version: '0.7.1', path: 'infra/dsh-control', tests: 'pass', review: 'pending', polygon: 'pending' },
    { id: 'broken', title: 'нет пути' },
  ] }))
  mkdirSync(join(root, 'infra', 'spiral-home', 'presets'), { recursive: true })
  writeFileSync(join(root, 'infra', 'spiral-home', 'presets', 'catalog.json'), JSON.stringify({ presets: [
    { id: 'minimum', name: 'Минимум', description: 'Рутина', order: 10, tokens: 2586, tools: 15, mcp: false },
  ] }))
  return root
}

test('snapshot contains plan, live claims, notes and recent events', () => {
  const snapshotData = snapshot(fixture(), NOW)
  assert.equal(snapshotData.ok, true)
  assert.equal(snapshotData.version, '0.22.0')
  assert.equal(snapshotData.plan.current, 'E0.5')
  assert.deepEqual(snapshotData.plan.stages, [{ id: 'E0', title: 'Шина', status: 'done' }])
  assert.equal(snapshotData.claims.length, 1)
  assert.equal(snapshotData.presets.length, 1)
  assert.equal(snapshotData.presets[0].id, 'minimum')
  assert.equal(snapshotData.presets[0].tokens, 2586)
  assert.equal(snapshotData.claims[0].topic, 'K7')
  assert.equal(snapshotData.notes.length, 1)
  assert.equal(snapshotData.notes[0].text, 'живая заметка')
  assert.equal(snapshotData.notes[0].read, true)
  assert.equal(snapshotData.events[0].type, 'deploy.ok')
  assert.equal(snapshotData.events.length, 2)
  assert.equal(snapshotData.plugins.length, 2)
  const notesPlugin = snapshotData.plugins.find((p) => p.id === 'spiral-notes')
  assert.equal(notesPlugin.name, '@stratum/spiral-notes')
  assert.equal(notesPlugin.version, '0.2.0')
  assert.equal(notesPlugin.description, 'Заметки')
  assert.equal(notesPlugin.group, 'Spiral')
  assert.equal(notesPlugin.review, 'findings')
  assert.equal(notesPlugin.link, '/code-review.html')
  assert.equal(snapshotData.plugins.find((p) => p.id === 'dsh-control').group, 'DSH')
})

test('missing files produce an empty snapshot, not a crash', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-home-empty-'))
  const snapshotData = snapshot(root, NOW)
  assert.equal(snapshotData.ok, true)
  assert.equal(snapshotData.plan, null)
  assert.deepEqual(snapshotData.claims, [])
  assert.deepEqual(snapshotData.notes, [])
  assert.deepEqual(snapshotData.events, [])
  assert.deepEqual(snapshotData.plugins, [])
})

test('host routes are GET snapshots plus selfdev/updates POST', async () => {
  const routes = []
  const ctx = {
    connection: { fetch: { register: (route) => routes.push(route) } },
    effect: (cb) => cb(),
    logger: { info() {}, warn() {} },
  }
  const root = fixture()
  apply(ctx, { root })
  assert.equal(routes.length, 40)
  assert.equal(routes[0].path, '/api/stratum-spiral-home/state')
  assert.equal(routes[1].path, '/api/stratum-spiral-home/finance')
  assert.equal(routes[2].path, '/api/stratum-spiral-home/scheme')
  assert.equal(routes[3].path, '/api/stratum-spiral-home/selfdev')
  assert.equal(routes[4].path, '/api/stratum-spiral-home/selfdev/set')
  assert.equal(routes[5].path, '/api/stratum-spiral-home/economy')
  assert.equal(routes[6].path, '/api/stratum-spiral-home/updates')
  assert.equal(routes[7].path, '/api/stratum-spiral-home/updates/set')
  assert.equal(routes[8].path, '/api/stratum-spiral-home/dispatcher')
  assert.equal(routes[9].path, '/api/stratum-spiral-home/editorial')
  assert.equal(routes[10].path, '/api/stratum-spiral-home/audit')
  assert.equal(routes[11].path, '/api/stratum-spiral-home/genui/audit')
  assert.equal(routes[12].path, '/api/stratum-spiral-home/gate/state')
  assert.equal(routes[13].path, '/api/stratum-spiral-home/gate/run')
  assert.equal(routes[14].path, '/api/stratum-spiral-home/diet/state')
  assert.equal(routes[15].path, '/api/stratum-spiral-home/guards/facts')
  assert.equal(routes[16].path, '/api/stratum-spiral-home/noai/state')
  assert.equal(routes[17].path, '/api/stratum-spiral-home/noai/check')
  assert.equal(routes[18].path, '/api/stratum-spiral-home/mcp-servers')
  assert.equal(routes[19].path, '/api/stratum-spiral-home/mcp/toggle')
  assert.equal(routes[20].path, '/api/stratum-spiral-home/reglament')
  assert.equal(routes[21].path, '/api/stratum-spiral-home/reglament/propose')
  assert.equal(routes[22].path, '/api/stratum-spiral-home/approvals/decide')
  assert.equal(routes[23].path, '/api/stratum-spiral-home/models-health')
  assert.equal(routes[24].path, '/api/stratum-spiral-home/finance/export')
  assert.equal(routes[25].path, '/api/stratum-spiral-home/finance/refresh')
  assert.equal(routes[26].path, '/api/stratum-spiral-home/i18n')
  assert.equal(routes[27].path, '/api/stratum/v1/openapi.json')
  assert.equal(routes[28].path, '/api/stratum/v1/plugins')
  assert.equal(routes[29].path, '/api/stratum/v1/health')
  assert.equal(routes[30].path, '/api/stratum/v1/spiral-home/state')
  assert.equal(routes[31].path, '/api/stratum/v1/spiral-home/i18n')
  assert.equal(routes[32].path, '/api/stratum/v1/dispatcher/queue')
  assert.equal(routes[33].path, '/api/stratum/v1/spiral-home/guards')
  assert.equal(routes[34].path, '/api/stratum/v1/spiral-home/noai')
  assert.equal(routes[35].path, '/api/stratum/v1/spiral-home/reglament')
  assert.equal(routes[36].path, '/api/stratum/v1/spiral-home/approval/request')
  assert.equal(routes[37].path, '/api/stratum/v1/spiral-home/approval/list')
  assert.equal(routes[38].path, '/api/stratum/v1/spiral-home/reglament/propose')
  assert.equal(routes[39].path, '/api/stratum/v1/spiral-home/models-health')
  assert.deepEqual(routes[0].methods, ['GET'])
  const res = await routes[0].fetch()
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.plan.current, 'E0.5')
  assert.equal(routes[1].path, '/api/stratum-spiral-home/finance')
  assert.deepEqual(routes[1].methods, ['GET'])
  assert.deepEqual(routes[25].methods, ['POST'])
  assert.deepEqual(routes[2].methods, ['GET'])
  assert.deepEqual(routes[3].methods, ['GET'])
  assert.deepEqual(routes[4].methods, ['POST'])
  assert.deepEqual(routes[5].methods, ['GET'])
  assert.deepEqual(routes[6].methods, ['GET'])
  assert.deepEqual(routes[7].methods, ['POST'])
  assert.deepEqual(routes[8].methods, ['GET'])
  assert.deepEqual(routes[9].methods, ['GET'])
  assert.deepEqual(routes[10].methods, ['GET'])
  assert.deepEqual(routes[11].methods, ['POST'])
  assert.deepEqual(routes[18].methods, ['GET'])
  assert.deepEqual(routes[19].methods, ['POST'])
  const bad = await routes[11].fetch(new Request('http://x/', { method: 'POST', body: JSON.stringify({ from: 'mini', to: 'bogus' }) }))
  assert.equal(bad.status, 400)
  const okAudit = await routes[11].fetch(new Request('http://x/', { method: 'POST', body: JSON.stringify({ from: 'mini', to: 'standard' }) }))
  assert.equal(okAudit.status, 200)
  assert.ok(existsSync(join(root, 'var', 'spiral', 'genui-tier.jsonl')))
  assert.equal(body.plan.current, 'E0.5')
  assert.deepEqual(inject, ['connection', 'webServer'])
})

test('missing fetch service is a warning, not a crash', () => {
  const warnings = []
  const ctx = { connection: {}, effect: (cb) => cb(), logger: { info() {}, warn: (m) => warnings.push(m) } }
  apply(ctx, {})
  assert.equal(warnings.length, 1)
})


test('snapshot: pending approvals with reason for web card', async () => {
  const { createApproval } = await import('../api-approval.mjs')
  const root = fixture()
  createApproval(root, { action: 'reglament-propose:t1', reason: 'веб-карточка', now: NOW })
  const data = snapshot(root, NOW + 1000)
  assert.equal(data.approvals.ok, true)
  assert.equal(data.approvals.items.length, 1)
  assert.equal(data.approvals.items[0].action, 'reglament-propose:t1')
  assert.equal(data.approvals.items[0].reason, 'веб-карточка')
  assert.equal(data.approvals.items[0].status, 'pending')
})
