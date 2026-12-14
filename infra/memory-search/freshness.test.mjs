/**
 * @file infra/memory-search/freshness.test.mjs
 * @role Тест «Свежести памяти»: возраст builtAt, порог 36 ч и push в Kuma.
 *       Сеть не нужна: curl подменяется фальшивым скриптом, пишущим аргументы.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, 'memory-freshness.sh')

function iso(hoursAgo) {
  return new Date(Date.now() - hoursAgo * 3600 * 1000).toISOString()
}

function runCase({ hoursAgo = 2, index = null, withUrl = true, limit = 36, broken = null } = {}) {
  const work = mkdtempSync(join(tmpdir(), 'memory-fresh-'))
  const indexFile = join(work, 'memory-index.json')
  if (broken === 'json') writeFileSync(indexFile, '{ broken')
  else if (broken === 'no-built') writeFileSync(indexFile, JSON.stringify({ files: {} }))
  else if (hoursAgo === 'missing') { /* файла нет */ }
  else if (index !== null) writeFileSync(indexFile, JSON.stringify(index))
  else writeFileSync(indexFile, JSON.stringify({ version: 3, builtAt: iso(hoursAgo), files: {} }))
  const urlFile = join(work, 'push-url')
  if (withUrl) writeFileSync(urlFile, 'https://kuma.example/api/push/token\n')
  const curlLog = join(work, 'curl.log')
  const curlBin = join(work, 'curl')
  writeFileSync(curlBin, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CURL_LOG"\nexit 0\n')
  chmodSync(curlBin, 0o755)
  const result = spawnSync('sh', [SCRIPT], {
    encoding: 'utf8',
    timeout: 30000,
    env: {
      ...process.env,
      MEMORY_INDEX_FILE: indexFile,
      KUMA_MEMORY_FRESH_FILE: urlFile,
      CURL_BIN: curlBin,
      CURL_LOG: curlLog,
      FRESH_LIMIT_HOURS: String(limit),
    },
  })
  const log = existsSync(curlLog) ? readFileSync(curlLog, 'utf8') : ''
  rmSync(work, { recursive: true, force: true })
  return { code: result.status, out: (result.stdout + result.stderr).trim(), log }
}

test('свежий индекс → up и age', () => {
  const r = runCase({ hoursAgo: 2 })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^up: индекс собран 2 ч назад/)
  assert.match(r.log, /status=up/)
  assert.match(r.log, /msg=age-2h/)
})

test('старый индекс → down', () => {
  const r = runCase({ hoursAgo: 37 })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^down:/)
  assert.match(r.log, /status=down/)
  assert.match(r.log, /msg=age-37h/)
})

test('граница 36 ч: 35 — up, 37 — down', () => {
  assert.match(runCase({ hoursAgo: 35 }).out, /^up:/)
  assert.match(runCase({ hoursAgo: 37 }).out, /^down:/)
  assert.match(runCase({ hoursAgo: 40, limit: 39 }).out, /^down:/)
})

test('индекса нет → down no-index', () => {
  const r = runCase({ hoursAgo: 'missing' })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /^down: индекса нет/)
  assert.match(r.log, /status=down/)
  assert.match(r.log, /msg=no-index/)
})

test('битый JSON → down parse-error', () => {
  const r = runCase({ broken: 'json' })
  assert.match(r.out, /^down: индекс не читается/)
  assert.match(r.log, /msg=parse-error/)
})

test('нет builtAt → down parse-error', () => {
  const r = runCase({ broken: 'no-built' })
  assert.match(r.log, /msg=parse-error/)
})

test('нет push-URL → код 1 и понятное сообщение, без curl', () => {
  const r = runCase({ hoursAgo: 2, withUrl: false })
  assert.equal(r.code, 1)
  assert.match(r.out, /нечего пушить/)
  assert.equal(r.log, '')
})

test('будущий builtAt не даёт отрицательный возраст', () => {
  const r = runCase({ hoursAgo: -5 })
  assert.match(r.out, /^up: индекс собран 0 ч назад/)
})
