import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseJournal, checkJournal } from './spiral-journal-check.mjs'

const entry = (over = {}) => ({ id: 'S-2026-12-0001', status: 'new', severity: 'P2', class: 'tooling', title: 'x', repeat_of: null, ...over })

test('журнал: битая строка — ошибка с номером, а не падение', () => {
  const { entries, errors } = parseJournal('{"id":"S-2026-12-0001"}\n{не json\n')
  assert.equal(entries.length, 1)
  assert.equal(errors.length, 1)
  assert.match(errors[0], /строка 2/)
})

test('журнал: status, шаблон id и repeat_of проверяются', () => {
  const ok = checkJournal([entry()])
  assert.deepEqual(ok.errors, [])

  const noStatus = checkJournal([entry({ status: undefined })])
  assert.match(noStatus.errors.join(), /нет поля status/)

  const badStatus = checkJournal([entry({ status: 'в работе' })])
  assert.match(badStatus.errors.join(), /не из списка/)

  const badId = checkJournal([entry({ id: 'S-2026-0001' })])
  assert.match(badId.errors.join(), /id не по шаблону/)

  const badRef = checkJournal([entry({ repeat_of: 'S-2026-12-9999' })])
  assert.match(badRef.errors.join(), /несуществующую запись/)

  const self = checkJournal([entry({ repeat_of: 'S-2026-12-0001' })])
  assert.match(self.errors.join(), /указывает на себя/)

  const good = checkJournal([entry({ id: 'S-2026-12-0001' }), entry({ id: 'S-2026-12-0002', repeat_of: 'S-2026-12-0001' })])
  assert.deepEqual(good.errors, [], 'ссылка на существующую запись — норма')
})
