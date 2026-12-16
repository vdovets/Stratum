import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRequest, buildWindow, formatWindow } from '../core.mjs'

test('classify: механика без ИИ, суждение — ИИ, смесь — частично', () => {
  assert.equal(classifyRequest('Проверь ссылки и собери отчёт'), 'без ИИ')
  assert.equal(classifyRequest('Продумай стратегию'), 'нужен ИИ')
  assert.equal(classifyRequest('Проверь файлы и предложи улучшение'), 'частично')
  assert.equal(classifyRequest('Привет'), 'не определено')
})

test('buildWindow: поля и стоимость из переданной базы', () => {
  const w = buildWindow('Проверь ссылки и портал', { avgPrompt: 345779 })
  assert.equal(w.verdict, 'без ИИ')
  assert.match(w.cost, /0 токенов модели/)
  assert.match(w.cost, /345 779/)
  assert.match(w.maxWithoutAi, /links-check\.mjs/)
  const text = formatWindow(w)
  assert.match(text, /КРАСНОЕ ОКНО/)
  assert.match(text, /Максимально без ИИ/)
})
