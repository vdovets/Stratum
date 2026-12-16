import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classify, metrics, renderReport } from './token-tweaks-ab.mjs'

test('A/B: before/after/mixed and percentage metrics', () => {
  const mk = (first, last, requests, promptSum, outputSum, headerTokens) => ({ first, last, requests, promptSum, outputSum, total: promptSum + outputSum, headerTokens })
  const c = classify([mk(0, 1, 2, 200, 20, 4800), mk(2, 3, 4, 100, 10, 4316), mk(1, 4, 1, 10, 1, 0)], 2)
  assert.equal(c.before.length, 1)
  assert.equal(c.after.length, 1)
  assert.equal(c.mixed.length, 1)
  const a = metrics(c.after)
  assert.equal(a.avgPrompt, 25)
  assert.equal(a.avgSchemaTokens, 4316)
  assert.equal(a.longSessions, 0)
  assert.match(renderReport(c, { afterIso: 'x' }).join('\n'), /-75%/)
})


test('A/B: local AI fallback keeps deterministic report when Ollama is unavailable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-empty-'))
  const r = spawnSync(process.execPath, ['scripts/token-tweaks-ab.mjs', '--days', '30', '--sessions-dir', dir, '--local-ai'], { encoding: 'utf8', env: { ...process.env, OLLAMA_URL: 'http://127.0.0.1:9' }, timeout: 8000 })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /A\/B твиков/)
  assert.match(r.stdout, /Локальная ИИ недоступна|отчёт детерминированный/)
})


test('A/B: galka localAiExplain in var/token-tweaks.json enables local draft without --local-ai', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'ab-root-'))
  mkdirSync(join(root, 'var'), { recursive: true }); writeFileSync(join(root, 'var', 'token-tweaks.json'), JSON.stringify({ localAiEnabled: true, localAiExplain: true }))
  const dir = mkdtempSync(join(tmpdir(), 'ab-empty-'))
  const r = spawnSync(process.execPath, ['scripts/token-tweaks-ab.mjs', '--root', root, '--days', '30', '--sessions-dir', dir], { encoding: 'utf8', env: { ...process.env, OLLAMA_URL: 'http://127.0.0.1:9' }, timeout: 8000 })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /Локальная ИИ недоступна|отчёт детерминированный/)
})
