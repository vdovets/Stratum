import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAPS, syncMaps } from './maps-sync.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/maps-sync.mjs')
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('maps-sync: все карты актуальны', () => {
  const r = run(['--check'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /maps-sync: 4\/4 ok/)
  assert.match(r.stdout, /tools-map/)
  assert.match(r.stdout, /admin-scripts-catalog/)
  assert.match(r.stdout, /rules-map/)
  assert.match(r.stdout, /scripts-catalog/)
})

test('maps-sync: проходит все карты и сообщает об ошибке', () => {
  const calls = []
  const result = syncMaps('--check', {
    run: (command, args) => {
      calls.push(args)
      const fail = args[0].endsWith('rules-map.mjs')
      return { status: fail ? 1 : 0, stdout: fail ? '' : 'ok', stderr: fail ? 'устарела' : '' }
    },
  })
  assert.equal(result.ok, false)
  assert.equal(calls.length, MAPS.length)
  assert.ok(result.results.some((r) => !r.ok && /устарела/.test(r.output)))
})

test('maps-sync: --write передаёт --write всем генераторам', () => {
  const modes = []
  const result = syncMaps('--write', {
    run: (command, args) => {
      modes.push(args[1])
      return { status: 0, stdout: 'ok', stderr: '' }
    },
  })
  assert.equal(result.ok, true)
  assert.deepEqual(modes, ['--write', '--write', '--write', '--write'])
})
