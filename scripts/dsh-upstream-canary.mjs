#!/usr/bin/env node
/**
 * E2.3 upstream canary: whatever DSH is installed (the workflow installs
 * @latest), verify that its plugin loader still delivers session/created in a
 * disposable DSH_HOME. It never reads credentials and never touches the live
 * profile. A red run means "do not upgrade DSH yet", not "stop work".
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isSupportedDsh, SUPPORTED_DSH } from '../infra/spiral-adapter/index.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DSH = process.env.DSH_BIN || 'dsh'
const run = (args, options = {}) => spawnSync(DSH, args, { encoding: 'utf8', timeout: 90_000, ...options })

const version = run(['--version'])
if (version.status !== 0) {
  console.error('upstream canary: dsh --version failed: ' + (version.stderr || version.error?.message || 'unknown'))
  process.exit(1)
}
const actual = version.stdout.trim()
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  DSH_HOME: '',
}
const home = mkdtempSync(join(tmpdir(), 'dsh-upstream-canary-'))
let exitCode = 0
try {
  const probe = join(ROOT, 'docs/experiments/dsh-spike-probe/event-probe.js')
  const overlay = join(home, 'event-overlay.yml')
  writeFileSync(overlay, '- insert:\n    - id: stratum-dsh-upstream-canary\n      name: ' + probe + '\n')
  const result = run(['headless', '--patch', overlay, 'Reply with exactly: ok'], {
    env: { ...env, DSH_HOME: home },
  })
  const output = `${result.stdout}\n${result.stderr}`
  const markers = output.includes('SPIKE_LOADED') && output.includes('SPIKE_EVENT session/created')
  const expectedNonZero = result.status !== 0 && /MISSING_CREDENTIAL/.test(output)
  const cleanExit = result.status === 0
  if (result.error || result.signal || !markers || !(cleanExit || expectedNonZero)) {
    exitCode = 1
    console.error(`upstream canary RED: DSH ${actual}; status=${result.status} signal=${result.signal ?? 'none'}`)
    console.error((result.stderr || result.stdout || String(result.error || '')).slice(-2000))
  } else {
    const status = actual === SUPPORTED_DSH ? 'supported' : actual.startsWith('0.3.') ? 'unverified' : 'unsupported'
    console.log(`upstream canary ok: DSH ${actual}; adapter pin ${SUPPORTED_DSH} (${status}); event probe loaded; session/created observed`)
  }
} finally {
  rmSync(home, { recursive: true, force: true })
}
process.exit(exitCode)
