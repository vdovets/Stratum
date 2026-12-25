#!/usr/bin/env node
// Локальный обход для HarcoChen 0.12.0: health-check ждёт session/list 1.5 с,
// а DSH 0.2.2-rc.5 отвечает ~2.1–2.5 с. Поднимаем три таймаута до 10 с.
// Режимы: --check | --apply | --rollback. Расширение закреплено (pinned=true),
// поэтому автообновление не должно затереть патч; после обновления — переприменить.
import { spawnSync } from 'node:child_process'

const SSH_HOST = process.env.SSH_HOST || '82.23.177.216'
const SSH_PORT = process.env.SSH_PORT || '2222'
const SSH_USER = process.env.SSH_USER || 'agent'
const SSH_KEY = process.env.SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum'
const EXT_DIR = '/opt/stacks/code/data/extensions/harcochen.dsh-vsc-integration-0.12.0-universal'
const TARGET = `${EXT_DIR}/dist/dshRuntime.js`
const BACKUP = '/opt/stacks/code/data/backups/harcochen-0.12.0-dshRuntime.js.orig'

function sshRun(command, input) {
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=accept-new', '-p', SSH_PORT, '-i', SSH_KEY, `${SSH_USER}@${SSH_HOST}`, command]
  const r = spawnSync('ssh', args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000 })
  if (r.error) throw new Error(`ssh: ${r.error.message}`)
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}: ${String(r.stderr || '').trim().split('\n').slice(-1)[0]}`)
  return r.stdout || ''
}

const PATCHED = 'setTimeout(() => controller.abort(), 10_000)'
const ORIGINAL = 'setTimeout(() => controller.abort(), 1_500)'
const count = (s, needle) => s.split(needle).length - 1

function readTarget() { return sshRun(`sudo -n cat '${TARGET}'`) }
function status(text) {
  return {
    step: 'harcochen-health-timeout',
    patched: count(text, PATCHED),
    original: count(text, ORIGINAL),
    backupExists: sshRun(`sudo -n test -f '${BACKUP}' && echo yes || echo no`).trim() === 'yes',
  }
}

const mode = process.argv[2] || '--check'
if (mode === '--check') {
  console.log(JSON.stringify(status(readTarget())))
} else if (mode === '--apply') {
  const text = readTarget()
  if (count(text, PATCHED) === 0) {
    if (count(text, ORIGINAL) !== 3) throw new Error(`expected 3 timeout occurrences, found ${count(text, ORIGINAL)}`)
    sshRun(`sudo -n mkdir -p '${EXT_DIR}/../../backups' && sudo -n cp -p '${TARGET}' '${BACKUP}'`)
    const next = text.split(ORIGINAL).join(PATCHED)
    sshRun(`sudo -n tee '${TARGET}' >/dev/null`, next)
  }
  const after = readTarget()
  console.log(JSON.stringify({ ...status(after), status: count(after, PATCHED) === 3 && count(after, ORIGINAL) === 0 ? 'ok' : 'bad' }))
} else if (mode === '--rollback') {
  sshRun(`sudo -n cp -p '${BACKUP}' '${TARGET}'`)
  console.log(JSON.stringify({ ...status(readTarget()), rolledBack: true }))
} else {
  console.error('usage: patch-harcochen-health-timeout.mjs [--check|--apply|--rollback]')
  process.exit(2)
}
