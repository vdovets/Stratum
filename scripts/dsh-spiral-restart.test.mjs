// @role Тест авто-отката Spiral UI при рестарте DSH: успех, откат 0.9.2, отказ стража, пропавший бэкап, контейнер лежит, ожидание DSH.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'dsh-spiral-restart.sh')
const STAMP = '20261218-spiral-home-093'
const VERIFY = 'node /workspace/.cache/verify-spiral-093.mjs'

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
  // Фейковый docker: имитирует контейнерные пути (/srv внутри контейнера нет),
  // отказ стража/проверки/состояния и «упавший после рестарта» контейнер через env.
  writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
case "$*" in
  "restart dsh"*) touch "$FAKE_RESTART_MARKER"; exit 0 ;;
  *inspect*State.Status*)
    if [ -n "\${FAKE_STATE_AFTER:-}" ] && [ -f "$FAKE_RESTART_MARKER" ]; then echo "$FAKE_STATE_AFTER"; else echo "\${FAKE_STATE:-running}"; fi
    exit 0 ;;
  *inspect*NetworkSettings*) echo 172.20.0.5; exit 0 ;;
  *exec*"/srv/"*) echo "no such file or directory: /srv inside container" >&2; exit 1 ;;
  *dsh-restart-guard*)
    case "$*" in *--allow-blind*) exit "\${FAKE_GUARD_BLIND_EXIT:-0}" ;; esac
    exit "\${FAKE_GUARD_EXIT:-0}" ;;
  *verify-spiral*)
    if [ "\${FAKE_REMOVE_BACKUP:-0}" = "1" ]; then rm -f "$FAKE_BACKUP_PKG"; fi
    exit "\${FAKE_VERIFY_EXIT:-0}" ;;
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

function run(ctx, opts = {}) {
  const {
    verifyExit = 0, guardExit = 0, state = 'running', stateAfter = '',
    guardBlindExit = 0, removeBackup = false, verifyCmd = VERIFY,
  } = opts
  const status = join(ctx.root, 'status.json')
  const log = join(ctx.root, 'restart.log')
  const marker = join(ctx.root, 'restarted.marker')
  rmSync(marker, { force: true })
  const res = spawnSync('bash', [SCRIPT, '--version', '0.9.3', '--stamp', STAMP, '--verify-cmd', verifyCmd, '--delay', '0'], {
    env: {
      ...process.env,
      PATH: `${ctx.bin}:${process.env.PATH}`,
      SPIRAL_LIVE: ctx.liveDir,
      SPIRAL_BAK_ROOT: join(ctx.root, 'backups'),
      SPIRAL_RESTART_LOG: log,
      SPIRAL_RESTART_STATUS: status,
      SPIRAL_WAIT_SEC: '0',
      SPIRAL_WAIT_ITERS: '2',
      SPIRAL_PROMPT_WAIT_SEC: '0',
      SPIRAL_PROMPT_ITERS: '1',
      FAKE_DOCKER_LOG: ctx.dockerLog,
      FAKE_RESTART_MARKER: marker,
      FAKE_VERIFY_EXIT: String(verifyExit),
      FAKE_GUARD_EXIT: String(guardExit),
      FAKE_GUARD_BLIND_EXIT: String(guardBlindExit),
      FAKE_STATE: state,
      FAKE_STATE_AFTER: stateAfter,
      FAKE_REMOVE_BACKUP: removeBackup ? '1' : '0',
      FAKE_BACKUP_PKG: join(ctx.bakDir, 'package.json'),
    },
    encoding: 'utf8',
  })
  const statusJson = JSON.parse(readFileSync(status, 'utf8'))
  const dockerLog = existsSync(ctx.dockerLog) ? readFileSync(ctx.dockerLog, 'utf8') : ''
  const dockerCalls = dockerLog.split('\n').filter(Boolean)
  const version = JSON.parse(readFileSync(join(ctx.liveDir, 'package.json'), 'utf8')).version
  return { res, statusJson, dockerCalls, version, log: readFileSync(log, 'utf8') }
}

const restarts = (calls) => calls.filter((line) => line.trim() === 'restart dsh').length
const guardCalls = (calls) => calls.filter((line) => line.includes('dsh-restart-guard.mjs')).length

test('verify ok: guard check, no rollback, one restart, status ok', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 0 })
  assert.equal(r.res.status, 0, r.log)
  assert.equal(r.statusJson.ok, true)
  assert.equal(r.version, '0.9.3')
  assert.equal(restarts(r.dockerCalls), 1)
  assert.equal(guardCalls(r.dockerCalls), 1)
  assert.ok(r.dockerCalls.some((line) => line.includes('/workspace/.cache/verify-spiral-093.mjs')), 'verify с контейнерным путём не вызван')
})

test('verify fails: restore backup 0.9.2 and restart DSH again', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 1 })
  assert.equal(r.res.status, 1, r.log)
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

test('guard refuses restart: abort, live untouched, no restart', () => {
  const ctx = setup()
  const r = run(ctx, { guardExit: 1 })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.statusJson.event, 'abort')
  assert.equal(r.statusJson.detail, 'guard refused')
  assert.equal(r.version, '0.9.3')
  assert.equal(restarts(r.dockerCalls), 0)
})

test('backup missing: abort without restart', () => {
  const ctx = setup()
  rmSync(join(ctx.root, 'backups'), { recursive: true, force: true })
  const r = run(ctx, { verifyExit: 0 })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.statusJson.event, 'abort')
  assert.equal(r.statusJson.detail, 'backup missing')
  assert.equal(restarts(r.dockerCalls), 0)
})

test('DSH lies down after restart: rollback restarts without blind guard', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 0, stateAfter: 'exited' })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.version, '0.9.2')
  assert.equal(r.statusJson.rolled_back, true)
  assert.equal(r.statusJson.rollback_ok, false)
  assert.equal(r.statusJson.guard_blocked, false)
  assert.equal(restarts(r.dockerCalls), 2)
  assert.equal(guardCalls(r.dockerCalls), 1, 'blind guard не должен звать docker exec, когда контейнер лежит')
})

test('blind guard refuses rollback restart: live restored, restart deferred', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 1, guardBlindExit: 1 })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.version, '0.9.2')
  assert.equal(r.statusJson.rolled_back, true)
  assert.equal(r.statusJson.rollback_ok, false)
  assert.equal(r.statusJson.guard_blocked, true)
  assert.equal(restarts(r.dockerCalls), 1)
})

test('restore fails (backup vanished): no second restart, live untouched', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 1, removeBackup: true })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.version, '0.9.3')
  assert.equal(r.statusJson.rolled_back, false)
  assert.equal(r.statusJson.rollback_ok, false)
  assert.equal(restarts(r.dockerCalls), 1)
})

test('/srv path inside container fails verify and triggers rollback', () => {
  const ctx = setup()
  const r = run(ctx, { verifyExit: 0, verifyCmd: 'node /srv/stratum/volume/.cache/verify-spiral-093.mjs' })
  assert.equal(r.res.status, 1, r.log)
  assert.equal(r.version, '0.9.2')
  assert.equal(r.statusJson.rolled_back, true)
  assert.equal(r.statusJson.rollback_ok, true)
  assert.equal(restarts(r.dockerCalls), 2)
  assert.ok(r.log.includes('verify failed'), 'негативный тест не зафиксировал отказ verify')
})

test('incomplete option: usage error without hang', () => {
  const res = spawnSync('bash', [SCRIPT, '--version'], { encoding: 'utf8', timeout: 3000 })
  assert.equal(res.error, undefined)
  assert.equal(res.status, 2)
})
