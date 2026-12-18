import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs'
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
  assert.equal(snapshotData.version, '0.9.1')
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

test('host route is one read-only GET', async () => {
  const routes = []
  const ctx = {
    connection: { fetch: { register: (route) => routes.push(route) } },
    effect: (cb) => cb(),
    logger: { info() {}, warn() {} },
  }
  apply(ctx, { root: fixture() })
  assert.equal(routes.length, 4)
  assert.equal(routes[0].path, '/api/stratum-spiral-home/state')
  assert.equal(routes[0].path, '/api/stratum-spiral-home/state')
  assert.deepEqual(routes[0].methods, ['GET'])
  const res = await routes[0].fetch()
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.plan.current, 'E0.5')
  assert.equal(routes[1].path, '/api/stratum-spiral-home/finance')
  assert.deepEqual(routes[1].methods, ['GET'])
  assert.equal(routes[2].path, '/api/stratum-spiral-home/dispatcher')
  assert.deepEqual(routes[2].methods, ['GET'])
  assert.equal(routes[3].path, '/api/stratum-spiral-home/editorial')
  assert.deepEqual(routes[3].methods, ['GET'])
  const editorialRes = await routes[3].fetch()
  const editorialBody = await editorialRes.json()
  assert.equal(editorialBody.ok, true)
  assert.equal(body.plan.current, 'E0.5')
  assert.deepEqual(inject, ['connection'])
})

test('missing fetch service is a warning, not a crash', () => {
  const warnings = []
  const ctx = { connection: {}, effect: (cb) => cb(), logger: { info() {}, warn: (m) => warnings.push(m) } }
  apply(ctx, {})
  assert.equal(warnings.length, 1)
})

test('noAi snapshot: правило R-27, инструмент и последний итог сессии', () => {
  const root = fixture()
  mkdirSync(join(root, 'docs', 'rules'), { recursive: true })
  mkdirSync(join(root, 'docs', 'tools'), { recursive: true })
  mkdirSync(join(root, 'docs', 'history'), { recursive: true })
  writeFileSync(join(root, 'docs', 'rules', 'registry.json'), JSON.stringify({ rules: [{ id: 'R-27', rule: 'Без ИИ в шаге' }] }))
  writeFileSync(join(root, 'docs', 'tools', 'registry.json'), JSON.stringify([{ id: 'session-ai-review', title: 'Итог шага/сессии', entry: 'scripts/session-ai-review.mjs', cost: '0 токенов' }]))
  writeFileSync(join(root, 'docs', 'history', '2026-12-17-session-ai-review-abc.md'), '# Итог\nБез ИИ: тест\n')
  const data = snapshot(root, NOW)
  assert.equal(data.noAi.rule.id, 'R-27')
  assert.equal(data.noAi.tool.id, 'session-ai-review')
  assert.match(data.noAi.latest.file, /session-ai-review-abc\.md$/)
  assert.match(data.noAi.latest.excerpt, /Без ИИ: тест/)
})

test('noAi: свежий файл сессии важнее старого базового файла того же дня', () => {
  const root = fixture()
  mkdirSync(join(root, 'docs', 'history'), { recursive: true })
  const base = join(root, 'docs', 'history', '2026-12-17-session-ai-review.md')
  const fresh = join(root, 'docs', 'history', '2026-12-17-session-ai-review-sessiond7d7a.md')
  writeFileSync(base, '# старый\n')
  writeFileSync(fresh, '# свежий\n')
  const old = new Date(Date.now() - 60000)
  utimesSync(base, old, old)
  const data = snapshot(root, NOW)
  assert.match(data.noAi.latest.file, /sessiond7d7a\.md$/)
  assert.match(data.noAi.latest.excerpt, /свежий/)
})
