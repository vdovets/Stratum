import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPrForTask } from './reglament-propose.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'reglament-propose-'))
  const home = mkdtempSync(join(tmpdir(), 'reglament-propose-home-'))
  mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
  mkdirSync(join(root, 'infra', 'reglament'), { recursive: true })
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(root, 'infra', 'reglament', 'pr-behind.service'), '[Unit]\nDescription=x\n[Service]\nExecStart=/bin/true\n')
  writeFileSync(join(root, 'infra', 'reglament', 'pr-behind.timer'), '[Unit]\nDescription=x\n[Timer]\nOnCalendar=*-*-* *:15:00\nUnit=pr-behind.service\n')
  writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [{ id: 'watch', title: 'Механическая сводка', kind: 'dsh', sessionTitle: 'Сводка', schedule: 'ежедневно 09:00', command: 'node scripts/report.mjs --tg' }] }))
  writeFileSync(join(home, 'storages', 'schedule.json'), JSON.stringify({ tables: { tasks: { s1: { status: 'active', record: { id: 's1', title: 'Сводка' } } } } }))
  return { root, home }
}

test('createPrForTask: без --confirm отказ, дубль DSH запрещён', () => {
  const { root, home } = fixture()
  const a = createPrForTask(root, 'watch', { confirm: false, home })
  assert.equal(a.ok, false)
  assert.match(a.error, /--confirm/)
  const b = createPrForTask(root, 'watch', { confirm: true, home })
  assert.equal(b.ok, false)
  assert.match(b.error, /DSH-расписание/)
})

test('createPrForTask: без задачи — ошибка', () => {
  const { root, home } = fixture()
  const r = createPrForTask(root, 'nope', { confirm: true, home })
  assert.equal(r.ok, false)
  assert.match(r.error, /нет задачи/)
})
