/**
 * Тесты клиентского бренда Spiral UI: проверяем контракт слотов и сборку модуля
 * без браузера/DSH-процесса. Запуск: cd infra/dsh-pwa && npm test
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.join(import.meta.dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

test('package: client entry объявлен и включён в files', () => {
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('client.js'))
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
})

test('client: перекрывает оба слота бренда с приоритетом ниже штатного', () => {
  for (const slot of ['sidebar.brand.mark', 'sidebar.brand.name']) {
    assert.ok(client.includes(`'${slot}'`), `нет слота ${slot}`)
  }
  assert.match(client, /priority: PRIORITY/)
  assert.match(client, /const PRIORITY = -10/)
})

test('client: Spiral UI и слоган на месте', () => {
  assert.ok(client.includes("'Spiral UI'"))
  assert.ok(client.includes("'Математика внутри'"))
  assert.ok(client.includes("'/favicon.svg'"))
  assert.ok(client.includes("id: '@stratum/pwa-brand'"))
})
