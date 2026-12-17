import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { migrateCompose, stripQuotes } from './compose-secrets-migrate.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'compose-secrets-migrate.mjs')
const execFileP = promisify(execFile)

const COMPOSE = `services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: hunter2
      POSTGRES_USER: plane
  api:
    image: plane/api:1
    environment:
      - API_TOKEN=abc123
      - SAFE_TOKEN=\${SAFE_TOKEN}
`

test('migrateCompose replaces literals with ${KEY} and keeps values out of changes', () => {
  let r = migrateCompose(COMPOSE, [{ name: 'POSTGRES_PASSWORD', value: 'hunter2' }])
  assert.equal(r.errors.length, 0)
  assert.match(r.text, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD\}/)
  assert.match(r.text, /API_TOKEN=\$\{API_TOKEN\}/)
  assert.match(r.text, /SAFE_TOKEN=\$\{SAFE_TOKEN\}/)
  assert.equal(r.env.find((e) => e.name === 'API_TOKEN').value, 'abc123')
  assert.equal(r.env.filter((e) => e.name === 'POSTGRES_PASSWORD').length, 1)
  assert.doesNotMatch(JSON.stringify(r.changes), /hunter2|abc123/)
  assert.equal(stripQuotes('"a b"'), 'a b')
})

test('migrateCompose returns env-mismatch instead of overwriting', () => {
  const r = migrateCompose(COMPOSE, [{ name: 'POSTGRES_PASSWORD', value: 'other' }])
  assert.equal(r.errors.length, 1)
  assert.equal(r.errors[0].key, 'POSTGRES_PASSWORD')
  assert.match(r.text, /POSTGRES_PASSWORD: hunter2/)
})

test('CLI: plan, apply, rollback via mock Portainer without printing secrets', async () => {
  const state = {
    1: {
      Name: 'plane',
      EndpointId: 3,
      compose: COMPOSE,
      env: [{ name: 'POSTGRES_PASSWORD', value: 'hunter2' }],
    },
    2: {
      Name: 'beszel',
      EndpointId: 3,
      compose: 'services:\n  hub:\n    environment:\n      KEY: hubkey\n      TOKEN: tok123\n',
      env: [],
    },
  }
  const server = http.createServer((req, res) => {
    if (req.headers['x-api-key'] !== 'test-token') { res.writeHead(401); res.end('no'); return }
    const u = new URL(req.url, 'http://127.0.0.1')
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (u.pathname === '/api/stacks') {
      send(200, Object.entries(state).map(([id, s]) => ({ Id: Number(id), Name: s.Name, EndpointId: s.EndpointId })))
      return
    }
    const m = /^\/api\/stacks\/(\d+)(\/file)?$/.exec(u.pathname)
    if (m && req.method === 'GET') {
      const s = state[m[1]]
      if (!s) { send(404, {}); return }
      if (m[2]) send(200, { StackFileContent: s.compose })
      else send(200, { Id: Number(m[1]), Name: s.Name, EndpointId: s.EndpointId, Env: s.env })
      return
    }
    if (m && req.method === 'PUT' && !m[2]) {
      let body = ''
      req.on('data', (c) => { body += c })
      req.on('end', () => {
        const j = JSON.parse(body)
        state[m[1]].compose = j.stackFileContent
        state[m[1]].env = j.env
        send(200, { Id: Number(m[1]), Name: state[m[1]].Name })
      })
      return
    }
    send(404, {})
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const root = mkdtempSync(join(tmpdir(), 'secrets-migrate-'))
    const tokenFile = join(root, 'pt')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(tokenFile, 'test-token\n')
    const env = {
      ...process.env,
      PORTAINER_URL: base,
      PORTAINER_TOKEN_FILE: tokenFile,
      PORTAINER_ENDPOINT: '3',
      SECRETS_BACKUP_ROOT: join(root, 'backups'),
    }
    const run = async (args) => {
      try {
        const { stdout, stderr } = await execFileP('node', [SCRIPT, ...args], { env, encoding: 'utf8', timeout: 20000 })
        return { status: 0, stdout, stderr }
      } catch (e) {
        return { status: typeof e.code === 'number' ? e.code : 1, stdout: e.stdout || '', stderr: e.stderr || '' }
      }
    }
    const orig = JSON.stringify(state)
    const plan = await run(['--plan'])
    assert.equal(plan.status, 0, plan.stderr)
    assert.doesNotMatch(plan.stdout + plan.stderr, /hunter2|abc123|hubkey|tok123/)
    assert.equal(JSON.stringify(state), orig)
    const apply = await run(['--apply'])
    assert.equal(apply.status, 0, apply.stderr)
    assert.doesNotMatch(apply.stdout + apply.stderr, /hunter2|abc123|hubkey|tok123/)
    assert.match(state[1].compose, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD\}/)
    assert.match(state[1].compose, /API_TOKEN=\$\{API_TOKEN\}/)
    assert.match(state[2].compose, /KEY: \$\{KEY\}/)
    assert.match(state[2].compose, /TOKEN: \$\{TOKEN\}/)
    assert.equal(state[1].env.find((e) => e.name === 'API_TOKEN').value, 'abc123')
    assert.equal(state[2].env.find((e) => e.name === 'KEY').value, 'hubkey')
    const backups = readdirSync(join(root, 'backups'))
    assert.equal(backups.length, 1)
    const bakDir = join(root, 'backups', backups[0])
    assert.ok(existsSync(join(bakDir, 'manifest.json')))
    const rb = await run(['--rollback', bakDir])
    assert.equal(rb.status, 0, rb.stderr)
    assert.equal(state[1].compose, COMPOSE)
    assert.equal(state[2].compose, 'services:\n  hub:\n    environment:\n      KEY: hubkey\n      TOKEN: tok123\n')
    assert.equal(readFileSync(join(bakDir, 'plane.json'), 'utf8').includes('hunter2'), true)
  } finally {
    await new Promise((r) => server.close(r))
  }
})
