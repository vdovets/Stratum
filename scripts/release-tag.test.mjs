/**
 * @file scripts/release-tag.test.mjs
 * @role Тег релиза: сравнение версий, отчёт «тега нет», --check кодом 1, --apply ставит один раз.
 * @uses scripts/release-tag.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { compareVersions, makeGit, releaseStatus, main, tagName } from './release-tag.mjs'

/** Временный git-репозиторий с одним проектом. */
function tempRepo(version = '1.2.3') {
  const dir = mkdtempSync(join(tmpdir(), 'release-tag-'))
  const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  git(['init', '-q'])
  git(['config', 'user.email', 'test@example.com'])
  git(['config', 'user.name', 'test'])
  mkdirSync(join(dir, 'projects', 'demo'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'demo', 'package.json'), JSON.stringify({ name: 'demo', version }))
  git(['add', '-A'])
  git(['commit', '-qm', 'init'])
  return { dir, git }
}

test('сравнение версий: числа, а не строки; пре-релиз меньше релиза', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1)
  assert.equal(compareVersions('2.0.0-rc.1', '2.0.0'), -1)
  assert.equal(compareVersions('v1.2.3', '1.2.3'), 0)
  assert.equal(compareVersions('1.2.3', '1.2.4'), -1)
  assert.equal(tagName('tgbridge', '1.23.4'), 'tgbridge-v1.23.4')
})

test('тега нет: отчёт говорит прямо, --check возвращает 1', () => {
  const { dir } = tempRepo('1.2.3')
  const status = releaseStatus(makeGit(dir), dir, 'demo')
  assert.deepEqual(
    { version: status.version, tag: status.tag, exists: status.exists, latest: status.latest, behind: status.behind },
    { version: '1.2.3', tag: 'demo-v1.2.3', exists: false, latest: null, behind: true },
  )
  assert.equal(main(['--project', 'demo', '--repo', dir, '--check']), 1)
})

test('--apply ставит тег один раз, повторный запуск — no-op', () => {
  const { dir, git } = tempRepo('1.2.3')
  assert.equal(main(['--project', 'demo', '--repo', dir, '--apply']), 0)
  assert.equal(git(['tag', '-l', 'demo-v1.2.3']), 'demo-v1.2.3')
  const again = main(['--project', 'demo', '--repo', dir, '--apply', '--json'])
  assert.equal(again, 0)
  assert.equal(git(['tag', '-l']).split('\n').filter(Boolean).length, 1, 'второй тег не появился')
  assert.equal(main(['--project', 'demo', '--repo', dir, '--check']), 0)
})

test('версия выше последнего тега — это и есть разрыв, который ловим', () => {
  const { dir, git } = tempRepo('1.2.3')
  main(['--project', 'demo', '--repo', dir, '--apply'])
  writeFileSync(join(dir, 'projects', 'demo', 'package.json'), JSON.stringify({ name: 'demo', version: '1.2.4' }))
  git(['add', '-A'])
  git(['commit', '-qm', 'bump'])
  const status = releaseStatus(makeGit(dir), dir, 'demo')
  assert.equal(status.exists, false)
  assert.equal(status.latest, '1.2.3')
  assert.equal(main(['--project', 'demo', '--repo', dir, '--check']), 1)
})

test('без --project — код 2 и подсказка, а не молчание', () => {
  assert.equal(main([]), 2)
})

test('портал берёт версию из build.py, а не из package.json', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const repo = mkdtempSync(join(tmpdir(), 'rel-portal-'))
  mkdirSync(join(repo, 'docs', 'portal'), { recursive: true })
  writeFileSync(join(repo, 'docs', 'portal', 'build.py'), "VERSION = '1.24.0'\n")
  const { projectVersion, tagName } = await import('./release-tag.mjs')
  assert.equal(projectVersion(repo, 'portal'), '1.24.0')
  assert.equal(tagName('portal', '1.24.0'), 'portal-v1.24.0')
})

test('--version переопределяет версию из дерева (portal-only из origin/main)', () => {
  const { dir } = tempRepo('1.2.3')
  const status = releaseStatus(makeGit(dir), dir, 'demo', 'HEAD', '2.0.0')
  assert.equal(status.version, '2.0.0')
  assert.equal(status.tag, 'demo-v2.0.0')
  assert.equal(main(['--project', 'demo', '--repo', dir, '--version', '2.0.0', '--apply', '--json']), 0)
  assert.equal(execFileSync('git', ['tag', '-l', 'demo-v2.0.0'], { cwd: dir, encoding: 'utf8' }).trim(), 'demo-v2.0.0')
})

test('тег на другом коммите — предупреждение и код 1 при --check', () => {
  const { dir, git } = tempRepo('1.2.0')
  git(['tag', 'demo-v1.2.0'])
  git(['commit', '-q', '--allow-empty', '-m', 'другой коммит'])
  const status = releaseStatus(git, dir, 'demo', 'HEAD')
  assert.equal(status.exists, true)
  assert.equal(status.elsewhere, true, 'тег стоит на прошлом коммите, а не на выложенном')
  assert.match(status.tagCommit, /^[0-9a-f]{7,}$/)
  const same = releaseStatus(git, dir, 'demo', 'HEAD~1')
  assert.equal(same.elsewhere, false, 'на коммите, где тег стоит, — не расходятся')
})
