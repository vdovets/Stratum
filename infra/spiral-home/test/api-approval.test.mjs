import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApproval, decideApproval, consumeApproval, listApprovals, APPROVAL_FILE } from '../api-approval.mjs'
import { approvalHandlers } from '../api-write.mjs'
import { runCli } from '../../../scripts/api-approval.mjs'

const tmpRoot = () => mkdtempSync(join(tmpdir(), 'stratum-approval-'))

test('approval: pending нельзя использовать до allow; allow — one-shot и привязка к действию', () => {
  const root = tmpRoot(); const now = 1000
  const created = createApproval(root, { action: 'reglament-propose:t1', reason: 'draft unit', now })
  assert.equal(created.ok, true); assert.equal(created.approval.status, 'pending')
  const id = created.approval.id
  assert.equal(consumeApproval(root, id, 'reglament-propose:t1', { now }).error, 'not-approved')
  assert.equal(decideApproval(root, id, 'allow', { now: now + 1 }).approval.status, 'allowed-once')
  assert.equal(consumeApproval(root, id, 'other-action', { now: now + 2 }).error, 'action-mismatch')
  assert.equal(consumeApproval(root, id, 'reglament-propose:t1', { now: now + 3 }).ok, true)
  assert.equal(consumeApproval(root, id, 'reglament-propose:t1', { now: now + 4 }).error, 'already-used')
  assert.equal(listApprovals(root, { now: now + 5 }).items[0].status, 'consumed')
})

test('approval: reject, expiration and corrupt store fail closed', () => {
  const root = tmpRoot(); const now = 1000
  const a = createApproval(root, { action: 'x', reason: 'r', now }).approval
  assert.equal(decideApproval(root, a.id, 'reject', { now: now + 1 }).ok, true)
  assert.equal(consumeApproval(root, a.id, 'x', { now: now + 2 }).error, 'rejected')
  const b = createApproval(root, { action: 'x', reason: 'r', now, ttlMs: 1000 }).approval
  assert.equal(decideApproval(root, b.id, 'allow', { now: now + 2000 }).error, 'expired')
  const c = createApproval(root, { action: 'x', reason: 'r', now }).approval
  assert.equal(decideApproval(root, c.id, 'allow', { now: now + 1 }).ok, true)
  assert.equal(consumeApproval(root, c.id, 'x', { now: now + 1000000 }).error, 'expired')
  writeFileSync(join(root, APPROVAL_FILE), '{broken')
  assert.equal(createApproval(root, { action: 'x', reason: 'r', now }).error, 'store-corrupt')
  assert.equal(consumeApproval(root, c.id, 'x', { now }).error, 'store-corrupt')
})

test('approval CLI: request/allow/list', () => {
  const root = tmpRoot()
  const req = runCli(['--request', 'reglament-propose:t9', '--reason', 'test'], { root })
  assert.equal(req.code, 0); const id = req.body.approval.id
  assert.equal(runCli(['--list'], { root }).body.items.length, 1)
  assert.equal(runCli(['--allow', id, '--note', 'ok'], { root }).body.approval.status, 'allowed-once')
  assert.equal(runCli(['--bogus'], { root }).code, 2)
})

test('api write: без approval 428, до allow 409, после allow запись один раз', async () => {
  const root = tmpRoot(); const seen = []
  const proposeRoute = { fetch: async (req) => { seen.push(await req.json()); return new Response(JSON.stringify({ ok: true, created: true }), { status: 200, headers: { 'content-type': 'application/json' } }) } }
  const h = approvalHandlers({ root, proposeRoute })
  const post = (body) => new Request('http://local/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  let res = await h.reglamentPropose(post({ taskId: 't1', confirm: true }))
  assert.equal(res.status, 428)
  res = await h.approvalRequest(post({ action: 'reglament-propose:t1', reason: 'unit' }))
  assert.equal(res.status, 201); const id = (await res.json()).approval.id
  res = await h.reglamentPropose(post({ taskId: 't1', confirm: true, approvalId: id }))
  assert.equal(res.status, 409); assert.equal((await res.json()).code, 'not-approved'); assert.equal(seen.length, 0)
  assert.equal(decideApproval(root, id, 'allow').ok, true)
  res = await h.reglamentPropose(post({ taskId: 't1', confirm: true, approvalId: id }))
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true, created: true }); assert.deepEqual(seen, [{ taskId: 't1', confirm: true }])
  res = await h.reglamentPropose(post({ taskId: 't1', confirm: true, approvalId: id }))
  assert.equal(res.status, 409); assert.equal((await res.json()).code, 'already-used'); assert.equal(seen.length, 1)
})
