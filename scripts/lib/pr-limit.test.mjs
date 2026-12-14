import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideLimit, withSessionMarker, countSessionPrs, LIMIT } from './pr-limit.mjs'

const pr = (id, body) => ({ number: id, body })

test('лимит двух PR: считается только своя метка сессии', () => {
  const open = [
    pr(1, 'тело\nsession: s-one'),
    pr(2, 'тело\nsession: s-one'),
    pr(3, 'тело\nsession: s-two'),
    pr(4, 'без метки'),
  ]
  assert.equal(countSessionPrs(open, 's-one'), 2)
  assert.equal(countSessionPrs(open, 's-two'), 1)
  const denied = decideLimit({ openPrs: open, sessionId: 's-one' })
  assert.equal(denied.ok, false)
  assert.match(denied.reason, /2 открытых PR/)
  const own = decideLimit({ openPrs: open, sessionId: 's-two' })
  assert.equal(own.ok, true, 'соседняя сессия лимитом не задушена')
  assert.equal(own.count, 1)
})

test('лимит: обход с причиной ≥8 символов виден, без метки — не применяется', () => {
  const open = [pr(1, 'session: s'), pr(2, 'session: s')]
  const short = decideLimit({ openPrs: open, sessionId: 's', bypass: 'срочно' })
  assert.equal(short.ok, false, 'короткая причина не считается')
  const traced = decideLimit({ openPrs: open, sessionId: 's', bypass: 'держим два PR по плану' })
  assert.equal(traced.ok, true)
  assert.match(traced.reason, /обход лимита/)
  assert.equal(decideLimit({ openPrs: open, sessionId: '' }).ok, true, 'без метки лимит не работает')
})

test('метка сессии ставится в тело один раз', () => {
  const once = withSessionMarker('тело PR', 'sess-1')
  assert.match(once, /session: sess-1/)
  assert.equal(withSessionMarker(once, 'sess-1'), once, 'вторая метка не появляется')
  assert.equal(withSessionMarker('тело', ''), 'тело')
  assert.equal(LIMIT, 2)
})
