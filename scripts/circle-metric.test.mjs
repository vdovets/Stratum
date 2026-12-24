/**
 * @file scripts/circle-metric.test.mjs
 * @role Метрика круга: состояние бэклога, окно по датам, повторы, вердикт и коды возврата.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countLines, measure, readIncidents, rowDate, telegramText, verdict } from './circle-metric.mjs'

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
  assert.deepEqual(result.window, { closed: 1, opened: 1, fresh: 1, sample: 2 })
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
  const result = { days: 7, total: { closed: 10, open: 4 }, window: { closed: 3, opened: 1, fresh: 1, sample: 4 }, incidents: { total: 5, repeats: 2, share: 0.4, classes: { process: 2 } } }
  const text = telegramText(result, { circle: 'yes', reasons: ['повторов 40 %'] })
  assert.match(text, /Круг за 7 дн.: закрыто 3 \/ заведено 1, новых 1; бэклог 10\/4/)
  const moved = telegramText({ ...result, imported: 4, window: { ...result.window, opened: 5 } }, { circle: 'no', reasons: [] })
  assert.match(moved, /из них перенесено 4/, 'перенесённое видно в самом сообщении')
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

test('countLines: перенесённое остаётся в окне, но помечено', () => {
  const text = [
    '## Из регламента',
    '- [ ] **P1. old thing** — где видно (2026-12-10, свод)',
    '- [ ] **P2. older thing** — где видно (2026-12-05, свод)',
    '## Долги сессии',
    '- [ ] P2. настоящий новый долг — (2026-12-12)',
  ].join('\n')
  const r = countLines(text, '2026-12-06')
  assert.equal(r.imported, 1, 'в окне одна перенесённая строка')
  assert.equal(r.window.opened.length, 2, 'перенесённая тоже видна в окне — рост долгов не прячется')
  assert.equal(r.window.opened.filter((row) => row.moved).length, 1)
  assert.equal(r.total.open.length, 3, 'в общем итоге все открытые')
})

test('verdict: сводка очереди сама по себе не даёт «круг»', () => {
  const rows = Array.from({ length: 6 }, (_, i) => `- [ ] **P2. перенесено ${i}** — (2026-12-12, свод)`)
  const backlog = ['## Из регламента', ...rows, '## Долги сессии', '- [x] P2. закрыто — (2026-12-12)'].join('\n')
  const result = measure({ backlog, incidents: [{ at: '2026-12-12', id: 'S-1' }], days: 7, now: new Date('2026-12-13T12:00:00Z') })
  assert.equal(result.imported, 6)
  assert.equal(result.window.opened, 6, 'все шесть видны в окне')
  assert.equal(result.window.fresh, 0)
  assert.ok(result.window.sample >= 5, 'данных достаточно, чтобы правило скорости вообще сработало')
  assert.equal(verdict(result).circle, 'no', 'переносить очередь — не круг')
})

test('countLines: свод с двоеточием узнаётся; нераспознанный свод считается и печатается', () => {
  const ok = ['## Долги сессии «X»: свод (2026-12-13)', '- [ ] **P2. из свода** — (2026-12-12)'].join('\n')
  const r = countLines(ok, '2026-12-06')
  assert.equal(r.imported, 1)
  assert.equal(r.unknownSections, 0)
  const unknown = ['## Итог. Свод долгов', '- [ ] P2. новый — (2026-12-12)'].join('\n')
  const u = countLines(unknown, '2026-12-06')
  assert.equal(u.unknownSections, 1)
  const result = measure({ backlog: unknown, incidents: [], days: 7, now: new Date('2026-12-13T12:00:00Z') })
  const text = telegramText(result, { circle: 'no', reasons: [] })
  assert.match(text, /разделов не распознано: 1/)
})

test('countLines: слово «перенесено» в строке не прячет настоящий долг', () => {
  const text = ['## Долги сессии', '- [ ] P3. снимок Hostkey перенесено на вечер — (2026-12-09, своя строка)'].join('\n')
  const r = countLines(text, '2026-12-06')
  assert.equal(r.imported, 0, 'строка не из раздела свода — она новая')
  assert.equal(r.window.opened.length, 1)
  assert.equal(r.window.opened[0].moved, false)
})

test('countLines: свод под именем задачи тоже узнаётся', () => {
  const text = ['## Свод долгов регламента', '- [ ] **P2. из очереди** — (2026-12-12)'].join('\n')
  assert.equal(countLines(text, '2026-12-06').imported, 1)
})

test('verdict: настоящий рост долгов по-прежнему даёт «круг»', () => {
  const backlog = ['## Долги сессии', '- [x] P2. закрыто — (2026-12-12)', '- [x] P2. тоже закрыто — (2026-12-12)', '- [ ] P2. новое — (2026-12-12)', '- [ ] P2. новее — (2026-12-13)', '- [ ] P2. ещё — (2026-12-13)'].join('\n')
  const result = measure({ backlog, incidents: [{ at: '2026-12-12', id: 'S-1' }], days: 7, now: new Date('2026-12-13T12:00:00Z') })
  assert.equal(result.window.fresh, 3)
  assert.ok(result.window.sample >= 5, 'порог выборки пройден')
  assert.equal(verdict(result).circle, 'yes')
})

test('rowDate: идентификатор инцидента не превращается в дату', () => {
  assert.equal(rowDate('**P2. Карточки Методиста S-2026-12-0045…0047** (2026-12-12, свод)'), '2026-12-12')
  assert.equal(rowDate('карточка S-2026-12-0045 без даты'), null)
  assert.equal(rowDate('2026-13-01 мусор'), null)
})

test('readIncidents: журнал читается, битая строка не роняет', () => {
  const items = readIncidents()
  assert.ok(Array.isArray(items))
  assert.ok(items.every((item) => typeof item.id === 'string'))
})
