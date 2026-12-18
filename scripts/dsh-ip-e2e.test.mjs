// @role Тест безопасного e2e смены IP dsh: успех с возвратом IP, --keep-new-ip, отказ стража, занятый IP, сбой прямого 401 с откатом, сбой connect, ручной откат, предусловия.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'dsh-ip-e2e.sh')

const FAKE_DOCKER = `#!/usr/bin/env bash
set -euo pipefail
D="\${FAKE_DOCKER_DIR:?}"
echo "docker $*" >> "$D/calls.log"
cmd="$1"; shift
case "$cmd" in
  inspect)
    fmt=""
    if [ "\${1:-}" = "-f" ]; then fmt="\$2"; shift 2; fi
    if [ -n "$fmt" ]; then
      case "$fmt" in
        *State.Status*) cat "$D/status" ;;
        *NetworkSettings*) cat "$D/ip" ;;
        *) echo "{}" ;;
      esac
    else
      echo '{"Name":"/dsh","NetworkSettings":{}}'
    fi
    ;;
  network)
    sub="$1"; shift
    case "$sub" in
      inspect)
        if [ "\${FAKE_NETWORK_INSPECT_FAIL:-}" = "1" ]; then exit 1; fi
        shift
        fmt=""
        if [ "\${1:-}" = "-f" ]; then fmt="\$2"; fi
        case "$fmt" in
          *Containers*) cat "$D/used" ;;
          *IPAM*) cat "$D/subnet" ;;
          *) echo "" ;;
        esac
        ;;
      disconnect)
        if [ ! -s "$D/ip" ]; then exit 1; fi
        : > "$D/ip"
        echo disconnected > "$D/connected"
        ;;
      connect)
        if [ "\${1:-}" = "--ip" ]; then ip="\$2"; shift 2; fi
        if [ "\${FAKE_CONNECT_FAIL_ALL:-}" = "1" ] || [ "\${FAKE_CONNECT_FAIL_IP:-}" = "$ip" ]; then exit 1; fi
        echo "$ip" > "$D/ip"
        echo connected > "$D/connected"
        ;;
    esac
    ;;
  restart)
    n=$(cat "$D/restarts" 2>/dev/null || echo 0)
    echo $((n + 1)) > "$D/restarts"
    echo running > "$D/status"
    ;;
  exec)
    while [ "\${1:-}" = "-e" ]; do shift 2; done
    shift
    echo "exec $*" >> "$D/exec.log"
    case "$*" in
      *dsh-restart-guard.mjs*) exit "\${FAKE_GUARD_CODE:-0}" ;;
      *prompt-session.mjs*) exit "\${FAKE_PROMPT_CODE:-0}" ;;
      *) exit 0 ;;
    esac
    ;;
  *) exit 0 ;;
esac
`

const FAKE_CURL = `#!/usr/bin/env bash
set -euo pipefail
D="\${FAKE_DOCKER_DIR:?}"
url=""; fmt=""; prev=""
for a in "$@"; do
  if [ "$prev" = "-w" ]; then fmt="$a"; fi
  case "$a" in http://*|https://*) url="$a" ;; esac
  prev="$a"
done
ip=$(cat "$D/ip")
code="000"
case "$url" in
  http://*:3080/*)
    host="\${url#http://}"; host="\${host%%:*}"
    if [ -n "\${FAKE_DIRECT_FAIL_IP:-}" ] && [ "$FAKE_DIRECT_FAIL_IP" = "$host" ]; then code="000"; else code="401"; fi
    ;;
  https://*)
    if [ -n "\${FAKE_PUBLIC_FAIL_IP:-}" ] && [ "$FAKE_PUBLIC_FAIL_IP" = "$ip" ]; then code="502"; else code="401"; fi
    ;;
esac
if [ "$fmt" = "%{http_code}" ]; then printf '%s' "$code"; else printf '%s' "$code"; fi
`

function setup({ ip = '172.20.0.5', status = 'running', used = 'dsh=172.20.0.5/24 portal=172.20.0.7/24 npm=172.20.0.18/24' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-ip-e2e-'))
  const bin = join(root, 'bin')
  const state = join(root, 'state')
  mkdirSync(bin, { recursive: true })
  mkdirSync(state, { recursive: true })
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER)
  writeFileSync(join(bin, 'curl'), FAKE_CURL)
  chmodSync(join(bin, 'docker'), 0o755)
  chmodSync(join(bin, 'curl'), 0o755)
  writeFileSync(join(state, 'ip'), ip)
  writeFileSync(join(state, 'status'), status)
  writeFileSync(join(state, 'used'), used)
  writeFileSync(join(state, 'subnet'), '172.20.0.0/24 ')
  return { root, bin, state, env: {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    FAKE_DOCKER_DIR: state,
    DSH_IP_E2E_LOG: join(root, 'e2e.log'),
    DSH_IP_E2E_STATUS: join(root, 'status.json'),
    DSH_IP_E2E_BACKUP_ROOT: join(root, 'backups'),
    DSH_IP_E2E_WAIT_SEC: '0',
    DSH_IP_E2E_WAIT_ITERS: '3',
    DSH_IP_E2E_PUB_WAIT_ITERS: '2',
    DSH_IP_E2E_PROMPT_WAIT_SEC: '0',
    DSH_IP_E2E_PROMPT_ITERS: '1',
    DSH_IP_E2E_GUARD: '/workspace/scripts/dsh-restart-guard.mjs',
    DSH_IP_E2E_PROMPT: '/workspace/scripts/prompt-session.mjs',
    DSH_IP_E2E_PUBLIC_URL: 'https://agents.offlinenet.io/',
  } }
}

function run(ctx, args, extraEnv = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    env: { ...ctx.env, ...extraEnv },
    encoding: 'utf8',
    timeout: 10000,
  })
}

const readStatus = (ctx) => JSON.parse(readFileSync(ctx.env.DSH_IP_E2E_STATUS, 'utf8'))
const readState = (ctx, name) => readFileSync(join(ctx.state, name), 'utf8').trim()
const calls = (ctx) => existsSync(join(ctx.state, 'calls.log')) ? readFileSync(join(ctx.state, 'calls.log'), 'utf8') : ''
const execLog = (ctx) => existsSync(join(ctx.state, 'exec.log')) ? readFileSync(join(ctx.state, 'exec.log'), 'utf8') : ''

test('--check показывает текущий IP, цель и свободный адрес без изменений', () => {
  const ctx = setup()
  const r = run(ctx, ['--check'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /state=running ip=172\.20\.0\.5 target=172\.20\.0\.50 subnet=172\.20\.0\.0\/24 free=yes/)
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.doesNotMatch(calls(ctx), /restart|connect|disconnect/)
})

test('--apply: IP меняется, публичный 401 без reload NPM, старый IP возвращается', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0', '--sid', 'test-sid', '--prompt', 'продолжай'])
  assert.equal(r.status, 0, r.stderr + (existsSync(ctx.env.DSH_IP_E2E_LOG) ? readFileSync(ctx.env.DSH_IP_E2E_LOG, 'utf8') : ''))
  const st = readStatus(ctx)
  assert.equal(st.ok, true)
  assert.equal(st.oldIp, '172.20.0.5')
  assert.equal(st.newIp, '172.20.0.50')
  assert.equal(st.ipChanged, true)
  assert.equal(st.reverted, true)
  assert.equal(st.finalIp, '172.20.0.5')
  assert.equal(st.public, '401')
  assert.ok(st.backup.includes('-dsh-ip-e2e'))
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(readState(ctx, 'restarts'), '2')
  assert.match(calls(ctx), /network disconnect proxy_net dsh/)
  assert.match(calls(ctx), /network connect --ip 172\.20\.0\.50 proxy_net dsh/)
  assert.match(calls(ctx), /network connect --ip 172\.20\.0\.5 proxy_net dsh/)
  assert.match(execLog(ctx), /dsh-restart-guard\.mjs --own-session/)
  assert.match(execLog(ctx), /prompt-session\.mjs test-sid продолжай/)
  assert.match(execLog(ctx), /--allow-blind/)
  assert.equal(readFileSync(join(st.backup, 'old-ip'), 'utf8').trim(), '172.20.0.5')
  assert.ok(existsSync(join(st.backup, 'rollback.sh')))
})

test('--keep-new-ip оставляет новый IP и не дёргает откат', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0', '--keep-new-ip'])
  assert.equal(r.status, 0)
  const st = readStatus(ctx)
  assert.equal(st.ok, true)
  assert.equal(st.reverted, false)
  assert.equal(st.finalIp, '172.20.0.50')
  assert.equal(readState(ctx, 'ip'), '172.20.0.50')
  assert.equal(readState(ctx, 'restarts'), '1')
  assert.match(execLog(ctx), /dsh-restart-guard\.mjs/)
  assert.doesNotMatch(execLog(ctx), /--own-session/)
  assert.doesNotMatch(execLog(ctx), /prompt-session/)
})

test('отказ стража — изменения не начинаются', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_GUARD_CODE: '1' })
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.ok, false)
  assert.equal(st.event, 'abort')
  assert.equal(st.detail, 'guard refused')
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(existsSync(join(ctx.state, 'restarts')), false)
  assert.doesNotMatch(calls(ctx), /network connect|network disconnect/)
})

test('занятый целевой IP — отказ до любых изменений', () => {
  const ctx = setup({ used: 'dsh=172.20.0.5/24 holder=172.20.0.50/24' })
  const check = run(ctx, ['--check'])
  assert.equal(check.status, 1)
  assert.match(check.stdout, /уже занят/)
  const r = run(ctx, ['--apply', '--delay', '0'])
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.event, 'abort')
  assert.equal(st.detail, 'preconditions')
  assert.equal(existsSync(join(ctx.state, 'restarts')), false)
})

test('прямой 401 на новом IP не получен — авто-откат на старый IP', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_DIRECT_FAIL_IP: '172.20.0.50', DSH_IP_E2E_WAIT_ITERS: '2' })
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.ok, false)
  assert.equal(st.event, 'e2e-fail')
  assert.equal(st.rolledBack, true)
  assert.equal(st.finalIp, '172.20.0.5')
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(readState(ctx, 'restarts'), '2')
})

test('connect --ip не прошёл — старый IP возвращён в сеть без рестарта', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_CONNECT_FAIL_IP: '172.20.0.50' })
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.ok, false)
  assert.equal(st.event, 'e2e-fail')
  assert.equal(st.rolledBack, true)
  assert.equal(st.finalIp, '172.20.0.5')
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(existsSync(join(ctx.state, 'restarts')), false)
})

test('--rollback возвращает IP из бэкапа', () => {
  const ctx = setup({ ip: '172.20.0.50' })
  const bak = join(ctx.root, 'backup')
  mkdirSync(bak, { recursive: true })
  writeFileSync(join(bak, 'old-ip'), '172.20.0.5\n')
  const r = run(ctx, ['--rollback', bak])
  assert.equal(r.status, 0, r.stderr)
  const st = readStatus(ctx)
  assert.equal(st.ok, true)
  assert.equal(st.event, 'rollback')
  assert.equal(st.finalIp, '172.20.0.5')
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(readState(ctx, 'restarts'), '1')
})

test('предусловия: лежащий контейнер, совпадающий IP, чужой IP, плохой публичный baseline', () => {
  const down = setup({ status: 'exited' })
  assert.equal(run(down, ['--apply', '--delay', '0']).status, 1)
  assert.equal(readStatus(down).event, 'abort')
  assert.equal(existsSync(join(down.state, 'restarts')), false)

  const same = setup()
  assert.equal(run(same, ['--check', '--ip', '172.20.0.5']).status, 1)
  assert.match(run(same, ['--check', '--ip', '172.20.0.5']).stdout, /совпадает/)

  const outside = setup()
  assert.equal(run(outside, ['--check', '--ip', '172.21.0.50']).status, 1)
  assert.match(run(outside, ['--check', '--ip', '172.21.0.50']).stdout, /вне подсети/)

  const bad = setup()
  const r = run(bad, ['--apply', '--delay', '0'], { FAKE_PUBLIC_FAIL_IP: '172.20.0.5' })
  assert.equal(r.status, 1)
  const st = readStatus(bad)
  assert.equal(st.event, 'abort')
  assert.match(st.detail, /baseline=502|baseline=502/)
  assert.equal(existsSync(join(bad.state, 'restarts')), false)
})

test('плохие аргументы — код 2', () => {
  const ctx = setup()
  assert.equal(run(ctx, ['--apply', '--delay', 'abc']).status, 2)
  assert.equal(run(ctx, []).status, 2)
  assert.equal(run(ctx, ['--unknown']).status, 2)
  assert.equal(run(ctx, ['--apply', '--sid']).status, 2)
  assert.equal(run(ctx, ['--rollback']).status, 2)
})

test('сбой docker network inspect — fail-closed, целевой IP не считается свободным', () => {
  const ctx = setup()
  const check = run(ctx, ['--check'], { FAKE_NETWORK_INSPECT_FAIL: '1' })
  assert.equal(check.status, 1)
  assert.match(check.stdout, /docker network inspect не прошёл/)
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_NETWORK_INSPECT_FAIL: '1' })
  assert.equal(r.status, 1)
  assert.equal(readStatus(ctx).event, 'abort')
  assert.equal(existsSync(join(ctx.state, 'restarts')), false)
})

test('connect не прошёл и возврат старого IP тоже — откат не зависает, статус честный', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_CONNECT_FAIL_IP: '172.20.0.50', FAKE_CONNECT_FAIL_ALL: '1' })
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.ok, false)
  assert.equal(st.event, 'e2e-fail')
  assert.equal(st.rolledBack, false)
  assert.equal(existsSync(join(ctx.state, 'restarts')), false)
})

test('публичный 502 после смены IP — авто-откат на старый IP', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0'], { FAKE_PUBLIC_FAIL_IP: '172.20.0.50' })
  assert.equal(r.status, 1)
  const st = readStatus(ctx)
  assert.equal(st.ok, false)
  assert.equal(st.event, 'e2e-fail')
  assert.equal(st.rolledBack, true)
  assert.equal(st.finalIp, '172.20.0.5')
  assert.equal(st.public, '401')
  assert.equal(readState(ctx, 'ip'), '172.20.0.5')
  assert.equal(readState(ctx, 'restarts'), '2')
})

test('сбой досылки промта виден в статусе promptSent=false', () => {
  const ctx = setup()
  const r = run(ctx, ['--apply', '--delay', '0', '--sid', 'test-sid', '--prompt', 'продолжай'], { FAKE_PROMPT_CODE: '1' })
  assert.equal(r.status, 0)
  const st = readStatus(ctx)
  assert.equal(st.ok, true)
  assert.equal(st.promptSent, false)
})
