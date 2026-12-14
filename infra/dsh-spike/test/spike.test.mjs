import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => readFileSync(join(ROOT, name), 'utf8')

test('probe is a host-only bundle with the expected row id', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@stratum/dsh-spike')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client, undefined)
  assert.match(read('cordis.patch.yml'), /id: stratum-dsh-spike/)
})

test('apply only registers a disposable lifecycle effect', async () => {
  const { apply, name } = await import('../index.js')
  assert.equal(name, 'stratum-dsh-spike')
  const cleanups = []
  const ctx = {
    logger: { info() {} },
    effect: (callback, label) => {
      assert.match(label, /lifecycle/)
      const cleanup = callback()
      assert.equal(globalThis.__stratumDshSpike.loaded, true)
      cleanups.push(cleanup)
    },
  }
  apply(ctx)
  for (const cleanup of cleanups) cleanup()
  assert.equal(globalThis.__stratumDshSpike, undefined)
})
