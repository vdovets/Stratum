import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PRESETS_DIR,
  applyPresets,
  loadPresets,
  parseProfileYaml,
  sections,
  presetIdOf,
} from './dsh-profile-presets.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'dsh-profile-presets.mjs')

const OLD_MINIMUM = `# Пресет «Минимум» (старый)
- insert:
    - id: preset-minimum
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: minimum
        name: Минимум
        plugins:
          - id: tool-fs
            name: '@deepseek-ai/dsh-tool-fs'
`

const PROFILE_HEAD = `# Общий заголовок профиля
- id: ui-settings-general
  config:
    sectionOrder: 10

# Плагины MCP
- insert:
    - id: mcp-gateway
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        transport: streamable-http
`

const PROFILE_TAIL = `
# 16.12.2026: Plane и laptop идут через MCP-шлюз
- id: plane-mcp
  disabled: true
- id: laptop-mcp
  disabled: true
`

const sampleProfile = () => `${PROFILE_HEAD}
${OLD_MINIMUM}${PROFILE_TAIL}`

test('sections: пресет опознаётся, секция с заголовочным комментарием, соседние комменты целы', () => {
  const lines = sampleProfile().split('\n')
  const secs = sections(lines)
  const ids = secs.map((s) => presetIdOf(lines, s)).filter(Boolean)
  assert.deepEqual(ids, ['minimum'])
  const sec = secs.find((s) => presetIdOf(lines, s) === 'minimum')
  assert.match(lines[sec.start], /Пресет «Минимум» \(старый\)/)
  assert.match(lines[sec.end], /dsh-tool-fs/)
})

test('applyPresets: заменяет старую секцию minimum, вставляет четыре новых, чужие пункты целы', () => {
  const presets = loadPresets(PRESETS_DIR)
  assert.deepEqual(presets.map((p) => p.id), ['minimum', 'admin', 'mail', 'planner', 'developer'])
  const result = applyPresets(sampleProfile(), presets)
  assert.deepEqual(result.replaced, ['minimum'])
  assert.deepEqual(result.inserted, ['admin', 'mail', 'planner', 'developer'])
  const counts = (result.text.match(/^    - id: preset-(minimum|admin|planner|developer)$/gm) || [])
  assert.equal(counts.length, 4)
  assert.equal((result.text.match(/id: preset-minimum/g) || []).length, 1, 'дубль minimum')
  assert.match(result.text, /presets\/tool-restrict\/index\.js/)
  assert.ok(!result.text.includes('старый'), 'старый заголовочный комментарий ушёл')
  assert.match(result.text, /# Общий заголовок профиля/)
  assert.match(result.text, /# Плагины MCP/)
  assert.match(result.text, /# 16\.12\.2026: Plane и laptop идут через MCP-шлюз/)
  assert.match(result.text, /- id: plane-mcp/)
  assert.match(result.text, /- id: ui-settings-general/)
  // администратор и планер — с MCP-шлюзом, минимум и разработчик — без
  const block = (id) => {
    const i = result.text.indexOf(`id: preset-${id}`)
    const j = result.text.indexOf('\n\n', i)
    return result.text.slice(i, j === -1 ? undefined : j)
  }
  assert.ok(!block('minimum').includes('dsh-mcp-client'))
  assert.ok(block('admin').includes('dsh-mcp-client'))
  assert.ok(block('planner').includes('dsh-mcp-client'))
  assert.ok(!block('developer').includes('dsh-mcp-client'))
})

test('applyPresets: повторный вызов идемпотентен', () => {
  const presets = loadPresets(PRESETS_DIR)
  const once = applyPresets(sampleProfile(), presets)
  const twice = applyPresets(once.text, presets)
  assert.equal(twice.text, once.text)
  assert.deepEqual(twice.replaced, ['minimum', 'admin', 'mail', 'planner', 'developer'])
  assert.deepEqual(twice.inserted, [])
})

test('applyPresets: дубликат пресета в профиле — ошибка', () => {
  const presets = loadPresets(PRESETS_DIR)
  const dup = `${sampleProfile()}\n${OLD_MINIMUM}`
  assert.throws(() => applyPresets(dup, presets), /несколько секций preset-minimum/)
})

test('applyPresets: профиль без пресетов — вставка только, без замен', () => {
  const presets = loadPresets(PRESETS_DIR)
  const result = applyPresets(`${PROFILE_HEAD}${PROFILE_TAIL}`, presets)
  assert.deepEqual(result.replaced, [])
  assert.deepEqual(result.inserted, ['minimum', 'admin', 'mail', 'planner', 'developer'])
  assert.equal((result.text.match(/id: preset-/g) || []).length, 5)
})

test('parseProfileYaml: тег !!js не ломает проверку (если js-yaml найден)', () => {
  const text = `${PROFILE_HEAD}
- id: tool-bash
  disabled: !!js process.platform === 'win32'
`
  const r = parseProfileYaml(text, tmpdir())
  assert.ok(r.status === 'ok' || r.status === 'skipped', `status: ${r.status} ${r.error}`)
  assert.equal(r.error, '')
})

test('CLI: --check (1) → --apply (бэкап 600, запись) → --check (0) → --rollback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-presets-'))
  const profile = join(dir, 'cordis.patch.yml')
  writeFileSync(profile, sampleProfile())
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, '--profile', profile, '--presets-dir', PRESETS_DIR, ...args], { encoding: 'utf8' })

  const check1 = run('--check')
  assert.equal(check1.status, 1, check1.stdout + check1.stderr)
  assert.match(check1.stdout, /НУЖНО ПРИМЕНИТЬ/)
  assert.equal(readFileSync(profile, 'utf8'), sampleProfile(), '--check не должен писать')

  const apply = run('--apply')
  assert.equal(apply.status, 0, apply.stdout + apply.stderr)
  assert.match(apply.stdout, /записано; бэкап: /)
  assert.match(readFileSync(profile, 'utf8'), /presets\/tool-restrict\/index\.js/)
  const backups = readdirSync(dir).filter((n) => n.startsWith('cordis.patch.yml.bak-presets-'))
  assert.equal(backups.length, 1)
  assert.equal(statSync(join(dir, backups[0])).mode & 0o777, 0o600)
  assert.equal(readFileSync(join(dir, backups[0]), 'utf8'), sampleProfile())

  const check2 = run('--check')
  assert.equal(check2.status, 0, check2.stdout + check2.stderr)
  assert.match(check2.stdout, /актуально/)

  const apply2 = run('--apply')
  assert.equal(apply2.status, 0)
  assert.match(apply2.stdout, /изменений нет, бэкап не нужен/)
  assert.equal(readdirSync(dir).filter((n) => n.startsWith('cordis.patch.yml.bak-presets-')).length, 1)

  const rb = run('--rollback')
  assert.equal(rb.status, 0, rb.stdout + rb.stderr)
  assert.match(rb.stdout, /откатано из /)
  assert.equal(readFileSync(profile, 'utf8'), sampleProfile())
})

test('CLI: --rollback без бэкапа — код 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-presets-empty-'))
  const profile = join(dir, 'cordis.patch.yml')
  writeFileSync(profile, sampleProfile())
  const r = spawnSync(process.execPath, [SCRIPT, '--profile', profile, '--rollback'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
  assert.match(r.stdout, /нет бэкапа/)
})
