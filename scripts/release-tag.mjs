#!/usr/bin/env node
/**
 * @file scripts/release-tag.mjs
 * @role Тег релиза по версии проекта: показать расхождение, поставить тег, отправить его.
 * @exports projectVersion, tagName, listTags, latestVersion, releaseStatus, main
 *
 * Зачем: версия в `package.json` поднимается, деплой проходит, а тег ставится
 * «если вспомнили». После v1.16.1 (08.12) вышли 1.17…1.23.4 без тегов — и по тегу
 * нельзя ответить «что и когда выложено», а откат держится на бэкапе каталога.
 * Правило владельца 13.12: релиз без тега `<проект>-v<версия>` на squash-коммите
 * не считается выложенным. Этот скрипт — его исполнитель: деплой зовёт `--apply
 * --push` после зелёного `/health`, preflight зовёт `--check` и показывает разрыв.
 *
 * Тег лёгкий (как 19 предыдущих `tgbridge-v*`) и ставится на коммит, с которого
 * собран релиз, а не на «сегодняшний HEAD»: деплой передаёт `--commit`.
 *
 * Использование:
 *   node scripts/release-tag.mjs --project tgbridge             # отчёт
 *   node scripts/release-tag.mjs --project tgbridge --check     # код 1, если тега нет
 *   node scripts/release-tag.mjs --project tgbridge --apply --push
 *   node scripts/release-tag.mjs --project tgbridge --json      # для машин
 *
 * Коды: 0 — тег на месте или поставлен; 1 — тега нет (режим --check); 2 — ошибка.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Версия проекта. Два источника: `package.json` у сервиса и `VERSION` в
 * `docs/portal/build.py` у самого портала — страницы уезжают в прод без пакета,
 * но выложенная версия у них есть, и тег `portal-v*` должен её повторять.
 */
export function projectVersion(repo, project) {
  if (project === 'portal') {
    const path = join(repo, 'docs', 'portal', 'build.py')
    const text = readFileSync(path, 'utf8')
    const match = text.match(/^VERSION = '([^']+)'/m)
    if (!match) throw new Error(`${path}: нет строки VERSION`)
    return match[1]
  }
  const path = join(repo, 'projects', project, 'package.json')
  const pkg = JSON.parse(readFileSync(path, 'utf8'))
  if (!pkg.version) throw new Error(`${path}: нет поля version`)
  return pkg.version
}

/** Имя тега релиза: `<проект>-v<версия>`. */
export function tagName(project, version) {
  return `${project}-v${version}`
}

/** Сравнение semver без зависимостей: 1.10.0 > 1.9.9, пре-релиз меньше релиза. */
export function compareVersions(a, b) {
  const split = (v) => {
    const [core, pre] = String(v).replace(/^v/, '').split('-')
    return { core: core.split('.').map((n) => Number(n) || 0), pre: pre || '' }
  }
  const A = split(a)
  const B = split(b)
  for (let i = 0; i < 3; i += 1) {
    const d = (A.core[i] || 0) - (B.core[i] || 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  if (A.pre === B.pre) return 0
  if (!A.pre) return 1
  if (!B.pre) return -1
  return A.pre > B.pre ? 1 : -1
}

/** Все теги проекта, по убыванию версии. */
export function listTags(git, project) {
  const out = git(['tag', '-l', `${project}-v*`])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((tag) => ({ tag, version: tag.slice(`${project}-v`.length) }))
  return out.sort((a, b) => compareVersions(b.version, a.version))
}

/**
 * Состояние тега для версии из package.json.
 * @returns {{project:string, version:string, tag:string, exists:boolean, latest:string|null, behind:boolean}}
 */
export function releaseStatus(git, repo, project, commit = 'HEAD', versionOverride = '') {
  const version = versionOverride || projectVersion(repo, project)
  const tag = tagName(project, version)
  const tags = listTags(git, project)
  const exists = tags.some((item) => item.tag === tag)
  const latest = tags.length ? tags[0].version : null
  // Один номер — один тег: если он уже стоит на ДРУГОМ коммите, версию надо поднять,
  // иначе непонятно, что именно выложено (случай portal-v1.25.0 на 048ca6f и 9d7055c).
  let elsewhere = false
  let tagCommit = null
  if (exists) {
    try {
      tagCommit = git(['rev-list', '-n', '1', tag])
      const wantCommit = git(['rev-parse', commit])
      elsewhere = tagCommit !== wantCommit
    } catch { elsewhere = false }
  }
  return { project, version, tag, exists, latest, elsewhere, tagCommit, behind: !exists }
}

/** Git в каталоге репозитория; ошибка git — исключение, а не «чисто». */
export function makeGit(repo) {
  return (args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
}

function opt(argv, name, def) {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}

export function main(argv = process.argv.slice(2)) {
  const project = opt(argv, '--project', '')
  if (!project) {
    console.error('использование: node scripts/release-tag.mjs --project <имя> [--check] [--apply] [--push]')
    return 2
  }
  const repo = resolve(opt(argv, '--repo', process.cwd()))
  const json = argv.includes('--json')
  const git = makeGit(repo)
  const commit = opt(argv, '--commit', 'HEAD')
  const versionOverride = opt(argv, '--version', '')
  const status = releaseStatus(git, repo, project, commit, versionOverride)

  if (argv.includes('--apply') && !status.exists) {
    git(['tag', status.tag, commit])
    status.created = true
    if (argv.includes('--push')) {
      git(['push', 'origin', status.tag])
      status.pushed = true
    }
  }

  if (json) {
    console.log(JSON.stringify(status))
  } else if (status.exists) {
    console.log(`${project} ${status.version}: тег ${status.tag} на месте`)
  } else if (status.created) {
    console.log(`${project} ${status.version}: тег ${status.tag} поставлен${status.pushed ? ' и отправлен' : ''}`)
  } else {
    console.log(`${project} ${status.version}: тега ${status.tag} нет` +
      (status.latest ? ` (последний — ${project}-v${status.latest})` : ' (тегов проекта нет)'))
  }

  if (status.exists && status.elsewhere) {
    // Не ошибка: после выкладки main уходит вперёд, и тег законно стоит на
    // собранном коммите. Это предупреждение для человека, а не отказ --check:
    // иначе preflight сообщал бы «тега нет» при живом теге.
    console.log(`${project}: тег ${status.tag} стоит на ${status.tagCommit?.slice(0, 7) || 'другом коммите'} (не на HEAD) — это нормально после выкладки`)
  }
  if (argv.includes('--check') && !status.exists) return 1
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('release-tag.mjs')) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`release-tag: ${error.message}`)
    process.exit(2)
  }
}
