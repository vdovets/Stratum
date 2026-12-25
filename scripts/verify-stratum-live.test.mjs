import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expectedApiPaths, installedPluginVersion, proxyApiPaths } from './verify-stratum-live.mjs'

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

test('proxyApiPaths: только proxy-манифесты и GET-маршруты, не /state тоже', () => {
  const paths = proxyApiPaths([
    { name: 'a', prefix: '/api/stratum/v1/a', proxy: true, routes: ['GET /state', 'POST /set'] },
    { name: 'b', prefix: '/api/stratum/v1/b', proxy: false, routes: ['GET /state'] },
    { name: 'c', prefix: '/api/stratum/v1/c/', proxy: true, routes: ['GET /facts'] },
    { name: 'd', proxy: true, routes: ['GET /x'] },
  ])
  assert.deepEqual(paths, [
    { name: 'a', path: '/api/stratum/v1/a/state' },
    { name: 'c', path: '/api/stratum/v1/c/facts' },
  ])
})


test('installedPluginVersion: читает пакет из plugins-live и ловит отсутствие', () => {
  const home = mkdtempSync(join(tmpdir(), 'verify-live-'))
  mkdirSync(join(home, 'plugins-live', 'dsh-spiral-dispatcher'), { recursive: true })
  writeFileSync(join(home, 'plugins-live', 'dsh-spiral-dispatcher', 'package.json'), JSON.stringify({ name: '@stratum/spiral-dispatcher', version: '0.2.2' }))
  assert.equal(installedPluginVersion(home, 'dsh-spiral-dispatcher'), '0.2.2')
  assert.throws(() => installedPluginVersion(home, 'spiral-home'), /not found/)
})