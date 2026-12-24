/**
 * @file scripts/portal-block.test.mjs
 * @role Тесты общего helper блоков портала: экранирование, поиск/замена/проверка, CLI-выход.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { escapeCell, blockBounds, checkBlock, replaceBlock, cliFail, cliUsage } from './lib/portal-block.mjs'

const START = '<!-- x:start -->'
const END = '<!-- x:end -->'

test('escapeCell экранирует вертикальные черты', () => {
  assert.equal(escapeCell('a|b'), 'a\\|b')
  assert.equal(escapeCell(42), '42')
})

test('blockBounds находит только корректные маркеры', () => {
  const page = `до\n${START}\nтело\n${END}\nпосле`
  const b = blockBounds(page, START, END)
  assert.ok(b)
  assert.equal(page.slice(b.start, b.end), `${START}\nтело\n${END}`)
  assert.equal(blockBounds(page, END, START), null)
  assert.equal(blockBounds('без маркеров', START, END), null)
})

test('checkBlock: пусто при совпадении, причины при отсутствии/устаревании', () => {
  const block = `${START}\nновое\n${END}`
  const page = `до\n${block}\nпосле`
  assert.equal(checkBlock(page, { start: START, end: END, block, missing: 'нет', stale: 'старо' }), '')
  assert.equal(checkBlock(page, { start: START, end: END, block: block.replace('новое', 'старое'), missing: 'нет', stale: 'старо' }), 'старо')
  assert.equal(checkBlock('без', { start: START, end: END, block, missing: 'нет', stale: 'старо' }), 'нет')
})

test('replaceBlock: заменяет блок, дописывает при append или бросает без маркеров', () => {
  const block = `${START}\nновое\n${END}`
  const page = `до\n${START}\nстарое\n${END}\nпосле`
  assert.equal(replaceBlock(page, { start: START, end: END, block }), `до\n${block}\nпосле`)
  assert.equal(replaceBlock('до\n', { start: START, end: END, block, append: true }), `до\n\n${block}\n`)
  assert.throws(() => replaceBlock('без', { start: START, end: END, block, missingError: 'нет маркеров x' }), /нет маркеров x/)
})

test('CLI-хелперы: ошибка с ✗ и код возврата', () => {
  const orig = console.error
  const origLog = console.log
  const errors = []
  const logs = []
  console.error = (line) => errors.push(line)
  console.log = (line) => logs.push(line)
  try {
    assert.equal(cliFail('сломалось'), 1)
    assert.deepEqual(errors, ['✗ сломалось'])
    assert.equal(cliUsage('cmd --check', false), 0)
    assert.equal(cliUsage('cmd --check', true), 1)
    assert.deepEqual(logs, ['Использование: cmd --check', 'Использование: cmd --check'])
  } finally {
    console.error = orig
    console.log = origLog
  }
})
