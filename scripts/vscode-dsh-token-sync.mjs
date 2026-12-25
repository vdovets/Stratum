#!/usr/bin/env node
/**
 * @file scripts/vscode-dsh-token-sync.mjs
 * @role Синхронизация launch-токена DSH в пользовательские настройки code-server
 *       для расширения HarcoChen (dsh.serverToken). Токен — секрет: не печатается,
 *       не попадает в argv/env; передаётся по stdin через ssh, файл — 600, uid 1000.
 * @exports syncToken, readSettings, writeSettings
 *
 * Использование (из контейнера dsh, где есть Portainer token и SSH-ключ):
 *   node scripts/vscode-dsh-token-sync.mjs --check
 *   node scripts/vscode-dsh-token-sync.mjs --apply
 *
 * Источник токена — последний `token=` из логов контейнера dsh через Portainer API
 * (scripts/dsh-login-link.mjs). Назначение — /opt/stacks/code/data/User/settings.json
 * на хосте stratum (внутри code: /home/coder/.local/share/code-server/User/settings.json).
 */
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { loginLink } from './dsh-login-link.mjs'

const SSH_HOST = process.env.SSH_HOST || '82.23.177.216'
const SSH_PORT = process.env.SSH_PORT || '2222'
const SSH_USER = process.env.SSH_USER || 'agent'
const SSH_KEY = process.env.SSH_KEY || '/run/secrets/ssh/id_ed25519_stratum'
const SETTINGS_PATH = process.env.CODE_SETTINGS_PATH || '/opt/stacks/code/data/User/settings.json'

const DEFAULTS = {
  'dsh.connectionMode': 'attach-only',
  'dsh.serverUrl': 'https://agents.offlinenet.io',
  'dsh.jev.enabled': false,
  'dsh.installWhenMissing': false,
  'dsh.autoStart': true,
  'dsh.autonomousDebugging': false,
  'dsh.inlineCompletion.automatic': false,
  'dsh.autoOpenReasoning': true,
  'dsh.completionNotification': true,
  'files.watcherExclude': {
    '**/.git/objects/**': true,
    '**/.cache/**': true,
    '**/backups/**': true,
    '**/inbox/backups/**': true,
    '**/secrets/**': true,
    '**/var/**': true,
    '**/.worktrees/**': true,
    '**/node_modules/**': true,
  },
  'search.exclude': {
    '**/.cache/**': true,
    '**/backups/**': true,
    '**/inbox/backups/**': true,
    '**/secrets/**': true,
    '**/var/**': true,
    '**/.worktrees/**': true,
    '**/node_modules/**': true,
  },
  'chat.disableAIFeatures': true,
  'chat.commandCenter.enabled': false,
  'todo-tree.ripgrep.ripgrep': '/usr/lib/code-server/lib/vscode/node_modules/@vscode/ripgrep-universal/bin/linux-x64/rg',
}

function sshRun(command, input) {
  const args = [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-p', SSH_PORT,
    '-i', SSH_KEY,
    `${SSH_USER}@${SSH_HOST}`,
    command,
  ]
  const r = spawnSync('ssh', args, { input, encoding: 'utf8', timeout: 30000 })
  if (r.error) throw new Error(`ssh: ${r.error.message}`)
  if (r.status !== 0) {
    const err = String(r.stderr || '').trim().split('\n').slice(-1)[0]
    throw new Error(`ssh exited ${r.status}${err ? `: ${err}` : ''}`)
  }
  return r.stdout || ''
}

/** Прочитать JSON-настройки code-server с хоста; отсутствие файла — пустой объект. */
export function readSettings() {
  const r = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-p', SSH_PORT,
    '-i', SSH_KEY,
    `${SSH_USER}@${SSH_HOST}`,
    `sudo -n cat ${SETTINGS_PATH} 2>/dev/null || true`,
  ], { encoding: 'utf8', timeout: 30000 })
  if (r.error) throw new Error(`ssh: ${r.error.message}`)
  if (r.status !== 0) throw new Error(`ssh exited ${r.status}`)
  const text = String(r.stdout || '').trim()
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`settings.json не является JSON: ${SETTINGS_PATH}`)
  }
}

/** Записать JSON-настройки на хост через stdin ssh; владелец 1000:1000, режим 600. */
export function writeSettings(obj) {
  const json = `${JSON.stringify(obj, null, 2)}\n`
  const command = `sudo -n bash -c 'umask 077; cat > ${SETTINGS_PATH}; chown 1000:1000 ${SETTINGS_PATH}; chmod 600 ${SETTINGS_PATH}'`
  const r = spawnSync('ssh', [
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'StrictHostKeyChecking=accept-new',
    '-p', SSH_PORT,
    '-i', SSH_KEY,
    `${SSH_USER}@${SSH_HOST}`,
    command,
  ], { input: json, encoding: 'utf8', timeout: 30000 })
  if (r.error) throw new Error(`ssh: ${r.error.message}`)
  if (r.status !== 0) {
    throw new Error(`ssh write failed: ${String(r.stderr || '').trim().split('\n').slice(-1)[0] || r.status}`)
  }
}

/** Получить текущий launch-токен DSH (не печатать значение). */
export async function currentToken() {
  const link = await loginLink()
  const token = new URL(link).searchParams.get('token')
  if (!token) throw new Error('в стартовой ссылке DSH нет токена')
  return token
}

/**
 * Синхронизировать токен и дефолты в настройки code-server.
 * @param {{apply?: boolean}} options
 */
export async function syncToken({ apply = false } = {}) {
  const token = await currentToken()
  const current = readSettings()
  // serverToken имеет scope machine и в code-server может не читаться расширением;
  // дублируем токен в serverUrl стартовой ссылкой (документированный способ HarcoChen).
  const launch = `https://agents.offlinenet.io/?token=${token}`
  const next = { ...DEFAULTS, ...current, 'dsh.serverUrl': launch }
  delete next['dsh.serverToken']
  delete next['todo-tree.ripgrep']
  delete next['stratum.dshSessions.showArchived']
  const changed = JSON.stringify(current) !== JSON.stringify(next)
  if (apply && changed) writeSettings(next)
  const configured = current['dsh.serverUrl'] === launch && !('dsh.serverToken' in current)
  const status = configured ? 'ok' : (apply ? 'updated' : 'stale')
  return { status, changed: apply ? changed : !configured, settingsPath: SETTINGS_PATH }
}

async function main(argv) {
  const apply = argv.includes('--apply')
  const check = argv.includes('--check')
  if (!apply && !check) {
    console.log('использование: node scripts/vscode-dsh-token-sync.mjs --check | --apply')
    return 2
  }
  const res = await syncToken({ apply })
  console.log(JSON.stringify({ step: 'vscode-dsh-token-sync', ...res }))
  return res.status === 'stale' ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
