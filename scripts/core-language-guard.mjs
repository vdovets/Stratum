#!/usr/bin/env node
// Страж P2 «язык ядра»: вычислительные модули Stratum не должны зависеть от i18n/locale.
// Проверяет импорты и обращения к locale в фиксированном списке ядра; UI-пакет i18n.mjs
// и client.js сюда не входят (они переводят подписи, а не считают).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const CORE_FILES = [
  'infra/spiral-home/e620.mjs',
  'infra/spiral-home/memory.mjs',
  'infra/spiral-home/reglament.mjs',
  'infra/spiral-home/dispatcher.mjs',
  'infra/spiral-home/checks.mjs',
  'infra/spiral-home/noai.mjs',
  'infra/spiral-home/scheme.mjs',
  'infra/spiral-home/audit.mjs',
  'infra/spiral-home/mcp-servers.mjs',
  'infra/spiral-home/selfdev.mjs',
  'infra/spiral-home/updates.mjs',
  'infra/spiral-finance/core.mjs',
  'infra/spiral-finance/extras.mjs',
]

const FORBIDDEN = [
  { id: 'i18n-import', re: /i18n\.mjs/ },
  { id: 'locale-payload', re: /localePayload/ },
  { id: 'ctx-locale', re: /ctx\.locale/ },
  { id: 'locale-property', re: /\.locale\b/ },
  { id: 'locale-path', re: /locale\// },
]

/** Проверить ядро под root; вернуть нарушения и отсутствующие файлы. */
export function scanCore(root, files = CORE_FILES) {
  const violations = []
  const missing = []
  for (const rel of files) {
    const file = path.join(root, rel)
    if (!fs.existsSync(file)) {
      missing.push(rel)
      continue
    }
    const text = fs.readFileSync(file, 'utf8')
    const lines = text.split(/\r?\n/)
    for (const rule of FORBIDDEN) {
      lines.forEach((line, index) => {
        if (rule.re.test(line)) violations.push({ file: rel, line: index + 1, rule: rule.id, text: line.trim().slice(0, 120) })
      })
    }
  }
  return { ok: !violations.length && !missing.length, files: files.length, violations, missing }
}

function main() {
  const args = process.argv.slice(2)
  const json = args.includes('--json')
  const check = args.includes('--check')
  const ri = args.indexOf('--root')
  const root = ri >= 0 ? path.resolve(args[ri + 1] || '.') : process.cwd()
  const result = scanCore(root)
  if (json) console.log(JSON.stringify(result, null, 2))
  else {
    console.log(`ядро языка: файлов ${result.files}, нарушений ${result.violations.length}, отсутствует ${result.missing.length}`)
    for (const v of result.violations) console.log(`  ${v.file}:${v.line} [${v.rule}] ${v.text}`)
    for (const m of result.missing) console.log(`  нет файла: ${m}`)
  }
  if (check && !result.ok) process.exit(1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
