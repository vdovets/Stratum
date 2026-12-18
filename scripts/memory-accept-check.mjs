#!/usr/bin/env node
/**
 * @file scripts/memory-accept-check.mjs
 * @role Машинный гейт лёгкой памяти: прогоняет `memory.mjs --accept` на изолированном
 *       индексе; для правок карты знаний и локального каталога шаг блокирует PR.
 * @exports RELEVANT, needsAcceptance, runAcceptance, main
 * @invariants Не трогает живой индекс `.cache/memory`; строит временный в mkdtemp.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

export const RELEVANT = [
  'docs/knowledge-map.md',
  'docs/memory-local.md',
  'scripts/memory.mjs',
  'scripts/memory.test.mjs',
]

export function needsAcceptance(files = []) {
  return files.some((file) => RELEVANT.includes(file))
}

export function runAcceptance({ root = ROOT, spawn = spawnSync, mkdtemp = mkdtempSync, rm = rmSync } = {}) {
  const dir = mkdtemp(join(tmpdir(), 'memory-accept-'))
  try {
    const r = spawn(process.execPath, [
      join(root, 'scripts/memory.mjs'),
      '--accept',
      '--index', join(dir, 'memory.sqlite'),
      '--recall', join(dir, 'no-recall.tsv'),
    ], { cwd: root, encoding: 'utf8' })
    return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() }
  } finally {
    rm(dir, { recursive: true, force: true })
  }
}

export function main(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--files')
  if (i >= 0) {
    const files = String(argv[i + 1] || '').split(',').map((s) => s.trim()).filter(Boolean)
    if (!needsAcceptance(files)) {
      console.log('правок карты/локальной памяти нет — приёмка пропущена')
      return 0
    }
  }
  const res = runAcceptance()
  console.log(res.out)
  return res.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = main()
}
