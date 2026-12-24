import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('analytics-refresh не бампает VERSION и выкладывает с --allow-same-version', () => {
  const s = readFileSync(new URL('./analytics-refresh-run.sh', import.meta.url), 'utf8')
  assert.ok(!s.includes('patch-бамп версии портала'), 'бамп VERSION убран')
  assert.ok(!s.includes('версия портала (patch)'), 'карточка не обещает бамп')
  assert.ok(s.includes('--portal-only --allow-same-version'), 'выкладка с флагом той же версии')
})
