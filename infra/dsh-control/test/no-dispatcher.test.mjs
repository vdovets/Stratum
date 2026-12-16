import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const client = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'client.js'), 'utf8')
test('dispatcher panel is removed from the client', () => {
  assert.equal(client.includes('control-dispatcher'), false)
  assert.equal(client.includes('DISPATCH_SLOT'), false)
  assert.equal(client.includes('DispatcherPanel'), false)
})
test('approval explainer and full-access banner remain registered', () => {
  assert.ok(client.includes('control-explain'))
  assert.ok(client.includes('control-full-access'))
})
