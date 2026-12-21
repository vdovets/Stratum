#!/usr/bin/env node
/**
 * @file scripts/session-watchdog.mjs
 * @role Страж брошенных сессий DSH: находит сессии, которые числятся «с ходом»
 *       (running) дольше порога — типичный симптом зависшей или брошенной сессии
 *       (пример 21.12: сессия ждала ответа владельца и блокировала рестарт).
 *       Факты — в var/session-watchdog.json; отмена сессии — только вручную
 *       (scripts/session-cancel-one.mjs), страж ничего не отменяет.
 * @usage node scripts/session-watchdog.mjs [--threshold 30] [--out var/session-watchdog.json]
 * @usage node scripts/session-watchdog.mjs --test-fixture  # детектор без сети
 * @exit 0 — чисто; 1 — есть подозрительные сессии (для таймера/алерта)
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createDshApi, authenticate } = require('../projects/tgbridge/src/dsh/api.js')
const { defaultDshBase } = await import('./lib/dsh-api.mjs')

/** Чистая функция: какие сессии подозрительны. Сессии — {sessionId, running, updatedAt(ms)}. */
export function detectStuck(sessions, now, thresholdMin, selfId = '') {
  const thresholdMs = thresholdMin * 60 * 1000
  const alerts = []
  for (const s of sessions || []) {
    if (s.sessionId === selfId) continue
    if (!s.running) continue
    const age = now - Number(s.updatedAt || 0)
    if (age > thresholdMs) {
      alerts.push({ id: s.sessionId, title: s.title || '', ageMin: Math.round(age / 60000) })
    }
  }
  return alerts
}

async function resolveToken() {
  let token = process.env.DSH_WEB_TOKEN || ''
  const file = process.env.DSH_WEB_TOKEN_FILE
  if (!token && file && fs.existsSync(file)) token = fs.readFileSync(file, 'utf8').trim()
  if (token) return token
  const ptFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  if (fs.existsSync(ptFile)) {
    const pt = fs.readFileSync(ptFile, 'utf8').trim()
    const url = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=2000'
    const res = await fetch(url, { headers: { 'X-API-Key': pt } })
    const text = (await res.text()).replace(/\u0000/g, '')
    const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)]
    if (matches.length) token = matches[matches.length - 1][1]
  }
  return token
}

async function main(argv) {
  const argOf = (name, def) => {
    const i = argv.indexOf(`--${name}`)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : def
  }
  const threshold = Number(argOf('threshold', '30'))
  const out = argOf('out', 'var/session-watchdog.json')
  const now = Date.now()
  const selfId = process.env.DSH_SESSION_ID || ''

  if (argv.includes('--test-fixture')) {
    const fixtures = [
      { sessionId: 'a-old', running: true, updatedAt: now - 61 * 60000, title: 'завис 61 мин' },
      { sessionId: 'b-fresh', running: true, updatedAt: now - 5 * 60000, title: 'работает' },
      { sessionId: 'c-idle', running: false, updatedAt: now - 120 * 60000, title: 'стоит' },
    ]
    const alerts = detectStuck(fixtures, now, threshold, selfId)
    console.log(JSON.stringify({ checkedAt: new Date(now).toISOString(), thresholdMin: threshold, alerts }))
    process.exit(alerts.length ? 1 : 0)
  }

  const token = await resolveToken()
  if (!token) {
    console.error('токен DSH не найден (DSH_WEB_TOKEN, файл или логи контейнера)')
    process.exit(2)
  }
  const BASE = process.env.DSH_WEB_URL || defaultDshBase()
  const cookie = await authenticate({ baseUrl: BASE, token })
  const api = createDshApi({ baseUrl: BASE, cookie })
  const list = await api.listSessions()
  const items = (list.items || []).map((s) => ({
    sessionId: s.sessionId,
    running: !!s.running,
    updatedAt: Number(s.updatedAt || s.updated || 0),
    title: (s.projections?.values?.title || '').slice(0, 60),
  }))
  const alerts = detectStuck(items, now, threshold, selfId)
  const report = { checkedAt: new Date(now).toISOString(), thresholdMin: threshold, total: items.length, alerts }
  const outUrl = new URL(`../${out}`, import.meta.url)
  fs.mkdirSync(new URL('.', outUrl).pathname, { recursive: true })
  fs.writeFileSync(outUrl.pathname, JSON.stringify(report, null, 2) + '\n')
  console.log(`сессий: ${items.length}, подозрительных (running > ${threshold} мин): ${alerts.length}`)
  for (const a of alerts) console.log(` - ${a.id} «${a.title}» ${a.ageMin} мин`)
  process.exit(alerts.length ? 1 : 0)
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
