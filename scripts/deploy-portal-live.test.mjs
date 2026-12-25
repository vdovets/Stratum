/**
 * @file scripts/deploy-portal-live.test.mjs
 * @role Деплой вызывает живую проверку страниц портала после выкладки.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('deploy-tgbridge после выкладки портала вызывает portal-live-check', () => {
  const s = readFileSync(new URL('./deploy-tgbridge.sh', import.meta.url), 'utf8')
  assert.ok(s.includes('node "$ROOT/scripts/portal-live-check.mjs"'), 'вызов живой проверки')
  assert.ok(s.includes('portal-live-check.mjs" --internal'), 'внутренняя проверка 5xx за Access List')
  assert.ok(s.includes('живая проверка страниц портала не прошла'), 'отказ при провале')
  assert.ok(s.indexOf('portal-live-check.mjs') > s.indexOf('PORTAL_FILES:-0'), 'после проверки файлов деплоя')
})
