import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

// Страж: установщик для Windows не должен расходиться с таблицей аудита
// (docs/dsh-plugins.md) — версии и пути. Иначе на ноутбуке встанет не то,
// что проверяли, и никто не заметит этого до поломки.

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')

async function read(rel) {
  return readFile(path.join(repo, rel), 'utf8')
}

// Строки установщика: @{ Name = '@stratum/control'; Kind = 'link'; Path = '...'; ... }
export function parsePlugins(script) {
  const rows = []
  const re = /@\{\s*Name\s*=\s*'([^']+)';\s*Kind\s*=\s*'(link|npm)';(.*?)\}/g
  let m
  while ((m = re.exec(script)) !== null) {
    const [, name, kind, rest] = m
    rows.push({
      name,
      kind,
      version: rest.match(/Version\s*=\s*'([^']+)'/)?.[1],
      path: rest.match(/Path\s*=\s*'([^']+)'/)?.[1],
    })
  }
  return rows
}

// Формат строк в аудите разный: «`name` | 0.2.33 |», «`name@0.2.33`»,
// «`name` | 0.3.5 · 4 678/нед». Поэтому берём строки с этим именем и ищем в них
// первый номер версии.
export function auditVersionFor(markdown, name) {
  const lines = markdown.split('\n').filter((line) => line.includes(name))
  const re = /(\d+\.\d+\.\d+)/
  for (const line of lines) {
    const hit = re.exec(line)
    if (hit) return hit[1]
  }
  return undefined
}

test('every registry plugin in the installer is pinned to an audited version', async () => {
  const [script, audit] = await Promise.all([read('scripts/windows-plugins.ps1'), read('docs/dsh-plugins.md')])
  const plugins = parsePlugins(script)

  assert.ok(plugins.length >= 10, `ожидалось не меньше 10 плагинов, разобрано ${plugins.length}`)

  const problems = []
  for (const p of plugins.filter((x) => x.kind === 'npm')) {
    const documented = auditVersionFor(audit, p.name)
    if (!documented) {
      problems.push(`${p.name}: нет версии в docs/dsh-plugins.md`)
      continue
    }
    if (documented !== p.version) {
      problems.push(`${p.name}: установщик ставит ${p.version}, в аудите ${documented}`)
    }
  }
  assert.deepEqual(problems, [])
})

test('every local plugin points at a directory that exists', async () => {
  const script = await read('scripts/windows-plugins.ps1')
  const missing = parsePlugins(script)
    .filter((p) => p.kind === 'link')
    .map((p) => p.path.replace(/\\/g, '/'))
    .filter((rel) => !existsSync(path.join(repo, rel)))
  assert.deepEqual(missing, [])
})

test('the installer leaves the server-only plugins out on purpose', async () => {
  const script = await read('scripts/windows-plugins.ps1')
  const names = parsePlugins(script).map((p) => p.name)
  const serverOnly = [
    '@stratum/approval-telegram',
    '@stratum/question-telegram',
    '@stratum/tags',
    '@stratum/dsh-stratum-mcp',
    '@stratum/dsh-plane-mcp',
    '@stratum/pwa-brand',
  ]
  for (const name of serverOnly) {
    assert.ok(!names.includes(name), `${name} не должен ставиться на ноутбук`)
  }
})

test('PowerShell scripts start with a UTF-8 BOM', () => {
  // PowerShell 5.1 читает файл без BOM как ANSI: русский текст превращается в
  // мусор, и парсер падает на первом же литерале (поймано на живом прогоне 14.12).
  const files = ['scripts/windows-plugins.ps1', 'infra/laptop-bridge/laptop/bridge.ps1']
  for (const rel of files) {
    const buf = readFileSync(path.join(repo, rel))
    assert.ok(
      buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf,
      rel + ' без BOM — PowerShell 5.1 его не прочитает',
    )
  }
})

test('bridge.bat: self-contained base64 combiner with all modes', () => {
  const batBuf = readFileSync(path.join(repo, 'infra/laptop-bridge/laptop/bridge.bat'))
  const text = batBuf.toString('utf8')
  assert.ok(text.includes('\r\n'), 'bridge.bat должен быть с CRLF')
  assert.match(text, /RunAs/)
  assert.match(text, /ArgumentList/)
  assert.match(text, /DSH_BRIDGE_BAT/)
  assert.match(text, /Get-Content -LiteralPath '%~f0'/)
  assert.ok(!text.includes('#__PS_START__'), 'старый маркерный PS-блок не должен оставаться в bat')
  const b64 = text.split(/\r?\n/).filter((l) => l.startsWith('rem B64:')).map((l) => l.slice(8)).join('')
  const decoded = Buffer.from(b64, 'base64')
  const ps = readFileSync(path.join(repo, 'infra/laptop-bridge/laptop/bridge.ps1'))
  assert.equal(decoded.toString('utf8').replace(/^\uFEFF/, '').trim(), ps.toString('utf8').replace(/^\uFEFF/, '').trim())
  const psText = decoded.toString('utf8')
  for (const mode of ['-All', '-Status', '-InstallTask', '-Sensor', '-Tunnel', '-Stop', '-RemoveTask']) {
    assert.ok(psText.includes(mode), 'нет режима ' + mode)
  }
  assert.match(psText, /AllowStartIfOnBatteries/)
  assert.match(psText, /Start-Tunnel/)
  assert.match(psText, /Start-Sensor/)
})
