import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { zstdCompressSync } from 'node:zlib'

const { schemeSnapshot, mathShare, healthCheck } = await import('../scheme.mjs')

const NOW = Date.parse('2026-12-17T12:00:00.000Z')

function rootFixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-scheme-'))
  mkdirSync(join(root, 'infra', 'spiral-home'), { recursive: true })
  mkdirSync(join(root, 'infra', 'spiral-site'), { recursive: true })
  mkdirSync(join(root, 'docs', 'portal'), { recursive: true })
  mkdirSync(join(root, 'docs', 'scripts'), { recursive: true })
  mkdirSync(join(root, 'docs', 'program'), { recursive: true })
  mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
  mkdirSync(join(root, 'var', 'state'), { recursive: true })
  writeFileSync(join(root, 'infra', 'spiral-home', 'package.json'), JSON.stringify({ name: '@stratum/spiral-home', version: '0.8.0' }))
  writeFileSync(join(root, 'infra', 'spiral-home', 'index.js'), '')
  writeFileSync(join(root, 'infra', 'spiral-home', 'client.js'), '')
  writeFileSync(join(root, 'infra', 'spiral-site', 'VERSION'), '1.2.3\n')
  writeFileSync(join(root, 'docs', 'portal', 'code-review.json'), JSON.stringify({ modules: [{ id: 'spiral-home', path: 'infra/spiral-home' }] }))
  writeFileSync(join(root, 'docs', 'portal', 'registry.json'), JSON.stringify({ pages: [{ slug: 'spiral.html', title: 'Спираль', group: 'Дом' }] }))
  writeFileSync(join(root, 'docs', 'scripts', 'registry.json'), JSON.stringify({ scripts: [{ group: 'таймер', path: 'scripts/a.mjs' }, { group: 'таймер', path: 'scripts/b.mjs' }], switches: [] }))
  writeFileSync(join(root, 'docs', 'program', 'plan.json'), JSON.stringify({ current: 'E1' }))
  writeFileSync(join(root, 'var', 'state', 'memory.json'), '{}')
  const iso = (offset) => new Date(NOW - offset).toISOString()
  writeFileSync(join(root, 'var', 'ops-journal.log'), `${iso(60_000)}\tok\tdemo\n${iso(120_000)}\tok\tdemo\n`)
  writeFileSync(join(root, 'var', 'spiral', 'events.jsonl'), `${JSON.stringify({ ts: iso(60_000), type: 'norma.scan' })}\n`)
  return root
}

test('mathShare counts local operations and AI requests from real logs', () => {
  const root = rootFixture()
  const sessions = join(root, 'sessions')
  mkdirSync(sessions, { recursive: true })
  const log = [
    JSON.stringify({ type: 'request/header' }),
    JSON.stringify({ type: 'user/message' }),
    JSON.stringify({ type: 'request/header' }),
    JSON.stringify({ type: 'assistant/message' }),
  ].join('\n')
  writeFileSync(join(sessions, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(log)))
  const share = mathShare(root, NOW, { days: 7, sessionsDir: sessions })
  assert.equal(share.localOps, 3)
  assert.equal(share.opsJournal, 2)
  assert.equal(share.events, 1)
  assert.equal(share.aiRequests, 2)
  assert.equal(share.sessionsScanned, 1)
  assert.equal(share.percent, 60)
  assert.match(share.formula, /localOps/)
})

test('mathShare reports no data instead of zero when sessions are unavailable', () => {
  const root = rootFixture()
  const share = mathShare(root, NOW, { days: 7, sessionsDir: join(root, 'missing') })
  assert.equal(share.aiRequests, null)
  assert.equal(share.percent, null)
  assert.ok(share.reason)
})

test('healthCheck and schemeSnapshot use the real files and keep DeepSeek branding', () => {
  const root = rootFixture()
  const plugins = [{ id: 'spiral-home', path: 'infra/spiral-home', group: 'Spiral', version: '0.8.0' }]
  const health = healthCheck(root, plugins)
  assert.equal(health.total, 8)
  assert.ok(health.passed >= 6)
  const scheme = schemeSnapshot(root, NOW, { plugins, version: '0.9.0', sessionsDir: join(root, 'missing') })
  assert.equal(scheme.site.domain, 'spiral.stratum.is')
  assert.match(scheme.site.slogan, /Математика внутри/)
  assert.equal(scheme.site.version, '1.2.3')
  assert.equal(scheme.version, '0.9.0')
  assert.equal(scheme.root.id, 'dsh')
  assert.match(scheme.root.note, /логотип/i)
  assert.ok(scheme.root.children.some((b) => b.id === 'spiral-ui'))
  const agent = scheme.root.children.find((b) => b.id === 'dsh-agent')
  const scriptsNode = agent.children.find((b) => b.id === 'tools-scripts')
  assert.ok(scriptsNode.meta.includes('2 файлов'))
  assert.ok(Array.isArray(scheme.flows) && scheme.flows.length > 0)
})
