import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRequest, buildWindow, formatWindow } from './no-ai-check.mjs'

test('classifyRequest: механическая просьба — без ИИ', () => {
  assert.equal(classifyRequest('Проверь ссылки и собери отчёт по статусам'), 'без ИИ')
})

test('classifyRequest: суждение — нужен ИИ, смесь — частично', () => {
  assert.equal(classifyRequest('Продумай и предложи стратегию'), 'нужен ИИ')
  assert.equal(classifyRequest('Проверь файлы и предложи, как улучшить'), 'частично')
  assert.equal(classifyRequest('Привет'), 'не определено')
})

test('buildWindow: поля окна, затрата из базы и подсказки скриптов', () => {
  const w = buildWindow('Проверь ссылки и портал', { avgPrompt: 345779 })
  assert.equal(w.verdict, 'без ИИ')
  assert.match(w.cost, /0 токенов модели/)
  assert.match(w.cost, /345 779/)
  assert.match(w.maxWithoutAi, /links-check\.mjs/)
  assert.match(w.maxWithoutAi, /portal-sync\.mjs/)
  const text = formatWindow(w)
  for (const field of ['Вердикт', 'Что даст правило', 'Затрата', 'Анализ', 'Максимально без ИИ', 'Где нужен ИИ']) {
    assert.match(text, new RegExp(field))
  }
})

test('buildWindow: суждение требует ИИ, но предлагает собрать факты', () => {
  const w = buildWindow('Объясни, почему так вышло', { avgPrompt: 1000 })
  assert.equal(w.verdict, 'нужен ИИ')
  assert.match(w.maxWithoutAi, /knowledge-map/)
  assert.match(w.needsAi, /суждение/)
})
