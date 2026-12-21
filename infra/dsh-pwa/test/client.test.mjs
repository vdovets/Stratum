/**
 * Тесты клиентского модуля @stratum/pwa-brand: сайдбар больше не перекрывается,
 * штатные DeepSeek-лого и надпись остаются; PWA-ассеты живут в index.js.
 * Запуск: cd infra/dsh-pwa && npm test
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const ROOT = path.join(import.meta.dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const client = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

test('package: client entry объявлен и включён в files', () => {
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('client.js'))
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
})

test('client: не перекрывает бренд сайдбара (DeepSeek остаётся)', () => {
  assert.ok(!client.includes("'sidebar.brand.mark'"))
  assert.ok(!client.includes("'sidebar.brand.name'"))
  assert.ok(!client.includes("'Spiral UI'"))
  assert.ok(!client.includes("'Математика внутри'"))
})

test('client: пустой модуль с валидным id', () => {
  assert.ok(client.includes("id: '@stratum/pwa-brand'"))
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'client.js')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
})
