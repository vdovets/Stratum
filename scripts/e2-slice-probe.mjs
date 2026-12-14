#!/usr/bin/env node
/** Run the E2.4.1 vertical-slice probe in an isolated DSH headless home. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DSH = process.env.DSH_BIN || 'dsh'
const mode = process.argv[2] || 'none'
const home = mkdtempSync(join(tmpdir(), 'e2-slice-home-'))
const journal = join(home, 'actions.jsonl')
const effect = join(home, 'effect.txt')
try {
  const add = spawnSync(DSH, ['plugin', '--profile', 'headless', 'add', '/workspace/infra/dsh-tags'], { encoding: 'utf8', env: { ...process.env, DSH_HOME: home }, timeout: 90000 })
  if (add.status !== 0) { console.error('add failed', add.stderr || add.stdout); process.exit(1) }
  const overlay = join(home, 'overlay.yml')
  writeFileSync(overlay, `- insert:\n    - id: stratum-e2-slice-probe\n      name: ${join(ROOT, 'docs/experiments/spiral-slice-probe/slice-probe.js')}\n`)
  const run = spawnSync(DSH, ['headless', '--patch', overlay, 'Reply with exactly: ok'], { encoding: 'utf8', env: { ...process.env, DSH_HOME: home, SLICE_APPROVAL: mode, SLICE_JOURNAL: journal, SLICE_EFFECT: effect }, timeout: 90000 })
  const out = `${run.stdout}\n${run.stderr}`
  console.log(out.split('\n').filter((l) => /SLICE|MISSING_CREDENTIAL/.test(l)).join('\n'))
  console.log('mode=' + mode, 'effect=' + existsSync(effect), 'journal=' + (existsSync(journal) ? readFileSync(journal, 'utf8').trim().split('\n').length : 0))
} finally {
  rmSync(home, { recursive: true, force: true })
}
