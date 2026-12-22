import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedApiPaths } from './verify-stratum-live.mjs'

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
