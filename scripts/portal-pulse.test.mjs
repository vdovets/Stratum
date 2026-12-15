import test from 'node:test'
import assert from 'node:assert/strict'
import { mskNow, pulseState, deepAgeDays } from './portal-pulse.mjs'

test('mskNow: смещение +03:00', () => {
  assert.equal(mskNow(new Date('2026-12-15T22:40:00Z')), '2026-12-16T01:40:00+03:00')
})
test('pulseState: last=now, next=+24ч, interval сохраняется', () => {
  const st = { version: 1, pulse: { last: 'old', next: 'old', interval_hours: 24 }, keep: 1 }
  const out = pulseState(st, '2026-12-16T09:45:00+03:00')
  assert.equal(out.pulse.last, '2026-12-16T09:45:00+03:00')
  assert.equal(out.pulse.next, '2026-12-17T09:45:00+03:00')
  assert.equal(out.keep, 1)
})
test('deepAgeDays: возраст deep-прогона', () => {
  assert.equal(deepAgeDays('2026-12-13T10:45:00+03:00', new Date('2026-12-16T02:00:00Z')), 2)
  assert.equal(deepAgeDays('bad', new Date()), null)
})
