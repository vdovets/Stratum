#!/usr/bin/env node
/**
 * @file scripts/agents-audit.mjs
 * @role Аудит стартового промпта без модели: размер и вклад в токены AGENTS.md
 *       репозитория, глобального ~/.dsh/AGENTS.md, каталога скиллов/инъекций;
 *       сравнение с целью диеты (8 КБ) и прежним замером. Только чтение.
 * @usage node scripts/agents-audit.mjs [--root <каталог>] [--home <DSH_HOME>]
 *        [--target <байт>] [--baseline <байт>] [--json]
 */
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skillsBudget } from './context-budget.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BYTES_PER_TOKEN = 3.8
const TARGET_BYTES = 8192
const BASELINE_BYTES = 15225

export function inspectAgents({ root = ROOT, home = process.env.DSH_HOME || join(homedir(), '.dsh'), targetBytes = TARGET_BYTES, baselineBytes = BASELINE_BYTES } = {}) {
  const repoFile = join(root, 'AGENTS.md')
  const globalFile = join(home, 'AGENTS.md')
  const repoText = existsSync(repoFile) ? readFileSync(repoFile, 'utf8') : ''
  const globalText = existsSync(globalFile) ? readFileSync(globalFile, 'utf8') : ''
  const repoBytes = Buffer.byteLength(repoText, 'utf8')
  const globalBytes = Buffer.byteLength(globalText, 'utf8')
  const skills = skillsBudget(root)
  const blocks = [...globalText.matchAll(/<!--\s*([A-Za-z0-9_-]+):start\s*-->/g)].map((m) => m[1])
  const injections = {
    globalAgentsBytes: globalBytes,
    globalAgentsTokens: Math.round(globalBytes / BYTES_PER_TOKEN),
    blocks,
    skillsChars: skills.chars,
    skillsTokens: skills.tokens,
    text: globalBytes + skills.chars,
    tokens: Math.round(globalBytes / BYTES_PER_TOKEN) + skills.tokens,
  }
  const repo = {
    bytes: repoBytes,
    tokens: Math.round(repoBytes / BYTES_PER_TOKEN),
    lines: repoText ? repoText.split('\n').length : 0,
    sections: (repoText.match(/^## /gm) || []).length,
    targetBytes,
    overTarget: repoBytes > targetBytes,
    baselineBytes,
    savedBytes: baselineBytes - repoBytes,
    savedTokens: Math.round((baselineBytes - repoBytes) / BYTES_PER_TOKEN),
  }
  const totalTokens = repo.tokens + injections.tokens
  return {
    repo,
    global: { path: globalFile, present: existsSync(globalFile), bytes: globalBytes, tokens: Math.round(globalBytes / BYTES_PER_TOKEN) },
    skills,
    injections,
    totalTokens,
    ok: repoBytes <= 16384 && skills.errors.length === 0,
    errors: [...skills.errors, ...(repoBytes > 16384 ? ['AGENTS.md больше лимита links-check 16384 байт'] : [])],
  }
}

export function formatReport(a) {
  const lines = [
    `AGENTS.md репо: ${a.repo.bytes} байт ≈ ${a.repo.tokens} токенов, ${a.repo.lines} строк, ${a.repo.sections} разделов (цель ${a.repo.targetBytes} байт${a.repo.overTarget ? ' — выше цели' : ' — в цели'})`,
    `было до диеты: ${a.repo.baselineBytes} байт ≈ ${Math.round(a.repo.baselineBytes / BYTES_PER_TOKEN)} токенов → экономия ${a.repo.savedBytes} байт ≈ ${a.repo.savedTokens} токенов`,
    `глобальный ~/.dsh/AGENTS.md: ${a.global.present ? `${a.global.bytes} байт ≈ ${a.global.tokens} токенов` : 'нет'}${a.injections.blocks.length ? ` (блоки: ${a.injections.blocks.join(', ')})` : ''}`,
    `скиллы/инъекции: ${a.skills.count} шт., каталог ${a.skills.chars} симв. ≈ ${a.skills.tokens} токенов; всего глобальные инъекции ≈ ${a.injections.tokens} токенов`,
    `итого старт (AGENTS + глобальный + скиллы, без схемы инструментов): ≈ ${a.totalTokens} токенов`,
    a.errors.length ? `ошибки: ${a.errors.join('; ')}` : 'ошибки: нет',
  ]
  return lines.join('\n')
}

function parseArgs(argv) {
  const out = { json: false, root: ROOT, home: process.env.DSH_HOME || join(homedir(), '.dsh'), targetBytes: TARGET_BYTES, baselineBytes: BASELINE_BYTES }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--root') { out.root = argv[++i] || out.root }
    else if (a === '--home') { out.home = argv[++i] || out.home }
    else if (a === '--target') { out.targetBytes = Number(argv[++i]) || out.targetBytes }
    else if (a === '--baseline') { out.baselineBytes = Number(argv[++i]) || out.baselineBytes }
    else if (a === '--help' || a === '-h') out.help = true
    else out.error = 'неизвестный аргумент ' + a
  }
  return out
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (opts.help) {
    console.log('использование: node scripts/agents-audit.mjs [--root <каталог>] [--home <DSH_HOME>] [--target <байт>] [--baseline <байт>] [--json]')
    return 0
  }
  if (opts.error) { console.error('ошибка: ' + opts.error); return 2 }
  const result = inspectAgents(opts)
  if (opts.json) console.log(JSON.stringify(result, null, 2))
  else console.log(formatReport(result))
  return result.ok ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main()
}
