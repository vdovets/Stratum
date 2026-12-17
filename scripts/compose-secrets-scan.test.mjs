import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isSecretKey, literalSecretValue, urlCredentialLiteral, scanComposeText } from './compose-secrets-scan.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'compose-secrets-scan.mjs')

test('isSecretKey and literalSecretValue avoid safe references', () => {
  assert.equal(isSecretKey('POSTGRES_PASSWORD'), true)
  assert.equal(isSecretKey('API_TOKEN'), true)
  assert.equal(isSecretKey('API_KEY'), true)
  assert.equal(isSecretKey('TOKEN_FILE'), false)
  assert.equal(isSecretKey('SECRET_PATH'), false)
  assert.equal(isSecretKey('NODE_ENV'), false)
  assert.equal(literalSecretValue('hunter2'), true)
  assert.equal(literalSecretValue('"hunter2"'), true)
  assert.equal(literalSecretValue('${DB_PASSWORD}'), false)
  assert.equal(literalSecretValue('${DEEPSEEK_API_KEY:-}'), false)
  assert.equal(literalSecretValue('$TOKEN'), false)
  assert.equal(literalSecretValue('/run/secrets/plane-db'), false)
  assert.equal(literalSecretValue(''), false)
})

test('scanComposeText finds literal env secrets with line numbers only', () => {
  const text = `services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: hunter2
      POSTGRES_USER: plane
      SAFE_TOKEN: \${SAFE_TOKEN}
      DB_SECRET_FILE: /run/secrets/plane-db
    # POSTGRES_PASSWORD: commented
  app:
    environment:
      - API_TOKEN=abc123
      - NODE_ENV=production
      - EMPTY_PASSWORD=
`
  const hits = scanComposeText(text)
  assert.deepEqual(hits.map((h) => [h.key, h.line]), [['POSTGRES_PASSWORD', 5], ['API_TOKEN', 12]])
  const json = JSON.stringify(hits)
  assert.doesNotMatch(json, /hunter2/)
  assert.doesNotMatch(json, /abc123/)
})

test('CLI repo-only: reports keys without values, exit 1 on hits and 0 when safe', () => {
  const root = mkdtempSync(join(tmpdir(), 'compose-secrets-'))
  mkdirSync(join(root, 'infra', 'bad'), { recursive: true })
  mkdirSync(join(root, 'infra', 'good'), { recursive: true })
  writeFileSync(join(root, 'infra', 'bad', 'docker-compose.yml'), `services:\n  db:\n    environment:\n      DB_PASSWORD: TOP-SECRET-VALUE\n`)
  writeFileSync(join(root, 'infra', 'good', 'docker-compose.yml'), `services:\n  db:\n    environment:\n      DB_PASSWORD: \${DB_PASSWORD}\n      SAFE_FILE: /run/secrets/x\n`)
  const run = (args) => spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8' })
  const bad = run(['--check', '--repo-only', '--stacks-dir', join(root, 'infra')])
  assert.equal(bad.status, 1, bad.stderr)
  assert.match(bad.stdout, /REPO bad: DB_PASSWORD \(строка 4\)/)
  assert.doesNotMatch(bad.stdout, /TOP-SECRET-VALUE/)
  const good = run(['--check', '--repo-only', '--stack', 'good', '--stacks-dir', join(root, 'infra')])
  assert.equal(good.status, 0, good.stderr)
  assert.match(good.stdout, /hits=0/)
})

test('URL-креды: ловит литерал и default в интерполяции, не ловит ссылки', () => {
  assert.equal(urlCredentialLiteral('amqp://plane:secret123@mq:5672/v'), true)
  assert.equal(urlCredentialLiteral('amqp://${RABBITMQ_USER:-plane:secret123@mq:5672/v}'), true)
  assert.equal(urlCredentialLiteral('postgresql://${POSTGRES_USER:-plane}:${POSTGRES_PASSWORD}@db:5432/plane'), false)
  assert.equal(urlCredentialLiteral('postgresql://${RABBITMQ_USER:-plane}:${RABBITMQ_PASSWORD:-plane}@db:5432/plane'), false)
  const hits = scanComposeText('services:\n  api:\n    environment:\n      AMQP_URL: amqp://${RABBITMQ_USER:-plane:oldpass123@mq:5672/v}\n      DATABASE_URL: postgresql://${POSTGRES_USER:-plane}:${POSTGRES_PASSWORD}@db:5432/plane\n')
  assert.deepEqual(hits.map((h) => [h.key, h.line]), [['AMQP_URL', 4]])
})
