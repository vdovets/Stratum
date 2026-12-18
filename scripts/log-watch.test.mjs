import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isAnomalyLine, failingRuns, scanLogs, freshAnomalies, pruneSeen, buildClerkPrompt, formatReport, clerkChain } from './log-watch.mjs'

test('isAnomalyLine: ловит ошибки, не трогает норму и заголовок', () => {
  assert.equal(isAnomalyLine('ERROR: connection refused'), true)
  assert.equal(isAnomalyLine('  Traceback (most recent call last):'), true)
  assert.equal(isAnomalyLine('not ok 3 - job'), true)
  assert.equal(isAnomalyLine('ошибка при чтении файла'), true)
  assert.equal(isAnomalyLine('=== 2026-12-16T01:00:00+03:00 pr-behind'), false)
  assert.equal(isAnomalyLine('отправлено в тему 7450, message 15630'), false)
  assert.equal(isAnomalyLine(''), false)
})

test('failingRuns: окно since и только ненулевые коды', () => {
  const text = [
    JSON.stringify({ ts: '2026-12-15T10:00:00+03:00', task: 'a', code: 0 }),
    JSON.stringify({ ts: '2026-12-15T11:00:00+03:00', task: 'a', code: 2 }),
    JSON.stringify({ ts: '2026-12-14T11:00:00+03:00', task: 'b', code: 1 }),
    'мусор',
  ].join('\n')
  const inWindow = failingRuns(text, '2026-12-15T00:00:00Z')
  assert.equal(inWindow.length, 1)
  assert.equal(inWindow[0].task, 'a')
  assert.match(inWindow[0].key, /^run:a:/)
  assert.equal(failingRuns(text, '2026-12-01T00:00:00Z').length, 2)
})

test('scanLogs: читает *.log, ключи стабильны, маскирует длинные строки', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lw-'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'pr-behind.log'), '=== 2026-12-16T00:00:00Z pr-behind\nвсё хорошо\nERROR: boom\n')
  const items = scanLogs(dir)
  assert.equal(items.length, 1)
  assert.equal(items[0].task, 'pr-behind')
  assert.match(items[0].key, /^log:pr-behind:/)
})

test('scanLogs: собственный лог log-watch.log не читается', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lw-'))
  writeFileSync(join(dir, 'log-watch.log'), 'Клерк: ошибка при получении данных\n')
  writeFileSync(join(dir, 'pr-behind.log'), 'ERROR: boom\n')
  const items = scanLogs(dir)
  assert.equal(items.length, 1)
  assert.equal(items[0].task, 'pr-behind')
})

test('freshAnomalies: новые, без повторов, лимит', () => {
  const state = { seen: { old: '2026-12-10T00:00:00Z' } }
  const items = [
    { key: 'old', task: 'a', line: 'x' },
    { key: 'n1', task: 'a', line: 'y' },
    { key: 'n1', task: 'a', line: 'y' },
    { key: 'n2', task: 'b', line: 'z' },
  ]
  const fresh = freshAnomalies(items, state, '2026-12-16T00:00:00Z')
  assert.deepEqual(fresh.map((x) => x.key), ['n1', 'n2'])
  assert.equal(freshAnomalies(items, state, '2026-12-16T00:00:00Z', 1).length, 1)
})

test('pruneSeen: старые ключи уходят, свежие остаются', () => {
  const out = pruneSeen({ old: '2026-11-01T00:00:00Z', fresh: '2026-12-15T00:00:00Z' }, '2026-12-16T00:00:00Z')
  assert.deepEqual(Object.keys(out), ['fresh'])
})

test('buildClerkPrompt: секреты вычищены, размер ограничен', () => {
  const anomalies = [{ task: 't', line: 'FAIL token=supersecretvalue123' }]
  const p = buildClerkPrompt({ anomalies, similarByTask: {}, maxChars: 2000 })
  assert.ok(p.redactions >= 1)
  assert.ok(!p.prompt.includes('supersecretvalue123'))
  assert.ok(p.tokensEstimate <= 700)
  const big = buildClerkPrompt({ anomalies: [{ task: 't', line: 'ERROR ' + 'x'.repeat(5000) }], similarByTask: {}, maxChars: 500 })
  assert.equal(big.truncated, true)
  assert.ok(big.chars <= 530)
  assert.ok(big.tokensEstimate <= 160)
})

test('formatReport: задача, похожие, клерк и его недоступность', () => {
  const anomalies = [{ task: 'pr-behind', line: 'ERROR: boom', key: 'k', ts: '2026-12-16T00:00:00Z' }]
  const text = formatReport({
    anomalies,
    similarByTask: { 'pr-behind': [{ path: 'docs/incidents.md', line: 10, text: 'похожий случай' }] },
    clerk: { ok: true, model: 'm', tokens: 350, text: 'Похоже на сбой сети.' },
    sinceIso: '2026-12-15T00:00:00Z',
  })
  assert.match(text, /Сторож регламента: 1 новых сигналов/)
  assert.match(text, /pr-behind: 1/)
  assert.match(text, /docs\/incidents\.md:10/)
  assert.match(text, /Клерк \(m, токенов 350\)/)
  const noClerk = formatReport({ anomalies, similarByTask: {}, clerk: { ok: false, reason: 'HTTP 401' }, sinceIso: '2026-12-15T00:00:00Z' })
  assert.match(noClerk, /Клерк недоступен: HTTP 401/)
  assert.match(noClerk, /похожих не нашлось/)
})

test('clerkChain: облачные ключи первыми, локальный ИИ — фолбэк', () => {
  assert.deepEqual(clerkChain({ hasOpenRouter: true, hasDeepSeek: true, local: true }), ['openrouter', 'deepseek', 'local'])
  assert.deepEqual(clerkChain({ hasOpenRouter: false, hasDeepSeek: false, local: true }), ['local'])
  assert.deepEqual(clerkChain({ hasOpenRouter: true, hasDeepSeek: false, local: false }), ['openrouter'])
  assert.deepEqual(clerkChain({ hasOpenRouter: false, hasDeepSeek: false, local: false }), [])
})
