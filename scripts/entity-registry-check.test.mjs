import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkEntities, normalizeName, parsePlugins } from './entity-registry-check.mjs'

function fixture({ registry, matrix = '| PL-22 `@stratum/demo` | 0.1.0 | ✅ |\n', pkg = { name: '@stratum/demo', version: '0.1.0' } } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'entity-registry-'))
  mkdirSync(join(root, 'docs', 'recon'), { recursive: true })
  mkdirSync(join(root, 'infra', 'demo'), { recursive: true })
  writeFileSync(join(root, 'docs', 'recon', 'registry.md'), registry ?? '| PL-22 | `@stratum/demo` | 0.1.0 | что | ✅ |\n')
  writeFileSync(join(root, 'docs', 'recon', 'matrix.md'), matrix)
  writeFileSync(join(root, 'infra', 'demo', 'package.json'), JSON.stringify(pkg))
  return root
}

test('parsePlugins and normalizeName read PL rows', () => {
  assert.deepEqual(parsePlugins('| PL-01 | `@stratum/a` | 0.1.0 | x | ✅ |\n| PL-02 | b | 0.2.0 | y | ✅ |\n'), [
    { id: 'PL-01', name: '@stratum/a' },
    { id: 'PL-02', name: 'b' },
  ])
  assert.equal(normalizeName('`@stratum/demo`'), 'demo')
  assert.equal(normalizeName('dsh-laptop-mcp'), 'dsh-laptop-mcp')
})

test('checkEntities: package with PL row in registry and matrix is clean', () => {
  const root = fixture()
  try {
    const result = checkEntities(root)
    assert.equal(result.modules, 1)
    assert.deepEqual(result.errors, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkEntities: package without PL row is a gap, not silent green', () => {
  const root = fixture({ registry: '| PL-01 | `@stratum/other` | 0.1.0 | x | ✅ |\n' })
  try {
    const result = checkEntities(root)
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /infra\/demo.*нет PL-строки/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkEntities: registry row without matrix row is a gap', () => {
  const root = fixture({ matrix: '' })
  try {
    const result = checkEntities(root)
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /PL-22: нет строки/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
