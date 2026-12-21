import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readModels, readSkills, readCacheHealth, loadModelsHealth } from '../e620.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'spiral-e620-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'models-by-task.json'), JSON.stringify({
    updatedAt: '2026-12-21', scheduleFieldModel: false, scheduleNote: 'нет поля model',
    gemini: { used: false, note: 'не использовать' },
    freeOpenRouter: { allowed: 'только A', limits: '20 RPM/50-1000', secretsAllowed: false },
    rules: ['один эксперимент за раз'],
    rows: [{ task: 'Механика', model: 'без модели', class: '—', internal: true, note: '0 токенов' }, { task: 'Gemini', model: 'не использовать', class: '—', note: 'удалён' }],
  }))
  mkdirSync(join(root, '.agents', 'skills', 'a'), { recursive: true })
  writeFileSync(join(root, '.agents', 'skills', 'a', 'SKILL.md'), '---\nname: a\ndescription: короткое описание\n---\nтело скилла\n')
  return root
}

test('readModels: таблица задача→модель, Gemini исключён, расписание без model', () => {
  const root = fixture()
  const m = readModels(root)
  assert.equal(m.present, true)
  assert.equal(m.scheduleFieldModel, false)
  assert.match(m.scheduleNote, /model/)
  assert.equal(m.gemini.used, false)
  assert.equal(m.freeOpenRouter.secretsAllowed, false)
  assert.equal(m.rows.length, 2)
  assert.equal(m.rows[0].model, 'без модели')
  rmSync(root, { recursive: true, force: true })
})

test('readSkills: размер/токены каждого, ленивость, лимит description', () => {
  const root = fixture()
  const s = readSkills(root)
  assert.equal(s.present, true)
  assert.equal(s.count, 1)
  assert.equal(s.rows[0].name, 'a')
  assert.equal(s.rows[0].lazy, true)
  assert.ok(s.rows[0].catalogTokens >= 1)
  assert.ok(s.rows[0].fullTokens >= 1)
  assert.equal(s.catalogChars, s.rows[0].catalogChars)
  assert.match(s.note, /лениво/)
  assert.deepEqual(s.errors, [])
  const s2 = readSkills(root, { descLimit: 3 })
  assert.ok(s2.errors.some((e) => /description/.test(e)))
  rmSync(root, { recursive: true, force: true })
})

test('readCacheHealth: нет снимка — честно пусто; снимок читается', () => {
  const root = fixture()
  const none = readCacheHealth(root)
  assert.equal(none.present, false)
  assert.match(none.note, /нет снимка/)
  mkdirSync(join(root, 'var'), { recursive: true })
  writeFileSync(join(root, 'var', 'cache-health.json'), JSON.stringify({ schema: 'cache-health/1', requests: 3, cacheReadSharePct: 80, hitPct: 90 }))
  const some = readCacheHealth(root)
  assert.equal(some.present, true)
  assert.equal(some.hitPct, 90)
  rmSync(root, { recursive: true, force: true })
})

test('loadModelsHealth: собирает models/cache/skills без ложных данных', () => {
  const root = fixture()
  const all = loadModelsHealth(root)
  assert.equal(all.schema, 'models-health/1')
  assert.equal(all.models.present, true)
  assert.equal(all.cache.present, false)
  assert.equal(all.skills.present, true)
  assert.match(all.note, /честные данные/)
  rmSync(root, { recursive: true, force: true })
})
