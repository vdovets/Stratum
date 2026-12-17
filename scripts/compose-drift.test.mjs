import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { compareCompose, normalizeCompose, mapStackStatus } from './compose-drift.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'compose-drift.mjs')

const ALPHA = `services:
  web:
    image: nginx:1.27
    ports:
      - "80:80"
`
const BETA = `services:
  api:
    image: example/api:1
    environment:
      API_KEY: \${API_KEY}
`
const BETA_LIVE = `services:
  api:
    image: example/api:1
    mem_limit: 256m
    environment:
      API_KEY: LIVE-SECRET-123
`

test('compareCompose: same, comments-only, drift without leaking content', () => {
  assert.equal(compareCompose(ALPHA, ALPHA).status, 'same')
  const comments = compareCompose(ALPHA, ALPHA + '# generated in UI\n\n')
  assert.equal(comments.status, 'comments-only')
  assert.equal(comments.repoLines, normalizeCompose(ALPHA).length)
  const drift = compareCompose(BETA, BETA_LIVE)
  assert.equal(drift.status, 'drift')
  assert.ok(drift.firstDiffLine > 0)
  assert.match(drift.repoLines > 0 ? 'repo' : 'live', /repo/)
  const json = JSON.stringify(drift)
  assert.doesNotMatch(json, /LIVE-SECRET-123/)
  assert.doesNotMatch(json, /mem_limit/)
})

test('mapStackStatus: no-repo / no-live / compare', () => {
  assert.equal(mapStackStatus({ repoExists: false, liveExists: true }), 'no-repo')
  assert.equal(mapStackStatus({ repoExists: true, liveExists: false }), 'no-live')
  assert.equal(mapStackStatus({ repoExists: true, liveExists: true }), 'compare')
})

test('CLI: drift report via mock Portainer, no compose content in stdout', async () => {
  const server = http.createServer((req, res) => {
    if (req.headers['x-api-key'] !== 'test-token') { res.writeHead(401); res.end('no'); return }
    if (req.url === '/api/stacks') {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify([
        { Id: 1, Name: 'alpha', EndpointId: 3 },
        { Id: 2, Name: 'beta', EndpointId: 3 },
        { Id: 3, Name: 'gamma', EndpointId: 3 },
      ]))
      return
    }
    const files = {
      '/api/stacks/1/file': ALPHA + '# live comment\n',
      '/api/stacks/2/file': BETA_LIVE,
      '/api/stacks/3/file': 'services:\n  x:\n    image: busybox\n',
    }
    if (files[req.url]) {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ StackFileContent: files[req.url] }))
      return
    }
    res.writeHead(404); res.end('not found')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const root = mkdtempSync(join(tmpdir(), 'compose-drift-'))
    mkdirSync(join(root, 'infra', 'alpha'), { recursive: true })
    mkdirSync(join(root, 'infra', 'beta'), { recursive: true })
    mkdirSync(join(root, 'infra', 'delta'), { recursive: true })
    writeFileSync(join(root, 'infra', 'alpha', 'docker-compose.yml'), ALPHA)
    writeFileSync(join(root, 'infra', 'beta', 'docker-compose.yml'), BETA)
    writeFileSync(join(root, 'infra', 'delta', 'docker-compose.yml'), ALPHA)
    const tokenFile = join(root, 'token')
    writeFileSync(tokenFile, 'test-token\n')
    const env = {
      ...process.env,
      PORTAINER_URL: base,
      PORTAINER_TOKEN_FILE: tokenFile,
      PORTAINER_ENDPOINT: '3',
    }
    const execFileP = promisify(execFile)
    const run = async (args) => {
      try {
        const { stdout, stderr } = await execFileP('node', [SCRIPT, ...args], { env, encoding: 'utf8', timeout: 15000 })
        return { status: 0, stdout, stderr }
      } catch (e) {
        return { status: typeof e.code === 'number' ? e.code : 1, stdout: e.stdout || '', stderr: e.stderr || '' }
      }
    }
    const r = await run(['--check', '--json', '--stacks-dir', join(root, 'infra')])
    assert.equal(r.status, 1, r.stderr)
    const report = JSON.parse(r.stdout)
    assert.equal(report.counts.stacks, 4)
    assert.equal(report.counts.same, 0)
    assert.equal(report.counts.commentsOnly, 1)
    assert.equal(report.counts.drift, 1)
    assert.equal(report.counts.noRepo, 1)
    assert.equal(report.counts.noLive, 1)
    assert.equal(report.stacks.find((s) => s.name === 'beta').status, 'drift')
    assert.equal(report.stacks.find((s) => s.name === 'delta').status, 'no-live')
    assert.doesNotMatch(r.stdout, /LIVE-SECRET-123/)
    assert.doesNotMatch(r.stdout, /mem_limit/)
    assert.equal((await run(['--check', '--stack', 'alpha'])).status, 0)
    assert.equal((await run(['--check', '--stack', 'gamma'])).status, 0)
    assert.equal((await run(['--check', '--strict', '--stack', 'gamma'])).status, 1)
    const outFile = join(root, 'report.json')
    const r2 = await run(['--check', '--json', '--stacks-dir', join(root, 'infra'), '--out', outFile])
    assert.equal(r2.status, 1)
    assert.doesNotMatch(r2.stdout, /LIVE-SECRET-123/)
  } finally {
    await new Promise((r) => server.close(r))
  }
})

test('CLI: missing Portainer token exits 2', () => {
  const root = mkdtempSync(join(tmpdir(), 'compose-drift-'))
  const r = spawnSync('node', [SCRIPT, '--check'], {
    env: { ...process.env, PORTAINER_TOKEN_FILE: join(root, 'absent') },
    encoding: 'utf8',
  })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /нет токена/)
})
