#!/usr/bin/env node
// portal-claims — снимок чисел «сессии и претензии» для портала.
//
// Зачем: портал собирается на хосте, где нет node (`scripts/deploy-tgbridge.sh`),
// поэтому build.py не может вызвать claim.mjs. Скрипт считает версии и T-ID тем же
// расчётом (lib/claims.mjs — тот же, что у guard), а страница читает JSON.
// Сессии страница берёт из active.md — они всегда актуальны при сборке.
//
//   node scripts/portal-claims.mjs           # пересобрать docs/portal/claims.json
//   node scripts/portal-claims.mjs --check   # 0 — база совпадает с репозиторием
//
// Снимок обновляется в PR, который поднимает версию проекта: иначе `--check`
// (CI, test_portal.py) падает и напоминает.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  collectClaims, formatRange, makeGit, nextFreeVersion, semverCompare,
} from './lib/claims.mjs'

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Значение флага `--имя` из argv (как в остальных scripts): без него — def. */
function opt(argv, name, def) {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}
const COUNT = 6

function baseRef(git) {
  for (const ref of ['origin/main', 'main']) {
    if (git.try('rev-parse', '--verify', '-q', ref)) return ref
  }
  return 'HEAD'
}

function versionsBlock(claims) {
  const versions = []
  for (const project of Object.keys(claims.projects).sort()) {
    const info = claims.projects[project]
    // База снимка — версия из этого коммита (HEAD), а не из origin/main.
    // После мержа PR она станет версией main; сравнение с базой давало
    // «зелёный PR — красный main» (инцидент 2026-12-09).
    const baseVersion = info.headVersion ?? info.baseVersion
    if (baseVersion === null || baseVersion === undefined) continue
    const near = info.occupied
      .filter((item) => semverCompare(item.version, baseVersion) > 0)
      .sort((a, b) => semverCompare(b.version, a.version))
      .map((item) => ({ version: item.version, owner: item.owner, ref: item.ref }))
    versions.push({
      project,
      base: baseVersion,
      next: nextFreeVersion({
        baseVersion,
        occupied: [info.ownVersion, ...info.occupied.map((item) => item.version)],
      }),
      near,
    })
  }
  return versions
}

function testIdsBlock(claims) {
  const occupied = claims.testIds.occupied.map((item) => item.max)
  const top = Math.max(
    ...[claims.testIds.baseMax, claims.testIds.ownMax, ...occupied]
      .filter((value) => value !== null && value !== undefined),
  )
  const start = Number.isFinite(top) && top >= 0 ? top + 1 : 1
  const near = claims.testIds.occupied
    .filter((item) => claims.testIds.baseMax === null || item.max >= claims.testIds.baseMax)
    .sort((a, b) => b.max - a.max)
    .slice(0, COUNT)
    .map((item) => ({ max: item.max, owner: item.owner, ref: item.ref }))
  return {
    max: Number.isFinite(top) && top >= 0 ? top : null,
    start,
    count: COUNT,
    range: formatRange(start, COUNT),
    near,
  }
}

export async function snapshot(repo = DEFAULT_ROOT) {
  const git = makeGit(repo)
  const base = baseRef(git)
  const branch = git.try('rev-parse', '--abbrev-ref', 'HEAD') || null
  const claims = await collectClaims({ git, repo, base, branch: branch === 'HEAD' ? null : branch })
  return {
    generatedAt: new Date().toISOString(),
    base,
    branch: branch === 'HEAD' ? null : branch,
    versions: versionsBlock(claims),
    testIds: testIdsBlock(claims),
  }
}

function comparable(data) {
  // Сессии на странице берутся из active.md (он всегда актуален при сборке),
  // снимок отвечает только за числа. Сверяем базовые версии: они из репозитория
  // и одинаковы в любом окружении; занятые другими ветки в CI отсутствуют.
  return JSON.stringify((data.versions || []).map((item) => [item.project, item.base]))
}

async function main(argv) {
  const check = argv.includes('--check')
  // --repo: проверить/собрать снимок другого репозитория (тесты, фикстуры).
  const repo = resolve(opt(argv, '--repo', DEFAULT_ROOT))
  const out = join(repo, 'docs', 'portal', 'claims.json')
  const rel = repo === DEFAULT_ROOT ? '.' : repo
  if (check) {
    let current
    try {
      current = JSON.parse(readFileSync(out, 'utf8'))
    } catch {
      console.error(`нет ${rel}/docs/portal/claims.json — соберите: node scripts/portal-claims.mjs`)
      return 1
    }
    const fresh = await snapshot(repo)
    if (comparable(current) !== comparable(fresh)) {
      console.error(`docs/portal/claims.json расходится с версиями в репозитории — `
        + 'пересоберите: node scripts/portal-claims.mjs')
      return 1
    }
    console.log(`снимок претензий: совпадает (${fresh.versions.length} проектов)`)
    return 0
  }
  const data = await snapshot(repo)
  try {
    const current = JSON.parse(readFileSync(out, 'utf8'))
    if (comparable(current) === comparable(data)) {
      console.log(`docs/portal/claims.json: без изменений (${data.versions.length} проектов)`)
      return 0
    }
  } catch { /* файла нет или он битый — пишем заново */ }
  writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
  console.log(`docs/portal/claims.json: ${data.versions.length} проектов, `
    + `T-ID ${data.testIds.range || '—'}`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code))
}
