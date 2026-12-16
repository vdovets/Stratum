#!/usr/bin/env node
// Один гейт: все локальные проверки одним вызовом, без модели и сети.
// Использование: node scripts/one-gate.mjs [--json] [--only a,b] [--skip c] [--timeout-ms N] [--root dir]
import { runGate, formatGate } from '../infra/dsh-one-gate/gate.mjs'

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(`--${name}`)
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}
const list = (name) => {
  const v = opt(name, '')
  return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined
}
const result = await runGate({
  root: opt('root', process.cwd()),
  only: list('only'),
  skip: list('skip'),
  timeoutMs: Number(opt('timeout-ms', 180000)),
})
if (flag('json')) console.log(JSON.stringify(result, null, 2))
else console.log(formatGate(result))
process.exit(result.ok ? 0 : 1)
