#!/usr/bin/env node
/**
 * @file scripts/lib/script-switch.mjs
 * @role Чтение выключателей операционных скриптов из var/script-switches.json.
 * @usage node scripts/lib/script-switch.mjs <id> [--soft]
 * @invariants Нет файла/ошибка чтения → скрипт включён; --soft печатает причину и выходит 0.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function mainRoot() {
  try {
    const common = execFileSync('git', ['-C', SCRIPT_ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
    if (common) return path.dirname(common)
  } catch { /* не git — работаем от каталога скрипта */ }
  return SCRIPT_ROOT
}

const ROOT = mainRoot()

export function switchFile(root = ROOT) {
  return process.env.SCRIPT_SWITCHES_FILE || path.join(root, 'var', 'script-switches.json')
}

export function readSwitchState(file = switchFile()) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    return raw && raw.switches && typeof raw.switches === 'object' ? raw.switches : {}
  } catch {
    return {}
  }
}

export function isEnabled(id, file = switchFile()) {
  return readSwitchState(file)[id] !== false
}

export function disabledMessage(id) {
  return `выключено владельцем: ${id} (портал → «Скрипты»)`
}

function main(argv = process.argv.slice(2)) {
  const soft = argv.includes('--soft')
  const id = argv.find((arg) => !arg.startsWith('--'))
  if (!id) {
    console.error('использование: node scripts/lib/script-switch.mjs <id> [--soft]')
    process.exit(2)
  }
  if (!isEnabled(id)) {
    console.error(disabledMessage(id))
    process.exit(soft ? 0 : 2)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
