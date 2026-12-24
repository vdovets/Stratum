import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('journal-slot-check.timer: 01:15/13:15 МСК (Europe/Moscow), как в реестре', () => {
  const timer = readFileSync(new URL('../infra/reglament/journal-slot-check.timer', import.meta.url), 'utf8')
  assert.match(timer, /^OnCalendar=\*-\*-\* 01,13:15:00 Europe\/Moscow$/m)
  const registry = JSON.parse(readFileSync(new URL('../docs/tasks/registry.json', import.meta.url), 'utf8'))
  const text = JSON.stringify(registry)
  assert.ok(text.includes('01:15 и 13:15 МСК'), 'реестр обещает 01:15/13:15 МСК')
})
