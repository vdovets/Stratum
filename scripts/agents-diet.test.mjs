import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeAgents, buildReport } from './agents-diet.mjs'

test('analyzeAgents: считает размер, строки, токены и разделы', () => {
  const text = '# П\n\n## Раздел\n' + 'x'.repeat(500) + '\n'
  const a = analyzeAgents(text)
  assert.equal(a.bytes, Buffer.byteLength(text, 'utf8'))
  assert.equal(a.sections, 1)
  assert.ok(a.tokens > 0)
  assert.equal(a.lines, 5)
  assert.equal(a.ok, true)
})

test('analyzeAgents: ловит раздутый раздел и отсутствие ссылки', () => {
  const text = '## Огромный\n' + 'y'.repeat(2500) + '\n'
  const a = analyzeAgents(text)
  assert.equal(a.tooBig.length, 1)
  assert.equal(a.noLink.length, 1)
  assert.equal(a.ok, false)
  const report = buildReport(a, [{ hash: 'abcdef1', bytes: 3000 }])
  assert.match(report, /РАЗДУТ/)
  assert.match(report, /Сверх лимита секции/)
  assert.match(report, /Больше 500 байт без ссылки/)
  assert.match(report, /abcdef1 3000/)
})
