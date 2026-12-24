import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('автоматические регламентные PR обходят preflight с причиной в теле', () => {
  for (const [file, marks] of [
    ['scripts/journal-slot-check.mjs', ['--allow-no-preflight', 'preflight-bypass:']],
    ['scripts/analytics-refresh-run.sh', ['--allow-no-preflight', 'preflight-bypass:']],
    ['scripts/journal-polygon-run.sh', ['--allow-no-preflight', 'preflight-bypass:']],
    ['scripts/debt-sweep.mjs', ['--allow-no-preflight', 'preflight-bypass:']],
    ['scripts/portal-pulse.mjs', ['--allow-no-preflight', 'preflight-bypass:']],
  ]) {
    const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    for (const mark of marks) assert.ok(text.includes(mark), file + ' без ' + mark)
  }
})
