import test from 'node:test'
import assert from 'node:assert/strict'

import { mergeOverride, meaningfulLines, START, END } from '../patch-merge.mjs'

const BLOCK = `- id: stratum-control
  name: '@stratum/control'
  config:
    dir: /home/u/dsh/audit
`
const TEMPLATE = `# Your patch layer for this dsh profile, applied after every bundle layer:
# a top-level YAML array of loader patch entries.
[]
`

test('штатный пустой патч `[]` заменяется списком, а не дополняется', () => {
  const text = mergeOverride(TEMPLATE, BLOCK)
  const meaningful = meaningfulLines(text)
  assert.deepEqual(meaningful.slice(0, 3), ['- id: stratum-control', "name: '@stratum/control'", 'config:'])
  assert.equal(meaningful.includes('[]'), false)
  assert.match(text, new RegExp(START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.ok(text.includes(END))
})

test('пустой файл профиля — тоже валидный вход', () => {
  const text = mergeOverride('', BLOCK)
  assert.deepEqual(meaningfulLines(text).slice(0, 1), ['- id: stratum-control'])
})

test('повторное слияние идемпотентно: один блок, без дублей', () => {
  const once = mergeOverride(TEMPLATE, BLOCK)
  const twice = mergeOverride(once, BLOCK)
  assert.equal(twice, once)
  assert.equal(twice.split(START).length - 1, 1)
})

test('новый блок заменяет старый, чужие строки списка остаются', () => {
  const old = `${BLOCK.replace('/home/u/dsh/audit', '/old')}`
  const extra = '- id: keep-me\n  disabled: true\n'
  const text = mergeOverride(`${extra}${START}\n${old}${END}\n`, BLOCK)
  assert.match(text, /id: keep-me/)
  assert.match(text, /\/home\/u\/dsh\/audit/)
  assert.doesNotMatch(text, /\/old/)
  assert.equal(text.split(START).length - 1, 1)
})

test('чужой непустой формат — отказ, файл не портится', () => {
  assert.throws(() => mergeOverride('some: mapping\n', BLOCK), /не в виде списка/)
})

test('пустой блок — отказ, а не пустой слой', () => {
  assert.throws(() => mergeOverride(TEMPLATE, '   \n'), /пустой блок/)
})
