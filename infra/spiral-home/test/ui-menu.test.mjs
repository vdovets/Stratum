import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rulesSnapshot, skillsSnapshot, tasksSnapshot } from '../index.js'

const client = readFileSync(join(import.meta.dirname, '..', 'client.js'), 'utf8')

test('Spiral UI shows rules, skills and tasks inside its tabs', () => {
  for (const id of ['rules', 'skills', 'tasks']) {
    assert.ok(client.includes(`id: '${id}'`), 'tab ' + id)
  }
  assert.ok(client.includes("title: 'Правила'"))
  assert.ok(client.includes("title: 'Скилы'"))
  assert.ok(client.includes("title: 'Задачи'"))
  assert.ok(client.includes("'data-spiral-' + kind"))
  assert.ok(client.includes('snapshot.rules'))
  assert.ok(client.includes('snapshot.skills'))
  assert.ok(client.includes('snapshot.tasks'))
})

test('sidebar menu hides all entries except Spiral UI and session manager', () => {
  assert.ok(client.includes('ONLY_SPIRAL_MENU_CSS'))
  assert.ok(client.includes('panelEntry'))
  assert.ok(client.includes('button[aria-label="Spiral UI"]'))
  assert.ok(client.includes('moreAnchor'))
  assert.ok(client.includes('aria-label*="сессий"'), 'исключение для «Менеджер сессий»')
})

test('snapshots read rules, skills and tasks', () => {
  const root = mkdtempSync(join(tmpdir(), 'spiral-ui-'))
  mkdirSync(join(root, 'docs', 'rules'), { recursive: true })
  writeFileSync(join(root, 'docs', 'rules', 'registry.json'), JSON.stringify({ rules: [{ id: 'R-1', rule: 'правило', doc: 'docs/x.md', check: 'test', kind: 'p1' }] }))
  mkdirSync(join(root, '.agents', 'skills', 'demo'), { recursive: true })
  writeFileSync(join(root, '.agents', 'skills', 'demo', 'SKILL.md'), '---\nname: demo\ndescription: Демо-скил\nwhenToUse: всегда\n---\n\n# demo\n')
  mkdirSync(join(root, 'docs', 'tasks'), { recursive: true })
  writeFileSync(join(root, 'docs', 'tasks', 'registry.json'), JSON.stringify({ tasks: [{ id: 't1', title: 'Задача', kind: 'host', unit: 'x.timer', schedule: '05:00', note: 'n' }] }))
  assert.deepEqual(rulesSnapshot(root)[0].id, 'R-1')
  assert.equal(skillsSnapshot(root)[0].name, 'demo')
  assert.equal(skillsSnapshot(root)[0].description, 'Демо-скил')
  assert.equal(tasksSnapshot(root)[0].title, 'Задача')
})
