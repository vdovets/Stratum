import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSoftwareFirst } from './software-first-check.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/software-first-check.mjs')

test('software-first-check: правило R-26 на месте в репозитории', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /software-first: правило R-26 на месте/)
})

test('software-first-check: ловит отсутствие правила в пустом дереве', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'software-first-'))
  try {
    const errors = checkSoftwareFirst(tmp)
    assert.ok(errors.some((e) => /docs\/no-ai-first\.md/.test(e)))
    assert.ok(errors.some((e) => /AGENTS\.md/.test(e)))
    assert.ok(errors.some((e) => /R-26/.test(e)))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
