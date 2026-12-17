/**
 * @file messages.test.mjs
 * @role Правила «что будит телефон» проверяются тестом, а не дежурством:
 *   какие концы хода уведомляют, как звучат четыре уведомления, что делает
 *   склейка и тишина при видимой вкладке.
 * @exports —
 * @uses node:test, node:assert/strict, ../messages.js
 * @invariants
 * - Если тест на фильтр падает — телефон либо замолчит, либо зазвенит лишним.
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_RULES,
  buildApproval,
  buildJobSettled,
  buildQuestion,
  buildTest,
  buildToolError,
  buildTurnEnd,
  clip,
  createPresence,
  createThrottle,
  plainPreview,
  isSubagent,
  sessionLabel,
  turnEndNotifies,
} from '../messages.js'

const WHERE = { label: 'Развитие DSH 6', sessionId: 's-1', preview: 'Сборка зелёная.' }

test('будят только четыре конца хода из семи', () => {
  for (const kind of ['completed', 'error', 'max-tokens']) assert.equal(turnEndNotifies(kind), true, kind)
  for (const kind of ['aborted', 'blocked', 'interrupted', 'forked']) assert.equal(turnEndNotifies(kind), false, kind)
})

test('aborted не превращается в уведомление: владелец сам нажал «стоп»', () => {
  assert.equal(buildTurnEnd({ kind: 'aborted', reason: { kind: 'user' } }, WHERE), null)
  assert.equal(buildTurnEnd({ kind: 'interrupted' }, WHERE), null)
  assert.equal(buildTurnEnd(undefined, WHERE), null)
})

test('успешный ход несёт превью ответа', () => {
  const message = buildTurnEnd({ kind: 'completed' }, { ...WHERE, preview: 'Готово: PR открыт.' })
  assert.equal(message.title, 'Стратум — агент закончил')
  assert.match(message.body, /Развитие DSH 6/)
  assert.match(message.body, /Готово: PR открыт\./)
  assert.equal(message.tag, 'turn:s-1')
  assert.equal(message.sessionId, 's-1')
})

test('уведомления несут кнопку «Открыть сессию» (actions)', () => {
  const turn = buildTurnEnd({ kind: 'completed' }, WHERE)
  const approval = buildApproval({ toolName: 'bash' }, WHERE)
  const question = buildQuestion({ questions: [{ question: 'Да?' }] }, WHERE)
  const job = buildJobSettled({ id: 'j1', label: 'j', status: 'completed' }, WHERE)
  for (const message of [turn, approval, question, job]) {
    assert.deepEqual(message.actions, [{ action: 'open', title: 'Открыть сессию' }])
  }
  // Тестовое уведомление кнопку не получает: сессии у него нет.
  assert.equal(buildTest().actions, undefined)
})

test('упавший ход — высокий приоритет и код ошибки', () => {
  const message = buildTurnEnd({ kind: 'error', error: { code: 'PROVIDER_ERROR', message: '503 от провайдера' } }, WHERE)
  assert.equal(message.urgency, 'high')
  assert.match(message.body, /PROVIDER_ERROR/)
  assert.match(message.body, /503/)
})

test('упёршийся в лимит ход говорит прямо, что ответ не дописан', () => {
  const message = buildTurnEnd({ kind: 'max-tokens' }, WHERE)
  assert.match(message.title, /обрезан/)
  assert.match(message.body, /лимит токенов/)
})

test('подтверждение и вопрос — высокий приоритет и отдельные теги', () => {
  const approval = buildApproval({ toolName: 'bash', reason: 'удаление файлов вне папки' }, WHERE)
  assert.equal(approval.urgency, 'high')
  assert.equal(approval.tag, 'approval:s-1')
  assert.match(approval.body, /bash/)
  assert.match(approval.body, /удаление файлов/)

  const question = buildQuestion({ questions: [{ question: 'Выкатывать?' }] }, WHERE)
  assert.equal(question.tag, 'question:s-1')
  assert.match(question.body, /Выкатывать\?/)

  const empty = buildQuestion({ questions: [] }, WHERE)
  assert.match(empty.body, /Нужен ответ/)
})

test('фоновое задание и ошибка инструмента читаются без контекста', () => {
  const job = buildJobSettled({ id: 'bash-1', label: 'npm test', status: 'completed' }, WHERE)
  assert.match(job.title, /фоновое задание/)
  assert.match(job.body, /npm test/)
  assert.equal(job.tag, 'job:bash-1')

  const tool = buildToolError({ name: 'bash', code: 'COMMAND_FAILED' }, WHERE)
  assert.equal(tool.urgency, 'low')
  assert.match(tool.body, /bash: COMMAND_FAILED/)
})

test('тестовое уведомление всегда собирается', () => {
  const message = buildTest(new Date('2026-12-06T10:05:00+03:00'))
  assert.match(message.title, /уведомления включены/)
  assert.match(message.body, /10:05/)
})

test('субагентские сессии не уведомляют: это внутренняя работа агента', () => {
  assert.equal(isSubagent({ origin: 'subagent' }), true)
  assert.equal(isSubagent({}), false)
  assert.equal(isSubagent(undefined), false)
})

test('имя сессии: заголовок, иначе папка, иначе короткий id', () => {
  assert.equal(sessionLabel({ title: 'Пуш в агенте' }), 'Пуш в агенте')
  assert.equal(sessionLabel({ title: '   ', cwd: '/workspace/projects/crypto' }), 'crypto')
  assert.equal(sessionLabel({ id: 'abcdef123456' }), 'сессия abcdef12')
  assert.equal(sessionLabel({}), 'сессия')
})

test('clip не рвёт слово и всегда помечает обрезку', () => {
  assert.equal(clip('коротко', 20), 'коротко')
  const long = clip('слово раз два три четыре пять шесть семь восемь', 24)
  assert.ok(long.endsWith('…'))
  assert.ok(long.length <= 25)
})

test('склейка: одна сессия — одно уведомление за окно, соседняя не блокируется', () => {
  let now = 0
  const throttle = createThrottle({ windowMs: 20_000, now: () => now })
  assert.equal(throttle.allow('a'), true)
  assert.equal(throttle.allow('a'), false)
  assert.equal(throttle.allow('b'), true)
  now = 20_001
  assert.equal(throttle.allow('a'), true)
})

test('видимая вкладка глушит push, скрытая — снова включает', () => {
  let now = 0
  const presence = createPresence({ quietMs: 60_000, now: () => now })
  assert.equal(presence.quiet(), false)
  presence.seen()
  assert.equal(presence.quiet(), true)
  now = 61_000
  assert.equal(presence.quiet(), false)
  presence.seen()
  presence.hidden()
  assert.equal(presence.quiet(), false)
  now = 1
  assert.equal(presence.quiet(), false)
})

test('правила по умолчанию: ошибки инструмента молчат', () => {
  assert.equal(DEFAULT_RULES.toolError, false)
  assert.equal(DEFAULT_RULES.turnEnd, true)
  assert.equal(DEFAULT_RULES.approval, true)
  assert.equal(DEFAULT_RULES.question, true)
  assert.equal(DEFAULT_RULES.jobSettled, true)
})

test('превью ответа очищается от разметки и кода', () => {
  assert.equal(plainPreview('Сборка зелёная.'), 'Сборка зелёная.')
  assert.equal(
    plainPreview('Прошло без ошибок:' + '``` /push/test → {"ok":true} ```'),
    'Прошло без ошибок:',
  )
  assert.equal(
    plainPreview('Готово. **Важно**: [доку](https://x.y/z) и `npm test`.'),
    'Готово. Важно: доку и npm test.',
  )
  assert.equal(plainPreview('## Итог\n- раз\n- два'), 'Итог раз два')
  assert.equal(plainPreview(''), '')
  assert.equal(plainPreview(undefined), '')
})

test('уведомление о конце хода не показывает листинг в теле', () => {
  const message = buildTurnEnd(
    { kind: 'completed' },
    { label: 'Сессия', sessionId: 's-1', preview: 'Итог: ```docker ps``` всё живо' },
  )
  assert.doesNotMatch(message.body, /```/)
  assert.match(message.body, /всё живо/)
})
