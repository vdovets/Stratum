import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeAgents, buildReport, shortText } from '../core.mjs'

test('analyzeAgents: размер, строки и разделы', () => {
  const a = analyzeAgents('# П\n\n## Раздел\n' + 'x'.repeat(500) + '\n')
  assert.equal(a.lines, 5)
  assert.equal(a.sections, 1)
  assert.equal(a.ok, true)
})

test('analyzeAgents: раздутый раздел и отсутствие ссылки', () => {
  const a = analyzeAgents('## Огромный\n' + 'y'.repeat(2500) + '\n')
  assert.equal(a.tooBig.length, 1)
  assert.equal(a.noLink.length, 1)
  assert.equal(a.ok, false)
  assert.match(buildReport(a, [{ hash: 'abcdef1', bytes: 3000 }]), /РАЗДУТ/)
  assert.match(shortText(a), /РАЗДУТ/)
})
