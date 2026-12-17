import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'proxy-net-ensure.sh')

const FAKE = `#!/usr/bin/env node
const fs = require('node:fs')
const statePath = process.env.FAKE_DOCKER_STATE
const logPath = process.env.FAKE_DOCKER_LOG
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
const args = process.argv.slice(2)
fs.appendFileSync(logPath, args.join(' ') + '\\n')
if (process.env.FAKE_DOCKER_FAIL === 'all') {
  process.stderr.write('Cannot connect to the Docker daemon\\n')
  process.exit(1)
}
if (args[0] === 'info') {
  if (state.infoError) process.exit(1)
  process.exit(0)
}
if (args[0] === 'network' && args[1] === 'inspect') {
  if (state.inspectError) { process.stderr.write('Error: internal inspect failure\\n'); process.exit(1) }
  if (!state.exists) { process.stderr.write('Error: No such network: ' + (args[2] || '') + '\\n'); process.exit(1) }
  const f = args[args.indexOf('-f') + 1] || ''
  if (f.includes('IPAM.Config')) console.log(state.ipam)
  else if (f.includes('len .Containers')) console.log(String(state.containers))
  else if (f.includes('index .Labels')) console.log(state.labels || '')
  process.exit(0)
}
if (args[0] === 'network' && args[1] === 'create') {
  if (state.createError) { process.stderr.write('Error: create failed\\n'); process.exit(1) }
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : '' }
  state.exists = true
  state.ipam = get('--subnet') + '|' + get('--gateway') + ';'
  const label = args.find((a) => a.startsWith('stratum.proxy-net.managed='))
  state.labels = label ? label.split('=')[1] : ''
  fs.writeFileSync(statePath, JSON.stringify(state))
  process.exit(0)
}
if (args[0] === 'network' && args[1] === 'rm') {
  if (state.rmError) { process.stderr.write('Error: rm failed\\n'); process.exit(1) }
  state.exists = false
  fs.writeFileSync(statePath, JSON.stringify(state))
  process.exit(0)
}
process.exit(2)
`

function setup(initial) {
  const root = mkdtempSync(join(tmpdir(), 'proxy-net-'))
  const fake = join(root, 'docker')
  const statePath = join(root, 'state.json')
  const logPath = join(root, 'calls.log')
  writeFileSync(fake, FAKE, { mode: 0o755 })
  writeFileSync(statePath, JSON.stringify({
    exists: true,
    ipam: '172.20.0.0/24|172.20.0.1;',
    containers: 0,
    labels: '',
    infoError: false,
    inspectError: false,
    createError: false,
    rmError: false,
    ...initial,
  }))
  writeFileSync(logPath, '')
  return {
    root,
    fake,
    statePath,
    logPath,
    state: () => JSON.parse(readFileSync(statePath, 'utf8')),
    calls: () => readFileSync(logPath, 'utf8'),
  }
}

function run(env, args, extraEnv = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    env: {
      ...process.env,
      DOCKER_BIN: env.fake,
      FAKE_DOCKER_STATE: env.statePath,
      FAKE_DOCKER_LOG: env.logPath,
      ...extraEnv,
    },
    encoding: 'utf8',
  })
}

test('check: correct network ok, missing fails', () => {
  const a = setup()
  assert.equal(run(a, ['--check']).status, 0)
  const b = setup({ exists: false })
  const r = run(b, ['--check'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /не найдена/)
})

test('check: wrong subnet/gateway fails, multiple IPAM with matching IPv4 accepted', () => {
  const a = setup({ ipam: '172.20.5.0/24|172.20.5.1;' })
  const r = run(a, ['--check'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /ожидается/)
  const b = setup({ ipam: '172.20.0.0/24|172.20.0.1;fd00::/64|fd00::1;' })
  assert.equal(run(b, ['--check']).status, 0)
})

test('fail-closed: docker unavailable or inspect error never means empty network', () => {
  const a = setup()
  const r = run(a, ['--rollback'], { FAKE_DOCKER_FAIL: 'all' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /Docker недоступен/)
  assert.doesNotMatch(r.stdout, /сети нет/)
  assert.doesNotMatch(a.calls(), /network rm/)
  const b = setup({ inspectError: true })
  const r2 = run(b, ['--rollback'])
  assert.notEqual(r2.status, 0)
  assert.match(r2.stderr, /inspect/)
  assert.doesNotMatch(b.calls(), /network rm/)
  const c = setup({ inspectError: true })
  assert.notEqual(run(c, ['--status']).status, 0)
})

test('apply: creates missing network with explicit subnet/gateway and ownership label', () => {
  const a = setup({ exists: false })
  const r = run(a, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(a.calls(), /network create --driver bridge --subnet 172\.20\.0\.0\/24 --gateway 172\.20\.0\.1 --label stratum\.proxy-net\.managed=true proxy_net/)
  assert.equal(a.state().exists, true)
  assert.equal(a.state().ipam, '172.20.0.0/24|172.20.0.1;')
  assert.equal(a.state().labels, 'true')
  assert.equal(run(a, ['--check']).status, 0)
})

test('apply: existing correct network is idempotent (no create)', () => {
  const a = setup()
  const r = run(a, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /изменений нет/)
  assert.doesNotMatch(a.calls(), /network create/)
})

test('apply: existing wrong network is refused without changes', () => {
  const a = setup({ ipam: '172.20.5.0/24|172.20.5.1;' })
  const r = run(a, ['--apply'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /другим IPAM/)
  assert.doesNotMatch(a.calls(), /network create|network rm/)
})

test('rollback: refuses unmanaged network, non-empty network and unexpected IPAM', () => {
  const unmanaged = setup()
  const r = run(unmanaged, ['--rollback'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /не создана этим скриптом/)
  assert.doesNotMatch(unmanaged.calls(), /network rm/)
  const nonEmpty = setup({ labels: 'true', containers: 3 })
  const r2 = run(nonEmpty, ['--rollback'])
  assert.notEqual(r2.status, 0)
  assert.match(r2.stderr, /контейнеры/)
  assert.doesNotMatch(nonEmpty.calls(), /network rm/)
  const wrong = setup({ labels: 'true', ipam: '172.20.5.0/24|172.20.5.1;' })
  const r3 = run(wrong, ['--rollback'])
  assert.notEqual(r3.status, 0)
  assert.match(r3.stderr, /неожиданным IPAM/)
  assert.doesNotMatch(wrong.calls(), /network rm/)
})

test('rollback: removes empty managed network with expected IPAM', () => {
  const a = setup({ labels: 'true' })
  const r = run(a, ['--rollback'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(a.calls(), /network rm proxy_net/)
  assert.equal(a.state().exists, false)
})

test('rollback: missing network is a no-op', () => {
  const a = setup({ exists: false })
  const r = run(a, ['--rollback'])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /откатывать нечего/)
  assert.doesNotMatch(a.calls(), /network rm/)
})

test('status prints state or absence', () => {
  const a = setup({ containers: 27, labels: 'true' })
  const r = run(a, ['--status'])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /172\.20\.0\.0\/24\|172\.20\.0\.1;/)
  assert.match(r.stdout, /managed=true/)
  assert.match(r.stdout, /containers=27/)
  const b = setup({ exists: false })
  const r2 = run(b, ['--status'])
  assert.equal(r2.status, 0)
  assert.match(r2.stdout, /proxy_net: нет/)
})

test('custom network name and invalid mode', () => {
  const a = setup({ exists: false })
  const r = run(a, ['--apply'], { NETWORK_NAME: 'other_net' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /other_net: создана/)
  assert.doesNotMatch(r.stdout, /proxy_net:/)
  const b = run(setup(), ['--bogus'])
  assert.equal(b.status, 2)
})
