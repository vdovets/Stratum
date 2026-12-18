#!/usr/bin/env node
/**
 * @file scripts/stack-audit-inventory.mjs
 * @role Воспроизводимый сырой инвентарь running-контейнеров stratum (R-28, P2 477):
 *   `docker ps` + `docker inspect` по SSH, только выбранные поля; env/секреты не выводятся.
 * @exports renderReport
 * @usage node scripts/stack-audit-inventory.mjs [--write] [--out <файл>] [--date YYYY-MM-DD]
 *
 * SSH: STACK_AUDIT_SSH_KEY / STACK_AUDIT_SSH_HOST / STACK_AUDIT_SSH_PORT (по умолчанию
 * ops/ssh/id_ed25519_stratum, agent@82.23.177.216:2222). Скрипт только читает docker.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
function mainRoot() {
  try {
    const common = execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return dirname(common)
  } catch { return ROOT }
}
function defaultSsh(file) {
  const candidates = [join(ROOT, 'ops', 'ssh', file), join(mainRoot(), 'ops', 'ssh', file)]
  return candidates.find((p) => existsSync(p)) || candidates[0]
}
const KEY = process.env.STACK_AUDIT_SSH_KEY || defaultSsh('id_ed25519_stratum')
const KNOWN = process.env.STACK_AUDIT_KNOWN_HOSTS || defaultSsh('known_hosts')
const HOST = process.env.STACK_AUDIT_SSH_HOST || 'agent@82.23.177.216'
const PORT = process.env.STACK_AUDIT_SSH_PORT || '2222'

function sshRun(command) {
  return execFileSync('ssh', [
    '-p', PORT, '-i', KEY, '-o', `UserKnownHostsFile=${KNOWN}`,
    '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, command,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/** Собрать контейнеры: docker ps -> docker inspect. */
export function collectContainers() {
  if (!existsSync(KEY)) throw new Error(`нет SSH-ключа: ${KEY}`)
  const ids = sshRun('sudo docker ps -q').split(/\s+/).filter(Boolean)
  if (!ids.length) return []
  const raw = sshRun(`sudo docker inspect ${ids.join(' ')}`)
  return JSON.parse(raw)
}

function fmtPorts(c) {
  const ports = c?.NetworkSettings?.Ports || {}
  const out = []
  for (const [containerPort, binds] of Object.entries(ports)) {
    if (!binds || !binds.length) { out.push(containerPort); continue }
    for (const b of binds) out.push(`${b.HostIp || '0.0.0.0'}:${b.HostPort}->${containerPort}`)
  }
  return out.sort().join(',') || '-'
}

function fmtContainer(c) {
  const labels = c?.Config?.Labels || {}
  const group = labels['com.docker.compose.project'] || '(none)'
  const name = String(c?.Name || '').replace(/^\//, '')
  const service = labels['com.docker.compose.service'] || name
  const mounts = c?.Mounts || []
  const sock = mounts.some((m) => m?.Destination === '/var/run/docker.sock'
    || /docker\.sock$/.test(String(m?.Source || '')))
  return {
    group,
    service,
    name,
    image: c?.Config?.Image || '-',
    status: c?.State?.Status || '-',
    health: c?.State?.Health?.Status || '-',
    restart: c?.HostConfig?.RestartPolicy?.Name || '-',
    priv: c?.HostConfig?.Privileged ? 'да' : 'нет',
    sock: sock ? 'да' : 'нет',
    user: c?.Config?.User || '-',
    ports: fmtPorts(c),
    last: sock ? '/var/run/docker.sock' : '-',
  }
}

/** Отрисовать markdown-снимок в формате docs/reports/<дата>-stack-inventory.md. */
export function renderReport(rawContainers, { date = new Date().toISOString().slice(0, 10) } = {}) {
  const rows = (rawContainers || []).map(fmtContainer)
  const groups = [...new Set(rows.map((r) => r.group))]
    .sort((a, b) => (a === '(none)' ? -1 : b === '(none)' ? 1 : a < b ? -1 : a > b ? 1 : 0))
  const groupIndex = new Map(groups.map((g, i) => [g, i]))
  rows.sort((a, b) => (groupIndex.get(a.group) - groupIndex.get(b.group))
    || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const lines = [
    `# Сырой инвентарь running-контейнеров (${date}, stratum)`,
    '',
    'Команда: `docker ps` + `docker inspect` (sudo), только выбранные поля; env/секреты не выводятся.',
    `Всего: ${rows.length} контейнеров, ${groups.length} групп.`,
    '',
    '| Группа | Контейнеры |',
    '|---|---|',
  ]
  for (const g of groups) {
    const names = rows.filter((r) => r.group === g).map((r) => r.name).sort()
    lines.push(`| \`${g}\` | ${names.join(', ')} |`)
  }
  lines.push(
    '',
    '| Группа | Сервис | Контейнер | Образ | Статус | Health | Restart | Priv | docker.sock | User | Порты (host->container) | Сети |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  )
  for (const r of rows) {
    // Последняя колонка — как в снимке 18.12: путь тома docker.sock, иначе «-».
    lines.push(`| \`${r.group}\` | \`${r.service}\` | \`${r.name}\` | \`${r.image}\` | ${r.status} | ${r.health} | ${r.restart} | ${r.priv} | ${r.sock} | ${r.user} | \`${r.ports}\` | \`${r.last}\` |`)
  }
  return lines.join('\n') + '\n'
}

function parseArgs(argv) {
  const opts = { write: false, out: '', date: new Date().toISOString().slice(0, 10) }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--write') opts.write = true
    else if (a === '--out') opts.out = argv[++i] || ''
    else if (a === '--date') opts.date = argv[++i] || opts.date
    else if (a === '--help' || a === '-h') {
      console.log('node scripts/stack-audit-inventory.mjs [--write] [--out <файл>] [--date YYYY-MM-DD]')
      process.exit(0)
    } else { console.error('неизвестный аргумент: ' + a); process.exit(2) }
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const text = renderReport(collectContainers(), { date: opts.date })
  if (opts.write || opts.out) {
    const file = resolve(opts.out || join(ROOT, 'docs', 'reports', `${opts.date}-stack-inventory.md`))
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
    console.log(`stack-audit-inventory: записано ${file}`)
  } else {
    process.stdout.write(text)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (e) { console.error('stack-audit-inventory: ' + e.message); process.exit(2) }
}
