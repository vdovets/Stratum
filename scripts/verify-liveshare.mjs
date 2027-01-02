#!/usr/bin/env node
/**
 * @file scripts/verify-liveshare.mjs
 * @role Проверка живого слоя LiveShare после рестарта DSH (в контейнере):
 *       1) relay отвечает /__liveshare/health; 2) веб DSH ждёт 401; 3) композиция
 *       профиля web содержит строку liveshare-share-host с ownerIdentityProvider=relay.
 * @usage node scripts/verify-liveshare.mjs
 * @invariants 0 ИИ; секреты не читаются и не печатаются; при провале — код 1.
 */
const RELAY = process.env.LIVESHARE_RELAY_HEALTH || 'http://liveshare-relay:8787/__liveshare/health'
const WEB = process.env.DSH_WEB_URL || 'https://agents.offlinenet.io/'
import { execFileSync } from 'node:child_process'

let ok = true
try {
  const r = await fetch(RELAY, { signal: AbortSignal.timeout(5000) })
  const j = await r.json()
  if (!j.ok) throw new Error(`health ok=${j.ok}`)
  console.log(`verify: relay ok v${j.version} protocol ${j.protocolVersion}`)
} catch (e) {
  ok = false
  console.log(`verify: relay FAIL ${e instanceof Error ? e.message : e}`)
}
try {
  const r = await fetch(WEB, { signal: AbortSignal.timeout(8000), redirect: 'manual' })
  if (r.status !== 401) throw new Error(`ожидался 401, получено ${r.status}`)
  console.log('verify: web 401 (DSH жив)')
} catch (e) {
  ok = false
  console.log(`verify: web FAIL ${e instanceof Error ? e.message : e}`)
}
try {
  const out = execFileSync('dsh', ['--profile', 'web', '--dump-config'], { encoding: 'utf8', timeout: 45000, stdio: ['ignore', 'pipe', 'ignore'] })
  const rows = out.split('\n').filter((l) => l.includes('liveshare-share-host')).length
  const provider = out.includes('ownerIdentityProvider: relay')
  if (rows !== 1 || !provider) throw new Error(`строк liveshare-share-host=${rows}, ownerIdentityProvider=relay: ${provider}`)
  console.log('verify: композиция профиля — liveshare-share-host=1, ownerIdentityProvider=relay')
} catch (e) {
  ok = false
  console.log(`verify: композиция FAIL ${e instanceof Error ? e.message : e}`)
}
console.log(ok ? 'verify: OK' : 'verify: FAIL')
process.exit(ok ? 0 : 1)
