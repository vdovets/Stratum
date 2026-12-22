import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectedApiPaths, installedPluginVersion } from './verify-stratum-live.mjs'

test('expectedApiPaths: prefix + routes, метод отбрасывается', () => {
  const paths = expectedApiPaths([
    { prefix: '/api/stratum/v1/spiral-home', routes: ['GET /state', 'GET /i18n'] },
    { prefix: '/api/stratum/v1/dispatcher/', routes: ['GET /queue'] },
  ])
  assert.deepEqual(paths, [
    '/api/stratum/v1/dispatcher/queue',
    '/api/stratum/v1/spiral-home/i18n',
    '/api/stratum/v1/spiral-home/state',
  ])
})

test('expectedApiPaths: пустые/битые манифесты пропускаются', () => {
  assert.deepEqual(expectedApiPaths([null, { prefix: 'x', routes: ['bad'] }, { prefix: '/ok', routes: ['GET /a'] }]), ['/ok/a'])
})


test('installedPluginVersion: читает пакет из plugins-live и ловит отсутствие', () => {
  const home = mkdtempSync(join(tmpdir(), 'verify-live-'))
  mkdirSync(join(home, 'plugins-live', 'dsh-spiral-dispatcher'), { recursive: true })
  writeFileSync(join(home, 'plugins-live', 'dsh-spiral-dispatcher', 'package.json'), JSON.stringify({ name: '@stratum/spiral-dispatcher', version: '0.2.2' }))
  assert.equal(installedPluginVersion(home, 'dsh-spiral-dispatcher'), '0.2.2')
  assert.throws(() => installedPluginVersion(home, 'spiral-home'), /not found/)
})