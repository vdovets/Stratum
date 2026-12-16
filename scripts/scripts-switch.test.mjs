import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isEnabled, readSwitchState } from './lib/script-switch.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cli = path.join(root, 'scripts/lib/script-switch.mjs')

test('script-switch: нет файла — включено', () => {
  const missing = path.join(os.tmpdir(), 'no-such-switches-' + Date.now() + '.json')
  assert.equal(readSwitchState(missing).x, undefined)
  assert.equal(isEnabled('timer:x', missing), true)
})

test('script-switch: выключенный id даёт код 2, --soft — 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'script-switch-'))
  const file = path.join(dir, 'state.json')
  fs.writeFileSync(file, JSON.stringify({ switches: { 'timer:demo': false, 'script:on': true } }))
  try {
    const env = { ...process.env, SCRIPT_SWITCHES_FILE: file }
    const hard = spawnSync(process.execPath, [cli, 'timer:demo'], { encoding: 'utf8', env })
    assert.equal(hard.status, 2)
    assert.match(hard.stderr, /выключено владельцем: timer:demo/)
    const soft = spawnSync(process.execPath, [cli, 'timer:demo', '--soft'], { encoding: 'utf8', env })
    assert.equal(soft.status, 0)
    assert.match(soft.stderr, /выключено владельцем/)
    const on = spawnSync(process.execPath, [cli, 'script:on'], { encoding: 'utf8', env })
    assert.equal(on.status, 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('script-switch: выключенный таймер run.sh не идёт в docker', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'script-switch-run-'))
  const file = path.join(dir, 'state.json')
  fs.writeFileSync(file, JSON.stringify({ switches: { 'timer:demo': false } }))
  try {
    const r = spawnSync('bash', [path.join(root, 'infra/reglament/run.sh'), 'demo', 'echo SHOULD-NOT-RUN'], {
      encoding: 'utf8',
      env: { ...process.env, SCRIPT_SWITCHES_FILE: file, REGLAMENT_LOG: path.join(dir, 'log'), REGLAMENT_LOCK: path.join(dir, 'lock'), REGLAMENT_LEDGER: path.join(dir, 'ledger') },
    })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout + r.stderr, /выключено владельцем/)
    assert.doesNotMatch(r.stdout + r.stderr, /SHOULD-NOT-RUN/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
