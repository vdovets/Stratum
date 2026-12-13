#!/usr/bin/env node
/**
 * @file scripts/releases.mjs
 * @role Релизы проекта для страницы «Релизы»: тег, версия, дата, коммит, что в релизе.
 * @exports projectDirs, SITES, tagEntries, summaryOf, buildReleases, main
 *
 * Зачем: тег релиза обязателен (AGENTS.md §«Теги релизов»), но человеку нужен
 * список: что вышло, когда и из какого коммита. Источник правды — git-теги и
 * CHANGELOG.md; руками список не пишется. Сборка портала на хосте не видит .git
 * (дерево едет архивом), поэтому снимок лежит в `docs/portal/releases.json`,
 * а CI сверяет его с тегами и падает при расхождении.
 *
 * Использование:
 *   node scripts/releases.mjs            # JSON в stdout
 *   node scripts/releases.mjs --write    # записать docs/portal/releases.json
 *   node scripts/releases.mjs --check    # код 1, если снимок расходится с тегами
 *
 * Коды: 0 — ок; 1 — расхождение (--check); 2 — ошибка.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SNAPSHOT = join(ROOT, 'docs', 'portal', 'releases.json')

/**
 * Сайты без package.json: версия живёт в исходнике сборки, теги — `<проект>-v*`.
 * Без них страница «Релизы» отвечала бы только «что вышло у моста», а вопрос
 * владельца — «что выложено вообще» (находка стража Навигатор 13.12).
 */
export const SITES = [
  { project: 'portal', tagPrefix: 'portal-v' },
]

/** Проекты с версией в package.json: имя папки = префикс тега. */
export function projectDirs(repo) {
  const dir = join(repo, 'projects')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'package.json')))
    .map((entry) => entry.name)
}

/** Теги проекта в формате `<project>-v<version>`. */
export function tagEntries(git, project) {
  return git(['tag', '-l', `${project}-v*`])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((tag) => ({ tag, version: tag.slice(`${project}-v`.length) }))
}

/** Что в релизе: первый пункт секции CHANGELOG.md, обычным текстом. */
export function summaryOf(changelog, version) {
  const lines = String(changelog || '').split(/\r?\n/)
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`))
  if (start < 0) return ''
  const body = []
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i])) break
    body.push(lines[i])
  }
  const bullet = body.find((line) => line.trim().startsWith('- '))
  const text = (bullet || body.find((line) => line.trim()) || '')
    .replace(/^\s*-\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 180 ? text.slice(0, 179) + '…' : text
}

/**
 * Снимок релизов всех проектов.
 * @param {{repo?:string, git?:Function}} [options]
 * @returns {{source:string, releases:Array<{project:string, version:string, tag:string, date:string, commit:string, summary:string}>}}
 */
export function siteVersion(repo, site) {
  try {
    const text = readFileSync(join(repo, site.versionFile), 'utf8')
    const found = site.versionPattern.exec(text)
    return found ? found[1] : null
  } catch {
    return null
  }
}

export function buildReleases({ repo = ROOT, git = null } = {}) {
  const run = git || ((args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }))
  const releases = []
  for (const project of projectDirs(repo)) {
    let changelog = ''
    const path = join(repo, 'projects', project, 'CHANGELOG.md')
    if (existsSync(path)) changelog = readFileSync(path, 'utf8')
    for (const { tag, version } of tagEntries(run, project)) {
      const date = run(['log', '-1', '--format=%cI', tag]).trim().slice(0, 10)
      // Фиксированная длина: `--short` без числа зависит от размера репозитория
      // (локально 7, в CI 8) и делал снимок недетерминированным.
      const commit = run(['rev-parse', '--short=7', tag]).trim()
      releases.push({ project, version, tag, date, commit, summary: summaryOf(changelog, version) })
    }
  }
  for (const site of SITES) {
    // Версия сайта — в самом теге (`portal-v1.25.0`), а не в файле сборки: файл
    // описывает «сейчас», а история должна показать каждый выложенный тег. Ошибка
    // 13.12: все теги портала получали текущую версию и выглядели дублями.
    for (const tag of run(['tag', '-l', `${site.tagPrefix}*`]).split('\n').map((t) => t.trim()).filter(Boolean)) {
      const version = tag.slice(site.tagPrefix.length)
      const date = run(['log', '-1', '--format=%cI', tag]).trim().slice(0, 10)
      const commit = run(['rev-parse', '--short=7', tag]).trim()
      // У сайтов нет CHANGELOG: составом служит заголовок коммита, на который лёг тег.
      const subject = run(['log', '-1', '--format=%s', tag]).trim()
      const summary = subject.length > 180 ? subject.slice(0, 179) + '…' : subject
      releases.push({ project: site.project, version, tag, date, commit, summary })
    }
  }
  // Новые сверху: по дате коммита, при равенстве — по версии.
  releases.sort((a, b) => (a.date === b.date ? (a.version < b.version ? 1 : -1) : (a.date < b.date ? 1 : -1)))
  return { source: 'git tags + projects/*/CHANGELOG.md', releases }
}

export function main(argv = process.argv.slice(2)) {
  const repoIndex = argv.indexOf('--repo')
  const repo = repoIndex >= 0 && argv[repoIndex + 1] ? argv[repoIndex + 1] : ROOT
  const snapshot = buildReleases({ repo })
  if (argv.includes('--write')) {
    writeFileSync(SNAPSHOT, JSON.stringify(snapshot, null, 2) + '\n')
    console.log(`releases: ${snapshot.releases.length} записей → docs/portal/releases.json`)
    return 0
  }
  if (argv.includes('--check')) {
    const current = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, 'utf8')) : null
    const same = current && JSON.stringify(current) === JSON.stringify(snapshot)
    if (!same) {
      console.error('releases: снимок разошёлся с тегами и CHANGELOG — пересоберите: node scripts/releases.mjs --write')
      return 1
    }
    console.log(`releases: ${snapshot.releases.length} записей, снимок сходится`)
    return 0
  }
  console.log(JSON.stringify(snapshot, null, 2))
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('releases.mjs')) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`releases: ${error.message}`)
    process.exit(2)
  }
}
