#!/usr/bin/env node
/**
 * @file scripts/rotate-mcp-tokens.mjs
 * @role Шаг 4 ротации пяти MCP-токенов Яндекса по `docs/control-and-safety.md` §24:
 *       бэкап профиля, замена пяти строк `Authorization: "OAuth …"`, проверка,
 *       уборка `/tmp/dsh-secrets`. Значения токенов не печатаются никогда.
 * @uses /tmp/dsh-secrets/mcp-yandex-{disk,calendar,mail,telemost,admin}
 * @run node scripts/rotate-mcp-tokens.mjs [--dry-run] [--keep-secrets]
 *
 * Порядок целиком (§24): отозвать доступ приложения на
 * https://id.yandex.ru/personal/data-access → выпустить пять новых токенов →
 * собрать их через `scripts/ask-secret.sh` → этот скрипт → перезапуск DSH →
 * проверить веб, бота и `/health` → запись в `docs/incidents.md`.
 *
 * Почему скрипт, а не руками: профиль целиком не читают (там живые токены),
 * а точечная правка «в редакторе» рано или поздно вынесет значение в журнал
 * сессии. Здесь значения живут только в памяти процесса.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const PROFILE = process.env.DSH_PROFILE ?? '/root/.dsh/profiles/web/cordis.patch.yml'
const SECRETS = process.env.DSH_SECRETS_DIR ?? '/tmp/dsh-secrets'
const NAMES = ['disk', 'calendar', 'mail', 'telemost', 'admin']
const TOKEN = /^y0__[A-Za-z0-9_-]{16,}$/
/** Строка профиля, которую меняем: `Authorization: "OAuth <токен>"`. */
const LINE = /^(\s*Authorization:\s*"OAuth\s+)([A-Za-z0-9_-]+)("\s*)$/

const dryRun = process.argv.includes('--dry-run')
const keepSecrets = process.argv.includes('--keep-secrets')

/** Сообщение об ошибке без значений: только имя сервера и причина. */
function fail(message, details = []) {
  console.error(`стоп: ${message}`)
  for (const line of details) console.error(`  - ${line}`)
  process.exit(2)
}

/** Длина — безопасная замена самому значению при отчёте. */
const len = (value) => `${value.length} символов`

/** Читает токен сервера и проверяет форму; значение не печатает. */
function readSecret(name) {
  const file = path.join(SECRETS, `mcp-yandex-${name}`)
  if (!fs.existsSync(file)) {
    fail(`нет файла секрета для mcp-yandex-${name}`, [
      `ожидался ${file}`,
      `соберите: bash scripts/ask-secret.sh mcp-yandex-${name} --pattern '^y0__[A-Za-z0-9_-]{16,}$'`,
    ])
  }
  const value = fs.readFileSync(file, 'utf8').replace(/\s+/g, '')
  if (!TOKEN.test(value)) {
    fail(`секрет mcp-yandex-${name} не похож на токен Яндекс 360`, [
      `нужен y0__ и 16+ символов [A-Za-z0-9_-], получено ${len(value)}`,
      'удалите файл и введите токен заново через scripts/ask-secret.sh',
    ])
  }
  return value
}

/** js-yaml лежит рядом с профилем или в установке DSH — берём первый найденный. */
function loadYaml() {
  const require = createRequire(import.meta.url)
  const roots = [
    path.join(path.dirname(PROFILE), 'node_modules'),
    '/usr/local/lib/node_modules/@deepseek-ai/dsh',
    process.cwd(),
  ]
  for (const root of roots) {
    try {
      return require(require.resolve('js-yaml', { paths: [root] }))
    } catch {
      // следующая догадка
    }
  }
  return undefined
}

/** Профиль битым быть не должен: после записи его читает сам DSH. */
function assertYaml(text) {
  const yaml = loadYaml()
  if (yaml === undefined) return 'js-yaml не найден — проверка YAML пропущена'
  try {
    yaml.load(text)
    return 'YAML разбирается'
  } catch (error) {
    fail('профиль перестал быть валидным YAML — правка отменена', [String(error.message)])
  }
}

function main() {
  if (!fs.existsSync(PROFILE)) fail(`нет профиля: ${PROFILE}`)

  const secrets = new Map(NAMES.map((name) => [name, readSecret(name)]))
  const before = fs.readFileSync(PROFILE, 'utf8')
  const lines = before.split('\n')

  let current
  let replaced = 0
  const seen = new Set()
  const oldTokens = []
  const report = []

  const next = lines.map((line) => {
    // Любой новый плагин закрывает предыдущий блок: иначе один `Authorization`
    // мог бы уехать в чужой блок, если у mcp-yandex его не окажется.
    const block = /^\s*-\s*id:\s*(\S+)\s*$/.exec(line)
    if (block !== null) {
      current = block[1].startsWith('mcp-yandex-') ? block[1].slice('mcp-yandex-'.length) : undefined
      return line
    }
    if (current === undefined) return line
    const hit = LINE.exec(line)
    if (hit === null) return line

    const [, head, old, tail] = hit
    const value = secrets.get(current)
    if (value === undefined) {
      fail(`в профиле есть mcp-yandex-${current}, а токена для него нет`, [
        `соберите: bash scripts/ask-secret.sh mcp-yandex-${current} --pattern '^y0__[A-Za-z0-9_-]{16,}$'`,
      ])
    }
    if (seen.has(current)) fail(`у mcp-yandex-${current} больше одной строки Authorization`)
    if (old === value) {
      fail(`токен mcp-yandex-${current} совпадает со старым`, [
        'похоже, перевыпуск не сделали или перепутали файл; после отзыва доступа старый токен мёртв',
      ])
    }

    seen.add(current)
    replaced += 1
    oldTokens.push(old)
    report.push(`${current}: ${len(old)} → ${len(value)}`)
    current = undefined
    return `${head}${value}${tail}`
  })

  if (replaced !== NAMES.length) {
    fail(`заменено ${replaced} из ${NAMES.length}`, [
      `не нашлись: ${NAMES.filter((name) => !seen.has(name)).join(', ') || '—'}`,
      'структура профиля изменилась: сверьте `- id: mcp-yandex-*` и строку Authorization',
    ])
  }

  const after = next.join('\n')
  const status = assertYaml(after)

  // Смысл ротации: ни одного старого значения в профиле, все пять новых на месте.
  const stillOld = oldTokens.filter((value) => after.includes(value))
  if (stillOld.length > 0) fail(`старые значения остались в профиле: ${stillOld.length} из ${oldTokens.length}`)
  const missing = NAMES.filter((name) => after.includes(`OAuth ${secrets.get(name)}`) === false)
  if (missing.length > 0) fail(`не подтвердилась замена для: ${missing.join(', ')}`)

  if (dryRun) {
    console.log('сухой прогон: профиль не менялся')
    for (const line of report) console.log(`  ${line}`)
    console.log(`  ${status}`)
    return
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const backup = `${PROFILE}.bak-${stamp}-rotate`
  fs.copyFileSync(PROFILE, backup)
  fs.chmodSync(backup, 0o600)
  fs.writeFileSync(PROFILE, after)

  for (const line of report) console.log(`  ${line}`)
  console.log(`  заменено: ${replaced} из ${NAMES.length}`)
  console.log(`  бэкап: ${backup}`)
  console.log(`  ${status}`)

  if (keepSecrets) {
    console.log(`  секреты оставлены в ${SECRETS} (--keep-secrets)`)
  } else {
    fs.rmSync(SECRETS, { recursive: true, force: true })
    console.log(`  секреты удалены: ${SECRETS}`)
  }

  console.log('дальше: перезапуск DSH (после «да» владельца), затем веб, бот и /health')
}

main()
