import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateSkillText, checkSkills } from './skills-check.mjs'
import { fileURLToPath } from 'node:url'

const valid = (name = 'demo') => `---\nname: ${name}\ndescription: Короткое описание.\nwhenToUse: Когда нужно.\n---\n\n# Демо\n`

test('валидный фронтматтер проходит', () => {
  const r = validateSkillText(valid('demo'), { dirName: 'demo' })
  assert.equal(r.ok, true, r.errors.join('; '))
  assert.equal(r.meta.name, 'demo')
})

test('дубль ключа ловится (случай goal-plan)', () => {
  const text = `---\nname: goal-plan\nname: goal-plan\ndescription: Цель.\n---\n# x\n`
  const r = validateSkillText(text, { dirName: 'goal-plan' })
  assert.equal(r.ok, false)
  assert.match(r.errors.join('; '), /дубль ключа «name»/)
})

test('двоеточие в значении без кавычек ловится (случай zodchy)', () => {
  const text = `---\nname: zodchy\ndescription: «Зодчий»: карточка идеи.\n---\n# x\n`
  const r = validateSkillText(text, { dirName: 'zodchy' })
  assert.equal(r.ok, false)
  assert.match(r.errors.join('; '), /двоеточие/)
  const quoted = `---\nname: zodchy\ndescription: "«Зодчий»: карточка идеи."\n---\n# x\n`
  assert.equal(validateSkillText(quoted, { dirName: 'zodchy' }).ok, true)
})

test('name != каталог и длинное description — ошибки', () => {
  assert.equal(validateSkillText(valid('other'), { dirName: 'demo' }).ok, false)
  const long = `---\nname: demo\ndescription: ${'а'.repeat(140)}\n---\n# x\n`
  assert.equal(validateSkillText(long, { dirName: 'demo' }).ok, false)
})

test('checkSkills: все проектные скилы валидны и считаются', () => {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
  const res = checkSkills(root)
  assert.equal(res.ok, true, res.errors.join('\n'))
  assert.ok(res.checked >= 14, `проверено ${res.checked}`)
})

test('checkSkills: ловит битый скил в фикстуре', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-check-'))
  mkdirSync(join(root, '.agents', 'skills', 'bad'), { recursive: true })
  writeFileSync(join(root, '.agents', 'skills', 'bad', 'SKILL.md'), `---\nname: bad\nname: bad\ndescription: x\n---\n# x\n`)
  const res = checkSkills(root)
  assert.equal(res.ok, false)
  assert.match(res.errors.join('\n'), /bad/)
})
