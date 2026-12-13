#!/usr/bin/env node
/**
 * @file scripts/bridge-health.mjs
 * @role Один способ прочитать `/health` моста: через ssh в контейнер tgbridge.
 * @usage node scripts/bridge-health.mjs [--json]
 * @exports parseHealth, mainRoot, main
 * @invariants Только читает; секретов не печатает — токен Portainer и ключ не нужны.
 *
 * Зачем: 13.12 искал живой `/health` наугад — `curl 127.0.0.1:8098` из контейнера
 * агента не отвечает (мост в другой сети), `ssh root@` не пускает; рабочая команда
 * живёт в деплое: `ssh … docker exec tgbridge node -e fetch(...)`. Теперь она одна.
 */
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_HOST = 'agent@82.23.177.216'
const DEFAULT_PORT = '2222'

/** Разобрать ответ /health в короткую сводку (без сети, поэтому тестируется). */
export function parseHealth(text) {
  const data = JSON.parse(text)
  return {
    version: data.version ?? null,
    uptimeSec: data.uptimeSec ?? null,
    active: data.active ?? 0,
    queued: data.queued ?? 0,
    visible: Boolean(data.visibility && data.visibility.visible),
    visibleSecondsAgo: data.visibility ? data.visibility.secondsAgo ?? null : null,
    skippedVisible: data.notifications ? data.notifications.skippedVisible ?? 0 : 0,
    delivered: data.notifications ? data.notifications.delivered ?? 0 : 0,
  }
}

/** Основное дерево: ключи лежат только в нём, в worktree их нет (как в деплое). */
export function mainRoot(root = ROOT) {
  try {
    const common = execFileSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    return dirname(common)
  } catch {
    return root
  }
}

export function main(argv = process.argv.slice(2)) {
  const host = process.env.BRIDGE_HOST || DEFAULT_HOST
  const port = process.env.BRIDGE_PORT || DEFAULT_PORT
  const keys = mainRoot()
  const key = process.env.BRIDGE_SSH_KEY || join(keys, 'ops/ssh/id_ed25519_stratum')
  const known = process.env.BRIDGE_SSH_KNOWN || join(keys, 'ops/ssh/known_hosts')
  const remote = 'sudo docker exec tgbridge node -e \'fetch("http://127.0.0.1:8098/health").then(r=>r.text()).then(t=>process.stdout.write(t))\''
  let text
  try {
    text = execFileSync('ssh', ['-p', port, '-i', key, '-o', `UserKnownHostsFile=${known}`,
      '-o', 'BatchMode=yes', host, remote], { encoding: 'utf8' })
  } catch (error) {
    console.error(`bridge-health: не смог прочитать /health — ${error.message.split('\n')[0]}`)
    return 2
  }
  const summary = parseHealth(text)
  if (argv.includes('--json')) {
    console.log(JSON.stringify(summary))
  } else {
    console.log(`мост ${summary.version}, uptime ${summary.uptimeSec} с; ходы: ${summary.active} активных, ${summary.queued} в очереди`)
    console.log(`видимость: ${summary.visible ? 'вкладка видна' : 'вкладки нет'}` +
      `${summary.visibleSecondsAgo === null ? '' : `, ${summary.visibleSecondsAgo} с назад`}; ` +
      `погашено из-за видимости: ${summary.skippedVisible}, доставлено: ${summary.delivered}`)
  }
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('bridge-health.mjs')) {
  process.exit(main())
}
