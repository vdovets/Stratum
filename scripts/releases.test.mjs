/**
 * @file scripts/releases.test.mjs
 * @role Релизы: теги → строки страницы, состав из CHANGELOG, снимок и его сверка.
 * @uses scripts/releases.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { buildReleases, projectDirs, summaryOf, tagEntries } from './releases.mjs'

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

/** Временный репозиторий с проектом, CHANGELOG и двумя тегами. */
function repoWithReleases() {
  const dir = mkdtempSync(join(tmpdir(), 'releases-'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'test')
  mkdirSync(join(dir, 'projects', 'demo'), { recursive: true })
  writeFileSync(join(dir, 'projects', 'demo', 'package.json'), JSON.stringify({ name: 'demo', version: '1.2.0' }))
  const changelog = [
    '# Changelog', '',
    '## [1.2.0] — 2026-12-02', '',
    '### Added', '',
    '- **Второй релиз.** Появилась страница релизов.', '',
    '## [1.1.0] — 2026-12-01', '',
    '- **Первый релиз.** Начало.', '',
  ].join('\n')
  writeFileSync(join(dir, 'projects', 'demo', 'CHANGELOG.md'), changelog)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'init')
  git(dir, 'tag', 'demo-v1.1.0')
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'second')
  git(dir, 'tag', 'demo-v1.2.0')
  return dir
}

test('состав релиза: первый пункт секции CHANGELOG, без разметки', () => {
  const changelog = '## [1.2.0] — 2026-12-02\n\n### Added\n\n- **Второй релиз.** Текст.\n\n## [1.1.0]\n\n- Старое\n'
  assert.equal(summaryOf(changelog, '1.2.0'), 'Второй релиз. Текст.')
  assert.equal(summaryOf(changelog, '1.0.0'), '')
})

test('теги проекта и строки релизов: версия, дата, коммит, состав', () => {
  const dir = repoWithReleases()
  assert.deepEqual(projectDirs(dir), ['demo'])
  const run = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  assert.deepEqual(tagEntries(run, 'demo').map((t) => t.version).sort(), ['1.1.0', '1.2.0'])

  const snapshot = buildReleases({ repo: dir })
  assert.equal(snapshot.releases.length, 2)
  const [first] = snapshot.releases
  assert.equal(first.version, '1.2.0', 'сверху новый релиз')
  assert.equal(first.tag, 'demo-v1.2.0')
  assert.match(first.commit, /^[0-9a-f]{7,}$/)
  assert.match(first.date, /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(first.summary, 'Второй релиз. Появилась страница релизов.')
  assert.equal(snapshot.releases[1].summary, 'Первый релиз. Начало.')
})

test('сайт без package.json: версия из build.py, состав — заголовок коммита тега', () => {
  const dir = mkdtempSync(join(tmpdir(), 'releases-site-'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'test')
  mkdirSync(join(dir, 'docs', 'portal'), { recursive: true })
  writeFileSync(join(dir, 'docs', 'portal', 'build.py'), "VERSION = '1.24.0'\n")
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'feat(portal): ship the releases page')
  git(dir, 'tag', 'portal-v1.24.0')

  git(dir, 'commit', '-q', '--allow-empty', '-m', 'second portal release')
  git(dir, 'tag', 'portal-v1.25.0')
  const snapshot = buildReleases({ repo: dir })
  assert.equal(snapshot.releases.length, 2, 'каждый тег — своя строка, версия из тега')
  const versions = snapshot.releases.map((r) => r.version).sort()
  assert.deepEqual(versions, ['1.24.0', '1.25.0'])
  assert.equal(snapshot.releases[0].project, 'portal')
  assert.match(snapshot.releases.map((r) => r.summary).join(' '), /releases page|second portal release/)
})

test('репозиторий без тегов — пустой список, а не ошибка', () => {
  const dir = mkdtempSync(join(tmpdir(), 'releases-empty-'))
  git(dir, 'init', '-q', '-b', 'main')
  assert.deepEqual(buildReleases({ repo: dir }), { source: 'git tags + projects/*/CHANGELOG.md', releases: [] })
})
