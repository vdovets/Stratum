#!/usr/bin/env node
// Досылка промта в сессию DSH после рестарта (0 ИИ): динамический IP контейнера,
// уважает галку autoContinue в var/token-tweaks.json. Секреты не печатаются.
// Запуск внутри контейнера dsh: node scripts/prompt-session.mjs <session-id> "<текст>"
import fs from 'node:fs'
import os from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export function autoContinueEnabled(root = process.env.DSH_WORKSPACE || '/workspace') {
  try {
    const j = JSON.parse(fs.readFileSync(`${root}/var/token-tweaks.json`, 'utf8'))
    return j.autoContinue !== false
  } catch {
    return true
  }
}

export function containerBaseUrl() {
  if (process.env.DSH_BASE_URL) return process.env.DSH_BASE_URL.replace(/\/$/, '')
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:3080`
    }
  }
  throw new Error('no non-internal IPv4 address for DSH base URL')
}

async function main() {
  const sessionId = process.argv[2]
  const text = process.argv[3] || 'Рестарт DSH выполнен. Прочитай /workspace/var/deferred-live.json и продолжи по цели.'
  if (!sessionId) throw new Error('usage: prompt-session.mjs <session-id> [text]')
  if (!autoContinueEnabled()) {
    console.log('prompt-session: autoContinue=false — досылка пропущена')
    return
  }
  const require = createRequire('/workspace/projects/tgbridge/src/dsh/api.js')
  const { createDshApi, authenticate } = require('/workspace/projects/tgbridge/src/dsh/api.js')
  const baseUrl = containerBaseUrl()
  const pt = fs.readFileSync('/run/secrets/portainer-token', 'utf8').trim()
  const res = await fetch('https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh/logs?stdout=1&stderr=1&tail=4000', {
    headers: { 'X-API-Key': pt },
  })
  const raw = (await res.text()).replace(/\u0000/g, '')
  const matches = [...raw.matchAll(/token=([A-Za-z0-9_-]{8,})/g)]
  if (!matches.length) throw new Error('no launch token in dsh logs')
  const cookie = await authenticate({ baseUrl, token: matches[matches.length - 1][1] })
  const api = createDshApi({ baseUrl, cookie })
  await api.prompt({ sessionId, requestId: `resume-${Date.now()}`, text })
  console.log('prompted', sessionId.slice(0, 20))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('prompt-session:', error.message)
    process.exit(1)
  })
}
