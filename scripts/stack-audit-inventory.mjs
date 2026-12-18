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
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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

/** Пути файлового restic-бэкапа: читаются из infra/backup/stratum-backup.sh (BACKUP_PATHS),
 *  чтобы список не дрейфовал; fallback — значения 18.12. */
const DEFAULT_BACKUP_PATHS = [
  '/opt/stacks',
  '/srv/stratum/volume',
  '/opt/ops-runner',
  '/usr/local/bin',
  '/etc/systemd/system',
  '/root/.config/rclone',
]
function loadBackupPaths() {
  try {
    const text = readFileSync(join(ROOT, 'infra', 'backup', 'stratum-backup.sh'), 'utf8')
    const m = /^BACKUP_PATHS="([^"]+)"/m.exec(text)
    if (m) {
      const list = m[1].split(/\s+/).filter(Boolean)
      if (list.length) return list
    }
  } catch { /* fallback */ }
  return DEFAULT_BACKUP_PATHS
}
export const RESTIC_BACKUP_PATHS = loadBackupPaths()

function fmtMem(bytes) {
  if (!bytes) return '-'
  const g = bytes / 1073741824
  if (g >= 1) return (g % 1 === 0 ? String(g) : g.toFixed(1)) + 'g'
  return Math.round(bytes / 1048576) + 'm'
}

function fmtCpu(nano) {
  if (!nano) return '-'
  return String(Number((nano / 1e9).toFixed(2)))
}

function envKeys(c) {
  const keys = (c?.Config?.Env || []).map((e) => String(e).split('=')[0]).filter(Boolean).sort()
  return keys.join(', ') || '-'
}

function volumeMounts(c) {
  return (c?.Mounts || []).filter((m) => m?.Type === 'volume')
}

function fmtContainer(c) {
  const labels = c?.Config?.Labels || {}
  const group = labels['com.docker.compose.project'] || '(none)'
  const name = String(c?.Name || '').replace(/^\//, '')
  const service = labels['com.docker.compose.service'] || name
  const mounts = c?.Mounts || []
  const hc = c?.HostConfig || {}
  const sock = mounts.some((m) => m?.Destination === '/var/run/docker.sock'
    || /docker\.sock$/.test(String(m?.Source || '')))
  return {
    group,
    service,
    name,
    image: c?.Config?.Image || '-',
    status: c?.State?.Status || '-',
    health: c?.State?.Health?.Status || '-',
    restart: hc.RestartPolicy?.Name || '-',
    priv: hc.Privileged ? 'да' : 'нет',
    sock: sock ? 'да' : 'нет',
    user: c?.Config?.User || '-',
    mem: fmtMem(hc.Memory),
    cpu: fmtCpu(hc.NanoCpus),
    pids: hc.PidsLimit ? String(hc.PidsLimit) : '-',
    ro: hc.ReadonlyRootfs ? 'да' : 'нет',
    capdrop: (hc.CapDrop || []).join(',') || '-',
    ports: fmtPorts(c),
    nets: Object.keys(c?.NetworkSettings?.Networks || {}).sort().join(', ') || '-',
    env: envKeys(c),
    volumes: volumeMounts(c).map((m) => `${m.Name || '?'}:${m.Destination || '?'}`).join(', ') || '-',
    last: sock ? '/var/run/docker.sock' : '-',
  }
}

/** Отрисовать markdown-снимок в формате docs/reports/<дата>-stack-inventory.md. */
export function renderReport(rawContainers, { date = new Date().toISOString().slice(0, 10) } = {}) {
  const raws = rawContainers || []
  const rows = raws.map(fmtContainer)
  const groups = [...new Set(rows.map((r) => r.group))]
    .sort((a, b) => (a === '(none)' ? -1 : b === '(none)' ? 1 : a < b ? -1 : a > b ? 1 : 0))
  const groupIndex = new Map(groups.map((g, i) => [g, i]))
  rows.sort((a, b) => (groupIndex.get(a.group) - groupIndex.get(b.group))
    || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const lines = [
    `# Сырой инвентарь running-контейнеров (${date}, stratum)`,
    '',
    'Команда: `docker ps` + `docker inspect` (sudo), только выбранные поля; env/секреты не выводятся',
    '(у env — только имена ключей, без значений).',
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
    '| Группа | Сервис | Контейнер | Образ | Статус | Health | Restart | Priv | docker.sock | User | Mem | CPU | Pids | RO | Порты (host->container) | Сети | Env-ключи | Тома (volume) |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  )
  for (const r of rows) {
    lines.push(`| \`${r.group}\` | \`${r.service}\` | \`${r.name}\` | \`${r.image}\` | ${r.status} | ${r.health} | ${r.restart} | ${r.priv} | ${r.sock} | ${r.user} | ${r.mem} | ${r.cpu} | ${r.pids} | ${r.ro} | \`${r.ports}\` | \`${r.nets}\` | ${r.env} | \`${r.volumes}\` |`)
  }
  lines.push(
    '',
    '## Именованные тома и файловый restic',
    '',
    '`BACKUP_PATHS` ночного restic: ' + RESTIC_BACKUP_PATHS.map((p) => `\`${p}\``).join(', ') + '.',
    'Именованные тома Docker лежат в `/var/lib/docker/volumes` вне `BACKUP_PATHS`; базы и объекты — через логические дампы (Plane/BTC) и MinIO-зеркало (C3), файловый снимок живых томов для БД не согласован.',
    '',
    '| Контейнер | Volume | Путь в контейнере | В restic (BACKUP_PATHS) |',
    '|---|---|---|---|',
  )
  const volRows = []
  for (const c of raws) {
    const name = String(c?.Name || '').replace(/^\//, '')
    for (const m of volumeMounts(c)) {
      const src = String(m.Source || '')
      const covered = RESTIC_BACKUP_PATHS.some((p) => src === p || src.startsWith(p + '/'))
      volRows.push({ name, volume: m.Name || '?', dest: m.Destination || '?', covered: covered ? 'да' : 'нет' })
    }
  }
  volRows.sort((a, b) => a.name.localeCompare(b.name) || a.volume.localeCompare(b.volume))
  for (const v of volRows) {
    lines.push(`| \`${v.name}\` | \`${v.volume}\` | \`${v.dest}\` | ${v.covered} |`)
  }
  if (!volRows.length) lines.push('| - | - | - | - |')
  lines.push('', `Именованных томов: ${volRows.length}; вне BACKUP_PATHS: ${volRows.filter((v) => v.covered === 'нет').length}.`)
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
