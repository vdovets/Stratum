import test from 'node:test'
import assert from 'node:assert/strict'
import { parseServices, ensureRestartPolicy } from './plane-restart-policy.mjs'

const SAMPLE = `services:
  web:
    image: web:1
    environment:
      FOO: bar
  db:
    image: db:1
    restart: always
    volumes:
      - data:/data
  mq:
    image: mq:1
volumes:
  data:
`

test('parseServices: сервисы и текущая политика', () => {
  const svcs = parseServices(SAMPLE)
  assert.deepEqual(svcs.map((s) => [s.name, s.restart]), [['web', null], ['db', 'always'], ['mq', null]])
})

test('ensureRestartPolicy: добавляет и заменяет политику, идемпотентно', () => {
  const first = ensureRestartPolicy(SAMPLE)
  assert.equal(first.changed.length, 3)
  const actions = Object.fromEntries(first.changed.map((c) => [c.name, c.action]))
  assert.deepEqual(actions, { web: 'add', db: 'replace', mq: 'add' })
  const svcs = parseServices(first.text)
  assert.ok(svcs.every((s) => s.restart === 'unless-stopped'))
  assert.ok(first.text.includes('  web:\n    restart: unless-stopped\n    image: web:1'))
  assert.ok(first.text.includes('    restart: unless-stopped\n    volumes:'), 'старый restart заменён, не добавлен')
  const second = ensureRestartPolicy(first.text)
  assert.equal(second.changed.length, 0)
  assert.equal(second.text, first.text)
})

test('ensureRestartPolicy: без services — ошибка', () => {
  assert.throws(() => ensureRestartPolicy('networks:\n  x:\n'), /services not found/)
})
