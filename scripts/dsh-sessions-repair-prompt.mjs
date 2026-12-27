#!/usr/bin/env node
/**
 * @file scripts/dsh-sessions-repair-prompt.mjs
 * @role После ремонта и рестарта DSH дослать в текущую сессию промт «прочитай handoff и
 *       заверши», когда API DSH поднимется (уважает autoContinue через prompt-session).
 *       Запускается из entrypoint-хука; при успехе удаляет конфиг-файл.
 */
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const cfgFile = process.argv[2] || '/workspace/var/sessions-repair-prompt.json'
const log = '/workspace/var/sessions-repair-prompt.log'
const MAX_TRIES = 90
const DELAY_MS = 5000

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  for (let i = 1; i <= MAX_TRIES; i += 1) {
    if (!existsSync(cfgFile)) { appendFileSync(log, `${new Date().toISOString()} config gone — stop\n`); return }
    let cfg
    try { cfg = JSON.parse(readFileSync(cfgFile, 'utf8')) } catch { await sleep(DELAY_MS); continue }
    if (!cfg.sessionId || !cfg.text) { appendFileSync(log, `${new Date().toISOString()} bad config — stop\n`); return }
    const r = spawnSync(process.execPath, ['/workspace/scripts/prompt-session.mjs', cfg.sessionId, cfg.text], { encoding: 'utf8', timeout: 90000 })
    appendFileSync(log, `${new Date().toISOString()} try ${i}: status=${r.status} ${(r.stdout || '').trim()} ${(r.stderr || '').trim()}\n`)
    if (r.status === 0) { rmSync(cfgFile, { force: true }); return }
    await sleep(DELAY_MS)
  }
}

main().catch((e) => { try { appendFileSync(log, `${new Date().toISOString()} error ${e && e.message}\n`) } catch {} })
