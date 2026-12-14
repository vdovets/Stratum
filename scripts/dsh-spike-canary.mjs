#!/usr/bin/env node
/**
 * E0.5 canary: the pinned DSH version must still expose session events to a
 * plugin in a disposable DSH_HOME. No credentials are read or printed.
 * Exit 0 only when the version matches and the event probe reports
 * session/created; the expected MISSING_CREDENTIAL exit is ignored.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXPECTED = '0.2.2-rc.5'
const DSH = process.env.DSH_BIN || 'dsh'

function run(args, options = {}) {
  return spawnSync(DSH, args, {
    encoding: 'utf8',
    timeout: 90_000,
    ...options,
  })
}

const version = run(['--version'])
if (version.status !== 0) {
  console.error('canary: dsh --version failed: ' + (version.stderr || version.error?.message || 'unknown'))
  process.exit(1)
}
const actual = version.stdout.trim()
if (actual !== EXPECTED) {
  console.error(`canary: DSH ${actual} is not the pinned ${EXPECTED}`)
  process.exit(1)
}

const home = mkdtempSync(join(tmpdir(), 'dsh-spike-canary-'))
try {
  const probe = join(ROOT, 'docs/experiments/dsh-spike-probe/event-probe.js')
  const overlay = join(home, 'event-overlay.yml')
  writeFileSync(overlay, "- insert:\n    - id: stratum-dsh-spike-canary\n      name: " + probe + "\n")
  const result = run(['headless', '--patch', overlay, 'Reply with exactly: ok'], {
    env: { ...process.env, DSH_HOME: home },
  })
  const output = `${result.stdout}\n${result.stderr}`
  if (!output.includes('SPIKE_LOADED') || !output.includes('SPIKE_EVENT session/created')) {
    console.error('canary: plugin or session/created event missing')
    console.error(output.split('\n').filter((line) => /SPIKE_|MISSING_CREDENTIAL|warning/.test(line)).join('\n'))
    process.exit(1)
  }
  console.log(`canary ok: DSH ${actual}; event probe loaded; session/created observed`)
} finally {
  rmSync(home, { recursive: true, force: true })
}
