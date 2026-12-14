import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const bundleDir = path.join(here, '..', '..', 'dsh-laptop-mcp')

test('bundle manifest points at its patch', async () => {
  const manifest = JSON.parse(await readFile(path.join(bundleDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, '@stratum/dsh-laptop-mcp')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
})

// Два законных адреса сенсора: прямой туннель хост-IP и прокси в сети стека.
// Раньше здесь был один адрес, и смена на прокси ломала страж — теперь оба
// проверяются на свою пару хост-порт, и опечатка в любом из них видна сразу.
const ENDPOINTS = [
  { host: '172.20.0.1', port: 8410 }, // прямой обратный туннель
  { host: 'laptop-proxy', port: 8412 }, // прокси с четырьмя инструментами
]

test('bundle endpoint is one of the two known sensor addresses', async () => {
  const patch = await readFile(path.join(bundleDir, 'cordis.patch.yml'), 'utf8')
  const url = patch.match(/url:\s*(\S+)/)?.[1]
  assert.ok(url, 'patch has no url')
  const parsed = new URL(url)
  const known = ENDPOINTS.some(
    (e) => e.host === parsed.hostname && e.port === Number(parsed.port),
  )
  assert.ok(known, `неизвестный адрес сенсора: ${parsed.hostname}:${parsed.port}`)
})

test('bundle does not block profile startup when the sensor is off', async () => {
  const patch = await readFile(path.join(bundleDir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /failOnStartupError:\s*false/)
  assert.match(patch, /transport:\s*streamable-http/)
})
