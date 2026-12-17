import test from 'node:test'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import {
  ENV_KEYS,
  planRotation,
  rotatePlane,
  rollbackBackup,
  buildPostgresChangeScript,
  buildRabbitChangeScript,
  shQuote,
} from './plane-secrets-rotate.mjs'

function makeStack() {
  return {
    id: 7,
    compose: 'services:\n  api:\n    environment:\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}\n      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_DEFAULT_PASS}\n',
    env: [
      { name: 'OTHER', value: 'keep' },
      { name: 'POSTGRES_PASSWORD', value: 'old-pg' },
      { name: 'RABBITMQ_DEFAULT_PASS', value: 'old-mq' },
    ],
  }
}

const envValue = (env, key) => env.find((e) => e.name === key)?.value

test('plan: только имена ключей, без значений', () => {
  const p = planRotation(makeStack())
  assert.deepEqual(p.present, ['POSTGRES_PASSWORD', 'RABBITMQ_DEFAULT_PASS'])
  assert.deepEqual(p.missing, [])
  const q = planRotation(makeStack(), ['postgres', 'minio'])
  assert.deepEqual(q.missing, ['minio'])
})

test('shQuote экранирует одинарную кавычку', () => {
  assert.equal(shQuote("a'b"), "'a'\\''b'")
})

test('rotatePlane: меняет Env, зовёт смену паролей и проверку', async () => {
  let updated = null
  const calls = []
  const r = await rotatePlane({
    stack: makeStack(),
    generate: (k) => (k === 'postgres' ? 'new-pg' : 'new-mq'),
    updateStack: async (id, compose, env) => { updated = { id, compose, env } },
    runContainer: async (container, script) => { calls.push({ container, script }); return 'ok' },
    waitHealthy: async () => true,
  })
  assert.equal(r.ok, true)
  assert.deepEqual(r.rotated, ['postgres', 'rabbitmq'])
  assert.equal(envValue(updated.env, 'POSTGRES_PASSWORD'), 'new-pg')
  assert.equal(envValue(updated.env, 'RABBITMQ_DEFAULT_PASS'), 'new-mq')
  assert.equal(envValue(updated.env, 'OTHER'), 'keep')
  assert.equal(updated.compose, makeStack().compose)
  assert.equal(calls.length, 4)
  assert.ok(calls[0].script.includes('ALTER USER'))
  assert.ok(calls[1].script.includes('rabbitmqctl change_password'))
})

test('rotatePlane: ошибка updateStack откатывает пароли и Env', async () => {
  const updates = []
  const runs = []
  await assert.rejects(
    rotatePlane({
      stack: makeStack(),
      generate: (k) => (k === 'postgres' ? 'new-pg' : 'new-mq'),
      updateStack: async (id, compose, env) => {
        updates.push(env)
        if (updates.length === 1) throw new Error('boom')
      },
      runContainer: async (container, script) => { runs.push({ container, script }); return 'ok' },
      waitHealthy: async () => true,
    }),
    (e) => { assert.equal(e.rolledBack, true); return true },
  )
  assert.equal(updates.length, 2)
  assert.equal(envValue(updates[1], 'POSTGRES_PASSWORD'), 'old-pg')
  assert.equal(envValue(updates[1], 'RABBITMQ_DEFAULT_PASS'), 'old-mq')
  assert.equal(runs.length, 4)
})

test('rotatePlane: нет ключа в Env — отказ до изменений', async () => {
  const stack = makeStack()
  stack.env = stack.env.filter((e) => e.name !== 'RABBITMQ_DEFAULT_PASS')
  let called = false
  await assert.rejects(
    rotatePlane({
      stack,
      generate: () => 'new',
      updateStack: async () => { called = true },
      runContainer: async () => { called = true },
      waitHealthy: async () => true,
    }),
    /env key missing/,
  )
  assert.equal(called, false)
})

test('rollbackBackup: возвращает пароли и Env из бэкапа', async () => {
  const backup = { id: 7, compose: 'old-compose', env: makeStack().env, keys: ['postgres', 'rabbitmq'] }
  const current = makeStack()
  current.compose = 'new-compose'
  current.env = current.env.map((e) => {
    if (e.name === 'POSTGRES_PASSWORD') return { ...e, value: 'new-pg' }
    if (e.name === 'RABBITMQ_DEFAULT_PASS') return { ...e, value: 'new-mq' }
    return e
  })
  const updates = []
  const runs = []
  const r = await rollbackBackup({
    backup,
    stack: current,
    updateStack: async (id, compose, env) => { updates.push({ id, compose, env }) },
    runContainer: async (container, script) => { runs.push({ container, script }); return 'ok' },
    waitHealthy: async () => true,
  })
  assert.equal(r.ok, true)
  assert.equal(updates.length, 1)
  assert.equal(updates[0].compose, 'old-compose')
  assert.equal(envValue(updates[0].env, 'POSTGRES_PASSWORD'), 'old-pg')
  assert.equal(runs.length, 4)
})

test('скрипты не кладут пароль в аргументы psql/rabbitmqctl', () => {
  const pg = buildPostgresChangeScript('old-pg', 'new-pg')
  assert.ok(pg.includes('PWLIT='))
  assert.ok(!pg.includes('PASSWORD new-pg'))
  const mq = buildRabbitChangeScript('new-mq')
  assert.ok(mq.includes('rabbitmqctl change_password "$U" "$NEW"'))
  assert.ok(!mq.includes('change_password plane'))
  for (const script of [pg, mq, buildPostgresChangeScript("o'ld", "n'ew")]) {
    const r = spawnSync('sh', ['-n'], { input: script, encoding: 'utf8' })
    assert.equal(r.status, 0, 'sh -n: ' + r.stderr)
  }
})
