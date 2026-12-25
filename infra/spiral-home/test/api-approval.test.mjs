import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApproval, decideApproval, consumeApproval, listApprovals, pendingApprovals, APPROVAL_FILE } from '../api-approval.mjs'
import { approvalHandlers, approvalDecideHandler } from '../api-write.mjs'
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

test('approval: Telegram-уведомление — allow/reject применяются, unavailable/ошибка оставляют pending', async () => {
  const { resolveTelegramApproval, telegramApprovalPayload } = await import('../api-approval-notify.mjs')
  const root = tmpRoot()
  const now = 5000
  const created = createApproval(root, { action: 'reglament-propose:t1', reason: 'telegram unit', now })
  const calls = []
  const fetchAllow = async (_url, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ outcome: 'allowed-once' }) } }
  const resolved = await resolveTelegramApproval({ root, approval: created.approval, fetchImpl: fetchAllow, now: () => now + 1 })
  assert.equal(resolved.ok, true)
  assert.equal(resolved.outcome, 'allowed-once')
  assert.equal(calls[0].toolName, 'api-v1-approval')
  assert.match(calls[0].reason, /API v1 запись: reglament-propose:t1/)
  assert.equal(listApprovals(root, { now: now + 1 }).items.find((a) => a.id === created.approval.id).status, 'allowed-once')
  const second = createApproval(root, { action: 'reglament-propose:t2', reason: 'second', now: now + 2 })
  const rejected = await resolveTelegramApproval({ root, approval: second.approval, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ outcome: 'rejected' }) }), now: () => now + 3 })
  assert.equal(rejected.outcome, 'rejected')
  assert.equal(listApprovals(root, { now: now + 3 }).items.find((a) => a.id === second.approval.id).status, 'rejected')
  const third = createApproval(root, { action: 'reglament-propose:t3', reason: 'third', now: now + 4 })
  const unavailable = await resolveTelegramApproval({ root, approval: third.approval, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ outcome: 'unavailable' }) }), now: () => now + 5 })
  assert.equal(unavailable.ok, false)
  assert.equal(listApprovals(root, { now: now + 5 }).items.find((a) => a.id === third.approval.id).status, 'pending')
  const failed = await resolveTelegramApproval({ root, approval: third.approval, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }), now: () => now + 6 })
  assert.equal(failed.ok, false)
  assert.equal(listApprovals(root, { now: now + 6 }).items.find((a) => a.id === third.approval.id).status, 'pending')
  const fourth = createApproval(root, { action: 'reglament-propose:t4', reason: 'fourth', now: now + 7 })
  assert.equal(decideApproval(root, fourth.approval.id, 'reject', { now: now + 7 }).ok, true)
  const late = await resolveTelegramApproval({ root, approval: fourth.approval, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ outcome: 'allowed-once' }) }), now: () => now + 8 })
  assert.equal(late.ok, false)
  assert.equal(listApprovals(root, { now: now + 8 }).items.find((a) => a.id === fourth.approval.id).status, 'rejected')
  const payload = telegramApprovalPayload({ action: 'a', reason: 'b' })
  assert.equal(payload.toolName, 'api-v1-approval')
})

test('approvalHandlers: notifyApproval вызывается после создания и не блокирует ответ', async () => {
  const root = tmpRoot()
  const calls = []
  const h = approvalHandlers({
    root,
    proposeRoute: { fetch: async () => new Response('{}') },
    notifyApproval: (args) => { calls.push(args); return new Promise(() => {}) },
  })
  const res = await h.approvalRequest(new Request('http://local/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'a', reason: 'b' }) }))
  assert.equal(res.status, 201)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].approval.action, 'a')
})


test('approval web: pendingApprovals c reason, decide handler пишет owner-web и one-shot', async () => {
  const root = tmpRoot(); const now = 9000
  const a = createApproval(root, { action: 'reglament-propose:t1', reason: 'веб-запрос', now }).approval
  const pending = pendingApprovals(root, { now: now + 1 })
  assert.equal(pending.ok, true)
  assert.equal(pending.items.length, 1)
  assert.equal(pending.items[0].reason, 'веб-запрос')
  assert.equal(pending.items[0].status, 'pending')
  const decide = approvalDecideHandler({ root, now: () => now + 1 })
  const post = (body) => new Request('http://local/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  let res = await decide(post({ id: a.id, decision: 'allow' }))
  assert.equal(res.status, 200)
  assert.equal((await res.json()).approval.status, 'allowed-once')
  assert.equal(pendingApprovals(root, { now: now + 2 }).items.length, 0)
  assert.equal(JSON.parse(readFileSync(join(root, APPROVAL_FILE), 'utf8')).items.find((x) => x.id === a.id).decidedBy, 'owner-web')
  res = await decide(post({ id: a.id, decision: 'reject' }))
  assert.equal(res.status, 409)
  assert.equal((await res.json()).error, 'not-pending')
  res = await decide(post({ id: a.id, decision: 'maybe' }))
  assert.equal(res.status, 400)
  res = await decide(post({ id: 'apr-0000000000000000', decision: 'reject' }))
  assert.equal(res.status, 404)
  assert.equal(listApprovals(root, { now: now + 3 }).items[0].reason, undefined)
})
