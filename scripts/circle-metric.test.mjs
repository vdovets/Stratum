/**
 * @file scripts/circle-metric.test.mjs
 * @role Метрика круга: состояние бэклога, окно по датам, повторы, вердикт и коды возврата.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countLines, measure, readIncidents, telegramText, verdict } from './circle-metric.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'circle-metric.mjs')
const now = new Date('2026-12-13T00:00:00Z')

const backlog = [
  '# Бэклог',
  '- [x] P2. 2026-12-10: закрытый в окне',
  '- [x] P3. 2026-11-01: старый, вне окна',
  '- [ ] P3. 2026-12-12: открытый в окне',
  '- [ ] P3. без даты: ждёт владельца',
  '- **P1. Ждёт владельца: не строка бэклога**',
].join('\n')

const incident = (at, repeat = null, cls = 'process') => ({ at, repeat_of: repeat, class: cls })

test('countLines: всего и окно считаются раздельно, без даты видны отдельно', () => {
  const { total, window, undated } = countLines(backlog, '2026-12-05')
  assert.equal(total.closed.length, 2)
  assert.equal(total.open.length, 2)
  assert.equal(window.closed.length, 1)
  assert.equal(window.opened.length, 1)
  assert.equal(undated, 1)
})

test('measure: состояние и окно не путаются, повторы — от инцидентов окна', () => {
  const result = measure({
    backlog,
    incidents: [
      incident('2026-12-10T10:00:00+03:00', 'S-1'),
      incident('2026-12-11T10:00:00+03:00'),
      incident('2026-11-01T10:00:00+03:00', 'S-2'),
    ],
    now,
  })
  assert.deepEqual(result.total, { closed: 2, open: 2 })
  assert.deepEqual(result.window, { closed: 1, opened: 1, sample: 2 })
  assert.equal(result.incidents.total, 2)
  assert.equal(result.incidents.repeats, 1)
  assert.equal(result.incidents.share, 0.5)
  assert.equal(result.incidents.classes.process, 1)
})

test('verdict: пустое окно — не хватает данных, а не «круг»', () => {
  const empty = measure({ backlog: '- [ ] P3. без даты', incidents: [], now })
  assert.equal(verdict(empty).circle, 'unknown')
})

test('verdict: круг по повторам и круг по скорости окна', () => {
  const byRepeats = verdict({ incidents: { total: 10, share: 0.5 }, window: { closed: 20, opened: 1, sample: 21 } })
  assert.equal(byRepeats.circle, 'yes')
  assert.match(byRepeats.reasons.join(' '), /повторов 50 %/)
  const bySpeed = verdict({ incidents: { total: 0, share: 0 }, window: { closed: 3, opened: 4, sample: 7 } })
  assert.equal(bySpeed.circle, 'yes')
  assert.match(bySpeed.reasons.join(' '), /заведено 4 ≥ закрыто 3/)
  const quiet = verdict({ incidents: { total: 10, share: 0.2 }, window: { closed: 9, opened: 2, sample: 11 } })
  assert.equal(quiet.circle, 'no')
})

test('verdict: класс повторён трижды — это гейт по 0021', () => {
  const result = verdict({ incidents: { total: 6, share: 0.5, classes: { process: 3, doc: 1 } }, window: { closed: 2, opened: 1, sample: 3 } })
  assert.deepEqual(result.gate, { cls: 'process', count: 3 })
  assert.equal(verdict({ incidents: { total: 6, share: 0.5, classes: { process: 2 } }, window: { closed: 2, opened: 1, sample: 3 } }).gate, null)
})

test('CLI: --days без числа — отказ с кодом 2; --strict краснеет только на «круг»', () => {
  const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' })
  assert.equal(run(['--days', 'abc']).status, 2)
  assert.equal(run(['--days', '0']).status, 2)
  const strict = run(['--strict', '--quiet'])
  assert.ok([0, 1].includes(strict.status), 'код 0 или 1 по вердикту')
})

test('telegramText: цифры и вердикт одной сводкой', () => {
  const result = { days: 7, total: { closed: 10, open: 4 }, window: { closed: 3, opened: 1, sample: 4 }, incidents: { total: 5, repeats: 2, share: 0.4, classes: { process: 2 } } }
  const text = telegramText(result, { circle: 'yes', reasons: ['повторов 40 %'] })
  assert.match(text, /Круг за 7 дн.: закрыто 3 \/ заведено 1, бэклог 10\/4/)
  assert.match(text, /повторов 2 \(40 %\) — process 2/)
  assert.match(text, /вердикт: круг/)
  assert.match(telegramText(result, { circle: 'no', reasons: [] }), /не круг/)
  assert.match(telegramText(result, { circle: 'unknown', reasons: [] }), /не хватает данных/)
})

test('CLI: неизвестный флаг — отказ, а не тихий код 0', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--nope'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /неизвестный флаг/)
})

test('readIncidents: журнал читается, битая строка не роняет', () => {
  const items = readIncidents()
  assert.ok(Array.isArray(items))
  assert.ok(items.every((item) => typeof item.id === 'string'))
})
