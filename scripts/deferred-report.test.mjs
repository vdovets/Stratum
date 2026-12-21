import test from 'node:test'
import assert from 'node:assert/strict'
import { parseJournalText, summarize, renderReport } from './deferred-report.mjs'

const header = (model, tools) => JSON.stringify({ type: 'request/header', data: { header: { config: { provider: 'deepseek-official', model }, tools: tools.map((name) => ({ name, description: 'описание', parameters: {} })) } } })
const call = (name) => JSON.stringify({ type: 'tool/call', data: { name } })
const dev = (blocks) => JSON.stringify({ type: 'developer/message', data: { message: { content: blocks } } })

test('parseJournalText: первая/последняя шапка, tool_search и tool-addition', () => {
  const text = [
    header('deepseek-flash', ['bash', 'read']),
    '{битый json',
    call('tool_search'),
    dev([{ type: 'tool-addition', toolName: 'schedule_create' }, { type: 'tool-removal', toolName: 'x' }]),
    header('deepseek-flash', ['bash', 'read', 'schedule_create']),
  ].join('\n')
  const row = parseJournalText(text)
  assert.equal(row.provider, 'deepseek-official')
  assert.equal(row.model, 'deepseek-flash')
  assert.equal(row.firstTools, 2)
  assert.ok(row.firstTokens > 0)
  assert.equal(row.lastTools, 3)
  assert.equal(row.searches, 1)
  assert.equal(row.additions, 1)
  assert.equal(row.removals, 1)
  assert.deepEqual(row.addedNames, ['schedule_create'])
})

test('summarize/renderReport: flash и другие модели, порог выгоды', () => {
  const flash = { provider: 'deepseek-official', model: 'deepseek-flash', firstTools: 12, firstTokens: 4300, lastTools: 12, lastTokens: 4300, searches: 1, additions: 2, removals: 0, addedNames: [] }
  const pro = { provider: 'deepseek-official', model: 'deepseek-v4-pro', firstTools: 30, firstTokens: 15000, lastTools: 30, lastTokens: 15000, searches: 0, additions: 0, removals: 0, addedNames: [] }
  const s = summarize([flash, pro])
  assert.equal(s.total, 2)
  assert.equal(s.flash.sessions, 1)
  assert.equal(s.other.sessions, 1)
  assert.equal(s.flash.toolSearchSessions, 1)
  assert.equal(s.flash.thresholdSessions, 1)
  assert.equal(s.other.thresholdSessions, 1)
  assert.equal(s.byModel['deepseek-flash'], 1)
  const text = renderReport(s).join('\n')
  assert.match(text, /flash 1, другие 1/)
  assert.match(text, /tool_search/)
  assert.match(text, /порог выгоды/)
})
