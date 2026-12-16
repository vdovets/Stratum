import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRegistry } from './scripts-catalog.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/scripts-catalog.mjs')

test('scripts-catalog: реестр актуален и содержит все скрипты', () => {
  const r = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /scripts-catalog: \d+ скриптов, \d+ выключателей, реестр актуален/)
  const reg = buildRegistry(root)
  assert.ok(reg.scripts.length > 300)
  for (const s of reg.scripts) assert.ok(fs.existsSync(path.join(root, s.path)), s.path)
  assert.ok(reg.switches.some((s) => s.id === 'timer:analytics-refresh'))
  assert.ok(reg.switches.some((s) => s.id === 'script:install-ocr'))
  assert.ok(reg.scripts.filter((s) => s.path.includes('.test.')).every((s) => s.switchIds.length === 0))
  assert.ok(reg.scripts.filter((s) => s.path.startsWith('scripts/lib/')).every((s) => s.switchIds.length === 0))
  const lockedEntries = ['scripts/agents-diet.mjs', 'scripts/log-watch.mjs', 'scripts/cross-test-run.sh'];
  for (const s of reg.switches) assert.ok(!lockedEntries.includes(s.entry), s.id);
  for (const p of lockedEntries) assert.equal(reg.scripts.find((s) => s.path === p).switchIds.length, 0, p);
})

