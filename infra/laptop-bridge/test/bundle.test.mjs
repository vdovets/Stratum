import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { parseArgs } from '../probe.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const bundleDir = path.join(here, '..', '..', 'dsh-laptop-mcp')

test('bundle manifest points at its patch', async () => {
  const manifest = JSON.parse(await readFile(path.join(bundleDir, 'package.json'), 'utf8'))
  assert.equal(manifest.name, '@stratum/dsh-laptop-mcp')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
})

test('bundle endpoint matches the probe default port', async () => {
  const patch = await readFile(path.join(bundleDir, 'cordis.patch.yml'), 'utf8')
  const url = patch.match(/url:\s*(\S+)/)?.[1]
  assert.ok(url, 'patch has no url')
  const parsed = new URL(url)
  assert.equal(Number(parsed.port), parseArgs([]).port, 'bundle url and probe default port drifted apart')
  assert.equal(parsed.hostname, parseArgs([]).host)
})

test('bundle does not block profile startup when the sensor is off', async () => {
  const patch = await readFile(path.join(bundleDir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /failOnStartupError:\s*false/)
  assert.match(patch, /transport:\s*streamable-http/)
})
