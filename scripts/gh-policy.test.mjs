/**
 * @file scripts/gh-policy.test.mjs
 * @role Решение об авто-мерже: опасные пути важнее зелёных проверок, явные флаги — сильнее.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { dangerFiles, shouldAutoMerge } from './lib/gh-policy.mjs'

test('dangerFiles: защита репозитория, инфраструктура, правила агента, деплой, секреты', () => {
  assert.deepEqual(dangerFiles(['projects/tgbridge/src/a.js', 'docs/x.md']), [])
  for (const file of ['.github/workflows/x.yml', 'infra/portal/nginx.conf', 'AGENTS.md',
    'scripts/deploy-tgbridge.sh', 'secrets/gh-token']) {
    assert.equal(dangerFiles([file]).length, 1, file)
  }
})

test('shouldAutoMerge: feat/fix без опасных путей — авто', () => {
  assert.equal(shouldAutoMerge({ files: ['projects/tgbridge/src/a.js'] }).auto, true)
})

test('shouldAutoMerge: опасный путь — только владелец', () => {
  const decision = shouldAutoMerge({ files: ['docs/a.md', 'infra/x.yml'] })
  assert.equal(decision.auto, false)
  assert.match(decision.reason, /infra\/x\.yml/)
})

test('shouldAutoMerge: явные флаги сильнее путей', () => {
  assert.equal(shouldAutoMerge({ explicitAuto: true, files: ['infra/x.yml'] }).auto, true)
  assert.equal(shouldAutoMerge({ noAuto: true, files: ['docs/a.md'] }).auto, false)
})

test('shouldAutoMerge: не знаем файлы — не рискуем', () => {
  const decision = shouldAutoMerge({ files: null })
  assert.equal(decision.auto, false)
  assert.match(decision.reason, /не удалось/)
})
