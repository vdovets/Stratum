import test from 'node:test'
import assert from 'node:assert/strict'
import { mskNow, pulseState, deepAgeDays, upsertPortalPulseDebt } from './portal-pulse.mjs'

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

test('upsertPortalPulseDebt: та же проблема с (9)(10)(11) сворачивается в одну строку', () => {
  const before = [
    '- [ ] P2. 2026-12-22: пульс портала — глубокий прогон старше 8 дн. (9) — /var/log/reglament-portal-pulse.log',
    '- [ ] P1. 2026-12-22: другой долг',
    '- [ ] P2. 2026-12-23: пульс портала — глубокий прогон старше 8 дн. (10) — /var/log/reglament-portal-pulse.log',
    '- [ ] P2. 2026-12-24: пульс портала — глубокий прогон старше 8 дн. (11) — /var/log/reglament-portal-pulse.log',
    '',
  ].join('\n')
  const after = upsertPortalPulseDebt(before, '2026-12-25', 'глубокий прогон старше 8 дн. (12)')
  const rows = after.split('\n').filter(line => line.includes('пульс портала'))
  assert.equal(rows.length, 1)
  assert.match(rows[0], /^- \[ \] P2\. 2026-12-25: пульс портала — глубокий прогон старше 8 дн\. \(12\) — \/var\/log\/reglament-portal-pulse\.log$/)
  assert.ok(after.includes('- [ ] P1. 2026-12-22: другой долг'))
  assert.ok(after.endsWith('\n'))
})

test('upsertPortalPulseDebt: повторный вызов в тот же день ничего не меняет', () => {
  const before = '- [ ] P2. 2026-12-24: пульс портала — глубокая сборка (3) — /var/log/reglament-portal-pulse.log\n'
  const once = upsertPortalPulseDebt(before, '2026-12-24', 'глубокая сборка (3)')
  assert.equal(upsertPortalPulseDebt(once, '2026-12-24', 'глубокая сборка (3)'), once)
})

test('upsertPortalPulseDebt: новая проблема добавляется, старая остаётся', () => {
  const before = '- [ ] P2. 2026-12-23: пульс портала — глубокая сборка (3) — /var/log/reglament-portal-pulse.log\n'
  const after = upsertPortalPulseDebt(before, '2026-12-24', 'ссылки-check: 2 битые')
  const rows = after.split('\n').filter(line => line.includes('пульс портала'))
  assert.equal(rows.length, 2)
  assert.match(rows[1], /ссылки-check: 2 битые/)
  assert.match(after, /2026-12-23: пульс портала — глубокая сборка/)
})
