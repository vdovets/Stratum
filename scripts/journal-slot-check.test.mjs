import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import {
  latestDueSlot,
  hasSlotRow,
  insertEditorialRow,
  parseReminders,
  scanSessionText,
  checkJournalSlot,
  formatMissRow,
  missCause,
  sanitizeReason,
  slotCard,
} from './journal-slot-check.mjs'
import { checkCard } from './check-session-card.mjs'

const LOG = [
  '# Журнал выпусков',
  '',
  '| Дата | Время | Выпуск | Темы | Ссылки | Проверки |',
  '|---|---|---|---|---|---|',
  '| 2026-12-15 | 00:00 | ночной, автоматический | тест | `/posts/a.html` | 0 FAIL |',
  '',
  '**2026-12-15:** заметка.',
].join('\n')

function reminder(occurrence, prompt = 'Прочитай /workspace/docs/prompts/journal-release.md и выполни') {
  return { schedule_id: 'schedule-test', occurrence_at: occurrence, reminder_prompt: prompt }
}

function sessionEvents(rem, reason) {
  const text = '[SCHEDULE REMINDER BATCH]\nThis is a scheduled message from the user\nreminders_json: ' + JSON.stringify([rem])
  return [
    { type: 'session/title', data: { title: 'Дневной и ночной выпуск журнала' } },
    { type: 'turn/start', data: { turn: 26 } },
    { type: 'user/message', data: { content: [{ type: 'text', text }] } },
    { type: 'turn/end', data: { turn: 26, reason } },
  ]
    .map((e) => JSON.stringify(e))
    .join('\n')
}

test('latestDueSlot: слот 12:00 МСК становится проверяемым через час после начала', () => {
  assert.equal(latestDueSlot(new Date('2026-12-18T09:30:00Z'), { graceMin: 60 }).time, '00:00')
  const due = latestDueSlot(new Date('2026-12-18T10:15:00Z'), { graceMin: 60 })
  assert.equal(due.date, '2026-12-18')
  assert.equal(due.time, '12:00')
  assert.equal(due.startUtc, '2026-12-18T09:00:00.000Z')
})

test('hasSlotRow: строка пропуска или выпуска закрывает слот', () => {
  assert.equal(hasSlotRow(LOG, '2026-12-15', '00:00'), true)
  assert.equal(hasSlotRow(LOG, '2026-12-15', '12:00'), false)
  assert.equal(hasSlotRow(LOG + '\n| 2026-12-15 | 12:00 | пропуск | — | — | тест |', '2026-12-15', '12:00'), true)
})

test('insertEditorialRow: строка вставляется в конец таблицы, до заметок', () => {
  const row = '| 2026-12-15 | 12:00 | пропуск | — | — | причина |'
  const out = insertEditorialRow(LOG, row)
  const lines = out.split('\n')
  assert.equal(lines[5], row)
  assert.ok(out.indexOf(row) < out.indexOf('**2026-12-15:**'))
})

test('parseReminders: читает reminders_json из сообщения расписания', () => {
  const text = '[SCHEDULE REMINDER BATCH]\nThis is a scheduled message from the user\nreminders_json: ' +
    JSON.stringify([reminder('2026-12-15T09:00:00.000Z')])
  const list = parseReminders(text)
  assert.equal(list.length, 1)
  assert.equal(list[0].occurrence_at, '2026-12-15T09:00:00.000Z')
})

test('scanSessionText: находит ошибку хода по расписанию (402 QUOTA)', () => {
  const events = sessionEvents(reminder('2026-12-15T09:00:00.000Z'), {
    kind: 'error',
    error: { message: 'Insufficient Balance (request_id: abc)', code: 'QUOTA', status: 402 },
  })
  const { title, errors } = scanSessionText(events, 'session-x')
  assert.equal(title, 'Дневной и ночной выпуск журнала')
  assert.equal(errors.length, 1)
  assert.equal(errors[0].error.status, 402)
  assert.equal(errors[0].error.code, 'QUOTA')
  assert.match(errors[0].error.message, /Insufficient Balance/)
  assert.match(sanitizeReason(formatMissRow(latestDueSlot(new Date('2026-12-15T10:30:00Z')) , errors[0])),
    /402 QUOTA: Insufficient Balance/)
})

test('scanSessionText: успешный ход по расписанию не считается ошибкой', () => {
  const events = sessionEvents(reminder('2026-12-15T09:00:00.000Z'), { kind: 'done' })
  assert.deepEqual(scanSessionText(events, 'session-x').errors, [])
})

test('checkJournalSlot: пропуск слота связывается с ошибкой хода из журнала сессии', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-check-'))
  const sessionDir = path.join(dir, '--workspace--', 'session-x')
  mkdirSync(sessionDir, { recursive: true })
  const file = path.join(sessionDir, 'session.v4.jsonl.zstd')
  const events = sessionEvents(reminder('2026-12-15T09:00:00.000Z'), {
    kind: 'error',
    error: { message: 'Insufficient Balance (request_id: abc)', code: 'QUOTA', status: 402 },
  })
  writeFileSync(file, zstdCompressSync(Buffer.from(events)))
  const t = new Date('2026-12-15T09:05:00Z')
  utimesSync(file, t, t)

  const res = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60 })
  assert.equal(res.missed, true)
  assert.equal(res.slot.date, '2026-12-15')
  assert.equal(res.slot.time, '12:00')
  assert.ok(res.error)
  assert.match(res.row, /^\| 2026-12-15 \| 12:00 \| пропуск \|/)
  assert.match(res.row, /402 QUOTA: Insufficient Balance/)
  assert.ok(missCause(res.error).includes('2026-12-15T09:00:00.000Z'))
})

test('checkJournalSlot: без ошибки в сессиях причина честно «не установлена»', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-check-empty-'))
  const res = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60 })
  assert.equal(res.missed, true)
  assert.equal(res.error, null)
  assert.match(res.row, /причина не установлена/)
})

test('checkJournalSlot: успешный ход по расписанию, строка ещё не влита — ожидание, не пропуск', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-check-done-'))
  const sessionDir = path.join(dir, '--workspace--', 'session-y')
  mkdirSync(sessionDir, { recursive: true })
  const file = path.join(sessionDir, 'session.v4.jsonl.zstd')
  const events = sessionEvents(reminder('2026-12-15T09:00:00.000Z'), { kind: 'done' })
  writeFileSync(file, zstdCompressSync(Buffer.from(events)))
  const t = new Date('2026-12-15T09:05:00Z')
  utimesSync(file, t, t)

  const res = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60 })
  assert.equal(res.hasRow, false)
  assert.equal(res.missed, false)
  assert.equal(res.pending, true)
  assert.equal(res.row, '')
  assert.match(res.reason, /не влита/)
})

test('checkJournalSlot: lookback находит старый пропуск и учитывает state', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-check-old-'))
  const res = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60, days: 2 })
  assert.equal(res.missed, true)
  assert.equal(res.slot.date, '2026-12-14')
  assert.equal(res.slot.time, '00:00')
  const next = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60, days: 2, skipKeys: ['2026-12-14 00:00', '2026-12-14 12:00'] })
  assert.equal(next.missed, true)
  assert.equal(next.slot.date, '2026-12-15')
  assert.equal(next.slot.time, '12:00')
  const handled = checkJournalSlot({ now: new Date('2026-12-15T10:30:00Z'), logText: LOG, sessionsDir: dir, graceMin: 60, days: 2, skipKeys: ['2026-12-14 00:00', '2026-12-14 12:00', '2026-12-15 12:00'] })
  assert.equal(handled.missed, false)
  assert.equal(handled.handled, true)
})

test('slotCard: карточка автоматического PR проходит скелет', () => {
  const text = slotCard({ slot: { date: '2026-12-15', time: '12:00' }, reason: '402 QUOTA: битый\nбаланс' })
  assert.match(text, /^branch: docs\/journal-slot-2026-12-15-12$/m)
  assert.equal(checkCard(text, 'slot-card').length, 0)
  assert.ok(text.split('\n').length <= 41)
  assert.match(text, /402 QUOTA/)
})
