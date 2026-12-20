#!/usr/bin/env node
import test from 'node:test'
import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { auditCounters, collectAudit, FINAL_STATUS } from './counters-guard.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GOOD_PORTAL = [
  "LEDGER = os.path.join(REPO, 'inbox', 'duty', 'ledger.md')",
  'def ledger_stats(text):',
  'def _ledger_body():',
  "'Бэклог (история)'",
].join('\n')
const GOOD_DEPLOY = 'inbox/duty/ledger.md $HBUILD/inbox/duty/ledger.md'
const GOOD_BACKLOG = 'Канон очереди — inbox/duty/ledger.md'
const base = {
  registryIds: ['a', 'b'],
  statusTasks: [{ id: 'a' }, { id: 'b' }],
  portalBuild: GOOD_PORTAL,
  deployScript: GOOD_DEPLOY,
  backlogText: GOOD_BACKLOG,
  ledgerText: '- [ ] P2. 2026-12-01: один\n- [ ] P3. 2026-12-02: два\n',
}

test('страж: эталон проходит', () => {
  const result = auditCounters(base)
  assert.equal(result.ok, true, result.errors.join('; '))
  assert.deepEqual(result.summary.ledger, { open: 2, total: 2, closedRefs: 0 })
})

test('страж: ledger с закрытием по ссылке уменьшает счётчик', () => {
  const result = auditCounters({
    ...base,
    ledgerText: '- [ ] P2. 2026-12-01: один\n- [x] P2. 2026-12-02 (1): ЗАКРЫТО\n',
  })
  assert.equal(result.ok, true, result.errors.join('; '))
  assert.equal(result.summary.ledger.open, 0)
  assert.equal(result.summary.ledger.closedRefs, 1)
})

test('страж: активная карточка с завершённым или пустым статусом — ошибка', () => {
  for (const status of ['выложено 1.2', 'готово', 'завершена', '']) {
    const result = auditCounters({ ...base, cards: [{ file: 'x.md', state: 'active', status }] })
    assert.equal(result.ok, false)
    assert.ok(result.errors.some((e) => e.includes('активная карточка')), status)
  }
})

test('страж: завершённые статусы распознаются', () => {
  for (const status of ['выложено 1.2', 'готово', 'завершена', 'влито', 'архив']) {
    assert.equal(FINAL_STATUS.test(status), true, status)
  }
  assert.equal(FINAL_STATUS.test('в работе'), false)
})

test('страж: неполный status.json и старая привязка портала к backlog — ошибки', () => {
  const missing = auditCounters({ ...base, statusTasks: [{ id: 'a' }] })
  assert.equal(missing.ok, false)
  assert.ok(missing.errors.some((e) => e.includes('не покрывает')))
  const old = auditCounters({
    ...base,
    portalBuild: "очередь из <code>docs/backlog.md</code>\n",
  })
  assert.equal(old.ok, false)
  assert.ok(old.errors.some((e) => e.includes('устаревшего backlog')))
})

test('страж: deploy без ledger и отсутствие ledger при --require-ledger — ошибки', () => {
  const noDeploy = auditCounters({ ...base, deployScript: '' })
  assert.equal(noDeploy.ok, false)
  const noLedger = auditCounters({ ...base, ledgerText: null, requireLedger: true })
  assert.equal(noLedger.ok, false)
  assert.ok(noLedger.errors.some((e) => e.includes('ledger недоступен')))
  const soft = auditCounters({ ...base, ledgerText: null })
  assert.equal(soft.ok, true, soft.errors.join('; '))
})

test('страж: на репозитории зелёный (статусы полны, портал на ledger)', () => {
  const result = collectAudit({ root: ROOT })
  assert.equal(result.ok, true, result.errors.join('; '))
  assert.ok(result.summary.registry >= 33)
  assert.equal(result.summary.status, result.summary.registry)
})
