import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const { addCandidate, setGate, readSelfdev, selfdevSnapshot, sourceKind, STAGES } = await import('../selfdev.mjs')

const NOW = new Date('2026-12-17T12:00:00.000Z')

function rootFixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-selfdev-'))
  mkdirSync(join(root, 'var', 'spiral'), { recursive: true })
  mkdirSync(join(root, 'inbox', 'duty'), { recursive: true })
  mkdirSync(join(root, '.cache', 'session-notes'), { recursive: true })
  const now = NOW.getTime()
  writeFileSync(join(root, 'var', 'spiral', 'events.jsonl'), [
    JSON.stringify({ ts: new Date(now - 60_000).toISOString(), type: 'norma.scan', module: 'norma', session: 's1' }),
    JSON.stringify({ ts: new Date(now - 120_000).toISOString(), type: 'norma.scan', module: 'norma', session: 's1' }),
    JSON.stringify({ ts: new Date(now - 180_000).toISOString(), type: 'norma.scan', module: 'norma', session: 's2' }),
    'bad line',
  ].join('\n'))
  writeFileSync(join(root, 'inbox', 'duty', 'ledger.md'), '- [ ] Закрыть долг по проверке\n- [x] done\n')
  writeFileSync(join(root, '.cache', 'session-notes', 'n1.json'), JSON.stringify({ topic: 'UI', text: 'Добавить вкладку' }))
  return root
}

test('sourceKind marks official docs and warns about unknown domains', () => {
  assert.equal(sourceKind('https://nodejs.org/api/fs.html').kind, 'Официальная документация')
  assert.equal(sourceKind('https://example.test/post').kind, 'проверить вручную')
  assert.equal(sourceKind('').kind, 'без источника')
  assert.equal(sourceKind('not a url').kind, 'проверить вручную')
})

test('addCandidate stores item, rejects bad url, duplicate and empty title', () => {
  const root = rootFixture()
  const item = addCandidate(root, { title: 'Кэш проверок', url: 'https://nodejs.org/api/', why: 'быстрее', gain: 'меньше токенов' }, NOW)
  assert.equal(item.title, 'Кэш проверок')
  assert.equal(item.sourceKind, 'Официальная документация')
  assert.equal(readSelfdev(root).items.length, 1)
  assert.throws(() => addCandidate(root, { title: '' }, NOW), /bad-title/)
  assert.throws(() => addCandidate(root, { title: 'x', url: 'ftp://x' }, NOW), /bad-url/)
  assert.throws(() => addCandidate(root, { title: 'Кэш проверок', url: 'https://nodejs.org/api/' }, NOW), /duplicate/)
})

test('stages require human check and cannot be skipped', () => {
  const root = rootFixture()
  const item = addCandidate(root, { title: 'Идея', why: 'зачем', gain: 'что даст' }, NOW)
  assert.equal(STAGES.length, 3)
  assert.throws(() => setGate(root, { id: item.id, stage: 'test', checked: true }, NOW), /previous-stage-not-checked/)
  const selected = setGate(root, { id: item.id, stage: 'select', checked: true }, NOW)
  assert.equal(selected.gates.select.done, true)
  assert.equal(selected.gates.select.at, NOW.toISOString())
  setGate(root, { id: item.id, stage: 'test', checked: true }, NOW)
  const deployed = setGate(root, { id: item.id, stage: 'deploy', checked: true }, NOW)
  assert.equal(deployed.gates.deploy.done, true)
  const rolled = setGate(root, { id: item.id, stage: 'test', checked: false }, NOW)
  assert.equal(rolled.gates.test.done, false)
  assert.equal(rolled.gates.deploy.done, false, 'unchecking resets later gates')
})

test('snapshot has analysis suggestions from real events and debts', () => {
  const root = rootFixture()
  const snap = selfdevSnapshot(root, NOW.getTime())
  assert.equal(snap.stages.length, 3)
  assert.equal(snap.analysis.events.total, 3)
  assert.equal(snap.analysis.events.sessions, 2)
  assert.equal(snap.analysis.events.topTypes[0].type, 'norma.scan')
  assert.ok(snap.analysis.suggestions.some((s) => s.id === 'events:norma.scan' && /3 раз/.test(s.why)))
  assert.ok(snap.analysis.debts.some((d) => d.includes('Закрыть долг')))
})
