#!/usr/bin/env node
/**
 * @file scripts/session-cancel-one.mjs
 * @role Отменить одну застрявшую сессию DSH по id (сессии зависли — владелец
 *       попросил расчистить, чтобы страж пропустил рестарт). Не печатает токен.
 * @usage node scripts/session-cancel-one.mjs <session-id> [--base URL]
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import { defaultDshBase } from './lib/dsh-api.mjs'

const require = createRequire(import.meta.url)
const { createDshApi, authenticate } = require('../projects/tgbridge/src/dsh/api.js')

const sessionId = process.argv[2] || ''
if (!sessionId) {
  console.error('использование: node scripts/session-cancel-one.mjs <session-id> [--base URL]')
  process.exit(2)
}
const i = process.argv.indexOf('--base')
const BASE = i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : (process.env.DSH_WEB_URL || defaultDshBase())

const tokenFile = process.env.DSH_WEB_TOKEN_FILE || ''
let token = process.env.DSH_WEB_TOKEN || ''
if (!token && tokenFile && fs.existsSync(tokenFile)) token = fs.readFileSync(tokenFile, 'utf8').trim()
if (!token) {
  const ptFile = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token'
  if (fs.existsSync(ptFile)) {
    const pt = fs.readFileSync(ptFile, 'utf8').trim()
    const url = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=2000'
    const res = await fetch(url, { headers: { 'X-API-Key': pt } })
    const text = (await res.text()).replace(/\u0000/g, '')
    const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)]
    if (matches.length) token = matches[matches.length - 1][1]
  }
}
if (!token) {
  console.error('токен не найден')
  process.exit(2)
}

const cookie = await authenticate({ baseUrl: BASE, token })
const api = createDshApi({ baseUrl: BASE, cookie })
const state = await api.state(sessionId).catch((e) => ({ error: e.message }))
console.log('состояние:', JSON.stringify(state).slice(0, 300))
const result = await api.cancel(sessionId).catch((e) => ({ error: e.message }))
console.log('отмена:', JSON.stringify(result).slice(0, 300))
process.exit(result && result.error ? 1 : 0)
