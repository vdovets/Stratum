import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'dsh-spiral-restart.sh')
const STAMP = '20261218-spiral-home-093'

function setup({ live = '0.9.3', backup = '0.9.2' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-spiral-restart-'))
  const liveDir = join(root, 'infra', 'spiral-home')
  const bakDir = join(root, 'backups', STAMP, 'spiral-home')
  mkdirSync(liveDir, { recursive: true })
  mkdirSync(bakDir, { recursive: true })
  writeFileSync(join(liveDir, 'package.json'), JSON.stringify({ name: '@stratum/spiral-home', version: live }))
  writeFileSync(join(liveDir, 'client.js'), `// live ${live}\n`)
  writeFileSync(join(bakDir, 'package.json'), JSON.stringify({ name: '@stratum/spiral-home', version: backup }))
  writeFileSync(join(bakDir, 'client.js'), `// backup ${backup}\n`)
  const bin = join(root, 'bin')
  mkdirSync(bin, { recursive: true })
  const dockerLog = join(root, 'docker.log')
  writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
case "$*" in
  *restart*) exit 0 ;;
  *State.Status*) echo running; exit 0 ;;
  *NetworkSettings*) echo 172.20.0.5; exit 0 ;;
  *verify-spiral*) exit "\${FAKE_VERIFY_EXIT:-0}" ;;
  *dsh-cookie-check*) exit 0 ;;
  *tesseract*) echo "tesseract 5.3.0"; exit 0 ;;
  *--version*) echo "0.2.2-rc.5"; exit 0 ;;
  *) exit 0 ;;
esac
`)
  writeFileSync(join(bin, 'curl'), `#!/usr/bin/env bash
printf 401
exit 0
`)
  chmodSync(join(bin, 'docker'), 0o755)
  chmodSync(join(bin, 'curl'), 0o755)
  return { root, liveDir, bakDir, bin, dockerLog }
}

function run(ctx, { verifyExit = 0 } = {}) {
  const status = join(ctx.root, 'status.json')
  const log = join(ctx.root, 'restart.log')
  const res = spawnSync('bash', [SCRIPT, '--version', '0.9.3', '--stamp', STAMP, '--delay', '0'], {
    env: {
      ...process.env,
      PATH: `${ctx.bin}:${process.env.PATH}`,
      SPIRAL_LIVE: ctx.liveDir,
      SPIRAL_BAK_ROOT: join(ctx.root, 'backups'),
      SPIRAL_RESTART_LOG: log,
      SPIRAL_RESTART_STATUS: status,
      SPIRAL_VERIFY_CMD: 'node /workspace/.cache/verify-spiral-093.mjs',
      SPIRAL_WAIT_SEC: '0',
      SPIRAL_WAIT_ITERS: '2',
      SPIRAL_PROMPT_WAIT_SEC: '0',
      SPIRAL_PROMPT_ITERS: '1',
      FAKE_DOCKER_LOG: ctx.dockerLog,
      FAKE_VERIFY_EXIT: String(verifyExit),
    },
    encoding: 'utf8',
  })
  const statusJson = JSON.parse(readFileSync(status, 'utf8'))
  const dockerLog = existsSync(ctx.dockerLog) ? readFileSync(ctx.dockerLog, 'utf8') : ''
  const dockerCalls = dockerLog.split('\n').filter(Boolean)
  const version = JSON.parse(readFileSync(join(ctx.liveDir, 'package.json'), 'utf8')).version
  return { res, statusJson, dockerCalls, version, log: readFileSync(log, 'utf8') }
}

const restarts = (calls) => calls.filter((line) => line.includes('restart')).length

test('verify ok: no rollback, one restart, status ok', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 0 })
  assert.equal(r.res.status, 0, r.log)
  assert.equal(r.statusJson.ok, true)
  assert.equal(r.version, '0.9.3')
  assert.equal(restarts(r.dockerCalls), 1)
})

test('verify fails: restore backup 0.9.2 and restart DSH again', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 1 })
  assert.equal(r.res.status, 0, r.log)
  assert.equal(r.statusJson.ok, false)
  assert.equal(r.statusJson.rolled_back, true)
  assert.equal(r.statusJson.rollback_ok, true)
  assert.equal(r.version, '0.9.2')
  assert.equal(readFileSync(join(ctx.liveDir, 'client.js'), 'utf8'), '// backup 0.9.2\n')
  assert.deepEqual(readdirSync(ctx.liveDir).sort(), readdirSync(ctx.bakDir).sort())
  assert.equal(restarts(r.dockerCalls), 2)
})

test('live version mismatch: abort without restart', () => {
  const ctx = setup({ live: '0.9.1' })
  const r = run(ctx, { verifyExit: 0 })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.statusJson.event, 'abort')
  assert.equal(r.version, '0.9.1')
  assert.equal(restarts(r.dockerCalls), 0)
})
