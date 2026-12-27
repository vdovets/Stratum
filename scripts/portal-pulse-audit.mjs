#!/usr/bin/env node
// portal-pulse-audit — одна команда существующего регламента portal-pulse:
// сначала обновляет снимок «Аудит» (context-audit), затем независимо запускает
// пульс портала. Ошибка аудита не отменяет пульс; итоговый код — ненулевой,
// если упал хотя бы один шаг (run.sh заведёт долг и запишет лог).
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const steps = ['context-audit.mjs', 'portal-pulse.mjs']
let failed = false

for (const name of steps) {
  const script = join(root, 'scripts', name)
  const result = spawnSync(process.execPath, [script], { cwd: root, stdio: 'inherit', env: process.env })
  if (result.error) console.error(`${name}: ${result.error.message}`)
  const code = typeof result.status === 'number' ? result.status : 1
  if (code !== 0) failed = true
}

process.exit(failed ? 1 : 0)
