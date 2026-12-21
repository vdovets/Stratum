import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'dsh-spiral-gateway-restart.sh')
const STAMP = '20261221-gateway-test'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-gw-restart-'))
  const live = join(root, 'infra', 'spiral-home', 'gateway', 'index.mjs')
  const bak = join(root, 'backups', STAMP, 'gateway-index.mjs')
  mkdirSync(dirname(live), { recursive: true })
  mkdirSync(dirname(bak), { recursive: true })
  writeFileSync(live, '// new gateway\n')
  writeFileSync(bak, '// old gateway\n')
  const bin = join(root, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
case "$*" in
  *"node --check"*) exit "\${FAKE_SYNTAX_EXIT:-0}" ;;
  "restart spiral-gateway"*) touch "$FAKE_RESTART_MARKER"; exit 0 ;;
  *dsh-gateway-check*--admin*) exit "\${FAKE_VERIFY_EXIT:-0}" ;;
  *dsh-gateway-check*) exit "\${FAKE_BASIC_EXIT:-0}" ;;
  *) exit 0 ;;
esac
`)
  chmodSync(join(bin, 'docker'), 0o755)
  return { root, live, bak, bin, dockerLog: join(root, 'docker.log'), marker: join(root, 'restarted.marker'), log: join(root, 'gw.log'), status: join(root, 'gw-status.json') }
}

function run(ctx, args, env = {}) {
  const res = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${ctx.bin}:${process.env.PATH}`,
      SPIRAL_GATEWAY_LIVE: ctx.live,
      SPIRAL_BAK_ROOT: join(ctx.root, 'backups'),
      SPIRAL_GATEWAY_LOG: ctx.log,
      SPIRAL_GATEWAY_STATUS: ctx.status,
      SPIRAL_GATEWAY_WAIT_SEC: '0',
      SPIRAL_GATEWAY_WAIT_ITERS: '1',
      FAKE_DOCKER_LOG: ctx.dockerLog,
      FAKE_RESTART_MARKER: ctx.marker,
      ...env,
    },
  })
  return res
}

test('gateway-restart: успешный рестарт, синтаксис проверен, бэкап на месте', () => {
  const ctx = setup()
  try {
    const res = run(ctx, ['--stamp', STAMP, '--verify-cmd', 'node /workspace/scripts/dsh-gateway-check.mjs --admin'])
    assert.equal(res.status, 0, res.stdout + res.stderr)
    const st = JSON.parse(readFileSync(ctx.status, 'utf8'))
    assert.equal(st.ok, true)
    assert.equal(st.restarts, 1)
    assert.equal(existsSync(ctx.marker), true)
    const dl = readFileSync(ctx.dockerLog, 'utf8')
    assert.match(dl, /exec dsh node --check/)
    assert.match(dl, /restart spiral-gateway/)
    assert.equal(readFileSync(ctx.live, 'utf8'), '// new gateway\n')
  } finally { rmSync(ctx.root, { recursive: true, force: true }) }
})

test('gateway-restart: без бэкапа и при синтаксической ошибке рестарт не выполняется', () => {
  const ctx = setup()
  try {
    rmSync(ctx.bak)
    const noBak = run(ctx, ['--stamp', STAMP, '--verify-cmd', 'x'])
    assert.equal(noBak.status, 2)
    assert.equal(JSON.parse(readFileSync(ctx.status, 'utf8')).error, 'no-backup')
    assert.equal(existsSync(ctx.marker), false)
    writeFileSync(ctx.bak, '// old gateway\n')
    const syntax = run(ctx, ['--stamp', STAMP, '--verify-cmd', 'x'], { FAKE_SYNTAX_EXIT: '1' })
    assert.equal(syntax.status, 1)
    assert.equal(JSON.parse(readFileSync(ctx.status, 'utf8')).error, 'syntax')
    assert.equal(existsSync(ctx.marker), false)
  } finally { rmSync(ctx.root, { recursive: true, force: true }) }
})

test('gateway-restart: сбой verify — авто-откат старого index.mjs и повторный рестарт', () => {
  const ctx = setup()
  try {
    const res = run(ctx, ['--stamp', STAMP, '--verify-cmd', 'node /workspace/scripts/dsh-gateway-check.mjs --admin'], { FAKE_VERIFY_EXIT: '1', FAKE_BASIC_EXIT: '0' })
    assert.equal(res.status, 1)
    const st = JSON.parse(readFileSync(ctx.status, 'utf8'))
    assert.equal(st.ok, false)
    assert.equal(st.rolled_back, true)
    assert.equal(st.rollback_ok, true)
    assert.equal(st.restarts, 2)
    assert.equal(readFileSync(ctx.live, 'utf8'), '// old gateway\n')
    assert.equal((readFileSync(ctx.dockerLog, 'utf8').match(/restart spiral-gateway/g) || []).length, 2)
  } finally { rmSync(ctx.root, { recursive: true, force: true }) }
})

test('gateway-restart: явный rollback восстанавливает файл и перезапускает шлюз', () => {
  const ctx = setup()
  try {
    const res = run(ctx, ['--rollback', STAMP])
    assert.equal(res.status, 0, res.stdout + res.stderr)
    assert.equal(readFileSync(ctx.live, 'utf8'), '// old gateway\n')
    const st = JSON.parse(readFileSync(ctx.status, 'utf8'))
    assert.equal(st.ok, true)
    assert.equal(st.rolled_back, true)
  } finally { rmSync(ctx.root, { recursive: true, force: true }) }
})
