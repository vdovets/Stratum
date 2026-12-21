import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkPluginVersions, checkLiveDrift, CRITICAL } from './plugin-versions.mjs'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')

function fixture(version, { index, changelog, critical = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'plugin-versions-'))
  const dir = join(root, 'infra', critical ? CRITICAL[0] : 'dsh-demo')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@stratum/demo', version }))
  if (index !== undefined) writeFileSync(join(dir, 'index.js'), `export const VERSION = '${index}'\n`)
  if (changelog !== undefined) writeFileSync(join(dir, 'CHANGELOG.md'), `# Changelog\n\n## ${changelog} — 2026-12-21\n\n- x\n`)
  return root
}

test('checkPluginVersions: репозиторий консистентен (package.json == VERSION == CHANGELOG)', () => {
  const res = checkPluginVersions(ROOT)
  assert.equal(res.ok, true, res.errors.join('\n'))
  assert.ok(res.plugins.length >= 10)
})

test('checkPluginVersions: ловит расхождение VERSION и CHANGELOG', () => {
  const badIndex = checkPluginVersions(fixture('1.2.3', { index: '1.2.2', changelog: '1.2.3' }))
  assert.equal(badIndex.ok, false)
  assert.match(badIndex.errors.join('\n'), /VERSION в index\.js 1\.2\.2 != package\.json 1\.2\.3/)
  const badCl = checkPluginVersions(fixture('1.2.3', { index: '1.2.3', changelog: '1.2.0' }))
  assert.equal(badCl.ok, false)
  assert.match(badCl.errors.join('\n'), /CHANGELOG\.md 1\.2\.0/)
  const criticalNoMarkers = checkPluginVersions(fixture('1.2.3', { critical: true }))
  assert.equal(criticalNoMarkers.ok, false)
  assert.match(criticalNoMarkers.errors.join('\n'), /критичный плагин без VERSION/)
})

test('checkLiveDrift: ловит отставание live-копии от infra', () => {
  const root = fixture('1.2.3', { index: '1.2.3', changelog: '1.2.3' })
  const live = join(root, 'live')
  mkdirSync(join(live, 'dsh-demo'), { recursive: true })
  writeFileSync(join(live, 'dsh-demo', 'package.json'), JSON.stringify({ name: '@stratum/demo', version: '1.2.2' }))
  const res = checkLiveDrift({ root, liveDir: live })
  assert.equal(res.ok, false)
  assert.match(res.drifts.join('\n'), /dsh-demo: live 1\.2\.2 != infra 1\.2\.3/)
})
